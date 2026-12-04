import type { PerspectiveCamera } from 'three';
import { defaultCut, drawFloorPlan } from '../../blueprint/plan';
import { ink, svg } from '../../blueprint/svg';
import type { HouseFile, Point2D } from '../../schema/house-file';
import { EYE_HEIGHT } from './collision';
import { bindWalkInput } from './input';
import { createMinimap } from './minimap';
import { movementVelocity, WALK_STEP } from './motion';
import {
  createWalkWorld,
  currentRoom,
  entranceSpawn,
  isSafePosition,
  movePlayer,
  roomDestination,
} from './navigation';
import type { WalkPosition, WalkWorld } from './navigation';
import './walk.css';

export function mountWalkthrough(
  viewport: HTMLElement,
  canvas: HTMLCanvasElement,
  camera: PerspectiveCamera,
  wake: () => void,
) {
  const toolbar = document.createElement('div');
  toolbar.className = 'walk-actions';
  toolbar.innerHTML = `
    <label>Đến phòng <select></select></label>
    <button type="button" data-reset>Về lối vào</button>
    <button type="button" data-crosshair aria-pressed="true">Tâm ngắm</button>
    <button type="button" data-blueprint aria-pressed="false">Bản vẽ (B)</button>
  `;
  const hud = document.createElement('div');
  hud.className = 'walk-hud';
  hud.innerHTML = `
    <output class="walk-location"></output>
    <div class="walk-crosshair" aria-hidden="true"></div>
    <p class="walk-hint">
      <span class="walk-key-hint">Nhấp để dùng chuột · WASD hoặc phím mũi tên · Shift để chạy</span>
      <span class="walk-touch-hint">Dùng cần điều khiển để đi · Vuốt để nhìn</span>
    </p>
    <div class="walk-joystick" aria-hidden="true"><span></span></div>
    <aside class="walk-blueprint" aria-label="Bản vẽ tầng hiện tại" hidden>
      <header><strong></strong><button type="button" aria-label="Đóng bản vẽ">Đóng</button></header>
      <div></div>
    </aside>
  `;
  const rooms = toolbar.querySelector('select')!;
  const reset = toolbar.querySelector<HTMLButtonElement>('[data-reset]')!;
  const crosshairButton =
    toolbar.querySelector<HTMLButtonElement>('[data-crosshair]')!;
  const blueprintButton =
    toolbar.querySelector<HTMLButtonElement>('[data-blueprint]')!;
  const location = hud.querySelector('output')!;
  const crosshair = hud.querySelector<HTMLElement>('.walk-crosshair')!;
  const hint = hud.querySelector<HTMLElement>('.walk-key-hint')!;
  const joystick = hud.querySelector<HTMLElement>('.walk-joystick')!;
  const stick = joystick.querySelector('span')!;
  const blueprint = hud.querySelector('aside')!;
  const blueprintTitle = blueprint.querySelector('strong')!;
  const blueprintContent = blueprint.querySelector('div')!;
  const minimap = createMinimap();
  hud.append(minimap.map);
  viewport.append(hud);

  let world: WalkWorld;
  let spawn: ReturnType<typeof entranceSpawn>;
  let position: WalkPosition | undefined;
  let yaw = 0;
  let pitch = 0;
  let velocity: Point2D = [0, 0];
  let lastTime = 0;
  let remainingTime = 0;
  let mapLevel: string | undefined;
  let blueprintLevel: string | undefined;
  let destinations = new Map<string, WalkPosition>();
  let active = false;
  let visible = false;

  function stop() {
    velocity = [0, 0];
    lastTime = 0;
    remainingTime = 0;
  }

  function updateBlueprint() {
    if (blueprint.hidden || !position || blueprintLevel === position.levelId)
      return;
    blueprintLevel = position.levelId;
    const level = world.levels.get(blueprintLevel);
    blueprintTitle.textContent = level?.name ?? 'Bản vẽ';
    const plan =
      level && drawFloorPlan(world.house, level, 10, defaultCut(world.house));
    if (plan) {
      const { left, top, right, bottom } = plan.bounds;
      blueprintContent.innerHTML = svg(
        'svg',
        {
          viewBox: `${left} ${top} ${right - left} ${bottom - top}`,
          'aria-label': `Mặt bằng ${level.name}`,
          fill: ink,
        },
        plan.content,
      );
    } else blueprintContent.textContent = 'Tầng này chưa có mặt bằng.';
  }

  function setBlueprint(open: boolean) {
    blueprint.hidden = !open;
    blueprintButton.setAttribute('aria-pressed', String(open));
    updateBlueprint();
  }

  function updateView() {
    if (!position) return;
    const {
      point: [x, z],
      feet,
      levelId,
    } = position;
    camera.position.set(x, feet + EYE_HEIGHT, z);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    if (mapLevel !== levelId) {
      mapLevel = levelId;
      minimap.update(world.house, levelId);
    }
    minimap.pointAt(position.point, yaw);
    const level = world.levels.get(levelId)?.name;
    const room = currentRoom(world, position);
    const text = [level, position.stairId ? 'Cầu thang' : room?.name]
      .filter(Boolean)
      .join(' · ');
    if (location.value !== text) location.value = text;
    updateBlueprint();
  }

  function enter(next: WalkPosition | undefined, angle = yaw) {
    position = next;
    yaw = angle;
    pitch = 0;
    stop();
    updateView();
    wake();
  }

  const input = bindWalkInput(canvas, joystick, stick, {
    look(dx, dy) {
      yaw = (yaw - dx * 0.003) % (2 * Math.PI);
      pitch = Math.max(-1.52, Math.min(1.52, pitch - dy * 0.003));
      updateView();
      wake();
    },
    wake,
    stop,
    toggleBlueprint: () => setBlueprint(blueprint.hidden),
    lockChanged(mode) {
      const keys = 'WASD hoặc phím mũi tên · Shift để chạy';
      if (mode === 'locked') hint.textContent = `${keys} · Esc để thả chuột`;
      else if (mode === 'drag') hint.textContent = `Kéo để nhìn · ${keys}`;
      else hint.textContent = `Nhấp để dùng chuột · ${keys}`;
    },
  });

  function update(next: HouseFile, resetPosition = false) {
    world = createWalkWorld(next);
    spawn = entranceSpawn(world);
    mapLevel = blueprintLevel = undefined;
    destinations = new Map();
    rooms.replaceChildren(new Option('Chọn phòng', ''));
    for (const room of next.rooms) {
      const destination = roomDestination(world, room);
      if (!destination) continue;
      destinations.set(room.id, destination);
      rooms.add(
        new Option(
          `${room.name} · ${world.levels.get(room.levelId)?.name}`,
          room.id,
        ),
      );
    }
    rooms.disabled = !destinations.size;
    const level = position && world.levels.get(position.levelId);
    const previous = position &&
      level &&
      !position.stairId && { ...position, feet: level.elevation };
    if (spawn && !resetPosition && previous && isSafePosition(world, previous))
      position = previous;
    else enter(spawn?.position, spawn?.yaw);
    if (!position) setBlueprint(false);
    updateVisibility();
    updateView();
  }

  function updateVisibility() {
    hud.hidden = toolbar.hidden = !visible || !position;
    input.setActive(active && visible && Boolean(position));
  }

  rooms.addEventListener('change', () => {
    const destination = destinations.get(rooms.value);
    if (destination) enter(destination);
    rooms.value = '';
    canvas.focus({ preventScroll: true });
  });
  reset.addEventListener('click', () => {
    enter(spawn?.position, spawn?.yaw);
    canvas.focus({ preventScroll: true });
  });
  crosshairButton.addEventListener('click', () => {
    crosshair.hidden = !crosshair.hidden;
    crosshairButton.setAttribute('aria-pressed', String(!crosshair.hidden));
  });
  blueprintButton.addEventListener('click', () =>
    setBlueprint(blueprint.hidden),
  );
  blueprint.querySelector('button')!.addEventListener('click', () => {
    setBlueprint(false);
    blueprintButton.focus();
  });
  return {
    toolbar,
    update,
    setActive(nextActive: boolean, nextVisible: boolean) {
      active = nextActive;
      visible = nextVisible;
      updateVisibility();
    },
    tick(time: number): boolean {
      if (!active || !visible || !position) return false;
      const direction = input.direction();
      if (!direction.some(Boolean) && !velocity.some(Boolean)) {
        stop();
        return false;
      }
      if (lastTime) remainingTime += Math.min((time - lastTime) / 1000, 0.1);
      lastTime = time;
      if (remainingTime >= WALK_STEP) {
        while (remainingTime >= WALK_STEP) {
          velocity = movementVelocity(
            velocity,
            direction,
            yaw,
            input.running(),
            WALK_STEP,
          );
          position = movePlayer(world, position, [
            velocity[0] * WALK_STEP,
            velocity[1] * WALK_STEP,
          ]);
          remainingTime -= WALK_STEP;
        }
        updateView();
      }
      return true;
    },
    dispose: input.dispose,
  };
}
