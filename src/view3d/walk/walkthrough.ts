import type { PerspectiveCamera, Object3D } from 'three';
import type { HouseFile } from '../../schema/house-file';
import { roomContains } from '../../schema/plan-geometry';
import { footprintBounds } from '../../schema/model-geometry';
import { createAvatar } from './avatar';
import { createChaseCamera } from './chase-camera';
import { mountCharacterControls, type WalkAction } from './character-controls';
import {
  newPlayer,
  moving,
  performAction,
  alignProne,
  stepPlayer,
  stanceNames,
} from './player';
import { siteAt, siteNames, stripAxes, signedMeters } from '../../schema/site';
import { MouseLook } from './look';
import { bindWalkInput } from './input';
import { mountWalkFullscreen } from './fullscreen';
import type { HouseScene } from '../house-scene';
import { mountMeasurement } from './measurement';
import { createMinimap } from './minimap';
import { WALK_STEP } from './motion';
import {
  createWalkWorld,
  currentRoom,
  followRoomMove,
  entranceSpawn,
  isSafePosition,
  outdoorFloor,
  roomDestination,
  stairApproach,
  landingView,
  kitchenEntrance,
  livingEntrance,
  utilityView,
} from './navigation';
import type { WalkPosition, WalkWorld } from './navigation';
import './walk.css';

export function mountWalkthrough(
  viewport: HTMLElement,
  canvas: HTMLCanvasElement,
  camera: PerspectiveCamera,
  house: HouseScene,
  ground: Object3D,
  wake: () => void,
  onToggleMode?: () => void,
  hasGeometry: () => boolean = () => true,
  compact = false,
) {
  const toolbar = document.createElement('div');
  toolbar.className = 'walk-actions';
  toolbar.innerHTML = `
    <label>Đến phòng <select></select></label>
    <button type="button" data-previous disabled>Vị trí trước</button>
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
  const backButton =
    toolbar.querySelector<HTMLButtonElement>('[data-previous]')!;
  let lastView:
    | { position: WalkPosition; yaw: number; pitch: number; third: boolean }
    | undefined;
  function remember() {
    if (position) {
      lastView = { position, yaw, pitch, third };
      backButton.disabled = false;
    }
  }
  backButton.addEventListener('click', () => {
    if (!lastView) return;
    const view = lastView;
    remember();
    third = view.third;
    updateVisibility();
    enter(view.position, view.yaw, view.pitch);
    canvas.focus({ preventScroll: true });
  });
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
  const avatar = createAvatar(compact ? 'low' : 'high');
  const chase = createChaseCamera(camera, house.model);
  let player = newPlayer();
  let third = true;
  let aimDirty = false;
  const character = mountCharacterControls(hud, canvas, action);
  let lastTime = 0;
  let remainingTime = 0;
  let viewDt = 0;
  let mapLevel: string | undefined;
  let blueprintLevel: string | undefined;
  let destinations = new Map<string, WalkPosition>();
  const views = new Map<string, { yaw: number; pitch?: number }>();
  let active = false;
  let suspended = false;
  let visible = false;

  const measure = mountMeasurement(
    hud,
    canvas,
    camera,
    house,
    ground,
    avatar.tip,
    (fromKeyboard?: boolean) =>
      active &&
      !suspended &&
      visible &&
      !!position &&
      !document.querySelector('dialog[open]') &&
      (!fromKeyboard ||
        !viewport.closest('#editor-live') ||
        viewport.contains(document.activeElement)),
    (enabled) => {
      if (enabled) {
        setBlueprint(false);
        character.message();
      }
      updateVisibility();
      updateView();
      wake();
    },
  );

  const fullscreen = mountWalkFullscreen(
    viewport,
    hud,
    () => active && !suspended && hasGeometry(),
    onToggleMode,
    () => visible,
  );

  const mouse = new MouseLook();
  function turn(dx: number, dy: number) {
    yaw = (yaw - dx * 0.003) % (2 * Math.PI);
    pitch = Math.max(-1.52, Math.min(1.52, pitch - dy * 0.003));
    aimDirty = true;
  }
  function stop() {
    mouse.reset();
    player.velocity = [0, 0];
    player.gait = 0;
    lastTime = 0;
    remainingTime = 0;
    viewDt = 0;
  }

  let blueprintRequest = 0;
  function updateBlueprint() {
    if (blueprint.hidden || !position || blueprintLevel === position.levelId)
      return;
    const targetLevel = position.levelId;
    const request = ++blueprintRequest;
    const level = world.levels.get(targetLevel);
    blueprintTitle.textContent = level?.name ?? 'Bản vẽ';
    if (!level) {
      blueprintLevel = targetLevel;
      blueprintContent.textContent = 'Tầng này chưa có mặt bằng.';
      return;
    }
    const houseSnapshot = world.house;
    blueprintContent.textContent = 'Đang tải…';
    void Promise.all([
      import('../../blueprint/plan'),
      import('../../blueprint/svg'),
    ])
      .then(([{ defaultCut, drawFloorPlan }, { ink, svg }]) => {
        if (request !== blueprintRequest || blueprint.hidden) return;
        const plan = drawFloorPlan(
          houseSnapshot,
          level,
          10,
          defaultCut(houseSnapshot),
        );
        blueprintLevel = targetLevel;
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
      })
      .catch(() => {
        if (request === blueprintRequest) {
          blueprintLevel = undefined;
          blueprintContent.textContent = 'Không thể tải bản vẽ.';
        }
      });
  }

  function setBlueprint(open: boolean) {
    if (open) measure.cancel();
    blueprint.hidden = !open;
    blueprintButton.setAttribute('aria-pressed', String(open));
    updateBlueprint();
  }

  function updateView(dt = 0) {
    if (!position) return;
    aimDirty = false;
    const { feet, levelId } = position;
    if (visible) {
      house.positionSlidingDoors(position);
      if (third) avatar.pose(player, position, yaw, measure.enabled);
      chase.update(position, player, yaw, pitch, third, dt);
      if (measure.enabled && !third) avatar.showMeterInFirstPerson(camera);
      if (measure.enabled) measure.redraw();
      character.pose(player.stance, player.lift > 0 || player.queuedJump);
    }
    if (mapLevel !== levelId) {
      mapLevel = levelId;
      minimap.update(world.house, levelId);
    }
    minimap.pointAt(position.point, yaw);
    const level = world.levels.get(levelId)?.name;
    const room = currentRoom(world, position);
    const surface = siteAt(world.strips.get(levelId) ?? [], position.point);
    const outside = surface
      ? (surface.strip.name ?? siteNames[surface.strip.kind]) +
        ' ' +
        signedMeters(position.feet)
      : undefined;
    const text = [
      level,
      position.stairId
        ? position.stairId === world.entry?.stair.id
          ? 'Thang ngoài ' + signedMeters(feet)
          : 'Cầu thang'
        : (room?.name ?? outside),
      player.lift > 0
        ? 'Đang nhảy'
        : player.stance
          ? stanceNames[player.stance]
          : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (location.value !== text) location.value = text;
    updateBlueprint();
  }

  function enter(next: WalkPosition | undefined, angle = yaw, tilt = 0) {
    measure.cancel();
    position = next;
    player = newPlayer();
    chase.reset();
    character.message();
    yaw = angle;
    pitch = tilt;
    stop();
    updateView();
    wake();
  }

  function action(command: WalkAction) {
    if (!active || !visible || !position) return;
    if (command === 'view') {
      third = !third;
      chase.reset();
      updateVisibility();
    } else {
      character.message(performAction(player, command, world, position, yaw));
    }
    updateView();
    wake();
  }

  const input = bindWalkInput(canvas, joystick, stick, {
    action,
    zoom(delta) {
      if (!third) return false;
      chase.zoom(delta);
      aimDirty = true;
      wake();
      return true;
    },
    look(dx, dy, smooth) {
      if (smooth) mouse.add(dx, dy);
      else turn(dx, dy);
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
    measure.cancel();
    if (position && !resetPosition)
      position = followRoomMove(world, next, position);
    lastView = undefined;
    backButton.disabled = true;
    chase.invalidate();
    world = createWalkWorld(next);
    spawn = entranceSpawn(world);
    mapLevel = blueprintLevel = undefined;
    destinations = new Map();
    views.clear();
    rooms.replaceChildren(new Option('Chọn phòng', ''));
    for (const room of next.rooms) {
      const destination = roomDestination(world, room);
      if (!destination) continue;
      const utility = utilityView(world, room, destination);
      destinations.set(room.id, utility?.position ?? destination);
      // Face down long, narrow rooms instead of inheriting a view straight
      // into the nearest wall from a previous destination.
      const { left, right, front, back } = footprintBounds(room.polygon);
      const width = right - left,
        depth = back - front;
      if (utility) views.set(room.id, utility);
      else if (depth > 2 * width && width < 2.5)
        views.set(room.id, { yaw: Math.PI });
      else if (width > 2 * depth && depth < 2.5)
        views.set(room.id, { yaw: -Math.PI / 2 });
      rooms.add(
        new Option(
          `${room.name} · ${world.levels.get(room.levelId)?.name}`,
          room.id,
        ),
      );
      const living = livingEntrance(world, room);
      if (living) {
        const key = 'living:' + room.id;
        destinations.set(key, living.position);
        views.set(key, living);
        rooms.add(
          new Option(
            'Nhìn từ cửa · ' +
              room.name +
              ' · ' +
              world.levels.get(room.levelId)?.name,
            key,
          ),
        );
      }
      const kitchen = kitchenEntrance(world, room);
      if (kitchen) {
        const key = 'entrance:' + room.id;
        destinations.set(key, kitchen.position);
        views.set(key, kitchen);
        rooms.add(
          new Option(
            'Cửa bếp · ' +
              room.name +
              ' · ' +
              world.levels.get(room.levelId)?.name,
            key,
          ),
        );
      }
      if (utility?.partition) {
        const key = 'partition:' + room.id;
        destinations.set(key, destination);
        views.set(key, utility.partition);
        rooms.add(
          new Option(
            `${room.name} · Nhìn về cửa lùa · ${world.levels.get(room.levelId)?.name}`,
            key,
          ),
        );
      }
    }
    const internal = world.stairs.filter(
      ({ stair }) =>
        stair.id !== world.entry?.stair.id && stair.style !== 'spiral',
    );
    for (const [i, flight] of internal.entries()) {
      for (const first of [true, false]) {
        const view = stairApproach(world, flight, first);
        if (!view) continue;
        const key = 'stair:' + flight.stair.id + ':' + (first ? 'from' : 'to');
        const name = view.ascending ? 'Chân thang' : 'Đầu thang';
        const suffix = internal.length > 1 ? ' ' + (i + 1) : '';
        destinations.set(key, view.position);
        views.set(key, view);
        rooms.add(new Option(name + suffix + ' · ' + view.level.name, key));
      }
      const middle = landingView(world, flight);
      if (middle) {
        const key = 'stair:' + flight.stair.id + ':mid';
        destinations.set(key, middle.position);
        views.set(key, middle);
        rooms.add(
          new Option(
            'Chiếu nghỉ · ' + flight.start.name + ' ↔ ' + flight.end.name,
            key,
          ),
        );
      }
    }
    for (const s of next.site ?? []) {
      const { length, world: at, local } = stripAxes(s);
      const entry = world.entry;
      const approach =
        entry &&
        [entry.road.id, entry.landing.id, entry.porch?.id].includes(s.id);
      const point =
        entry?.road.id === s.id
          ? entry.point
          : entry?.landing.id === s.id
            ? at(length / 2, local(entry.foot)[1])
            : at(length / 2);
      const destination = outdoorFloor(world, s.levelId, point);
      if (!isSafePosition(world, destination)) continue;
      const key = 'site:' + s.id;
      const ramp =
        s.frontage &&
        next.site?.find(
          (item) =>
            item.levelId === s.levelId && item.kind === 'ramp' && item.frontage,
        );
      const target = ramp ? ramp.start : s.end;
      views.set(key, {
        yaw: approach
          ? entry.yaw
          : Math.atan2(point[0] - target[0], point[1] - target[1]),
      });
      destinations.set(key, destination);
      rooms.add(
        new Option(
          (s.name ?? siteNames[s.kind]) +
            ' · ' +
            world.levels.get(s.levelId)?.name,
          key,
        ),
      );
    }
    rooms.disabled = !destinations.size;
    const level = position && world.levels.get(position.levelId);
    const previous =
      position &&
      level &&
      !position.stairId &&
      outdoorFloor(world, position.levelId, position.point);
    if (spawn && !resetPosition && previous && isSafePosition(world, previous))
      position = previous;
    else enter(spawn?.position, spawn?.yaw);
    if (!position) setBlueprint(false);
    updateVisibility();
    updateView();
  }

  function updateVisibility() {
    hud.hidden = toolbar.hidden = !visible || !position;
    if (!active) fullscreen.exit();
    else fullscreen.sync();
    avatar.root.visible = visible && third && !!position;
    if (visible) character.view(third);
    avatar.meter.visible = measure.enabled && visible && !!position;
    input.setActive(
      active && !suspended && visible && Boolean(position) && !measure.enabled,
    );
  }

  rooms.addEventListener('change', () => {
    const destination = destinations.get(rooms.value);
    if (destination) {
      remember();
      if (rooms.value.startsWith('living:')) {
        third = false;
        updateVisibility();
      }
      const room = world.house.rooms.find((r) => r.id === rooms.value);
      const kitchen =
        room && !views.has(room.id)
          ? world.house.furniture.filter(
              (item) =>
                item.levelId === room.levelId &&
                ['cooktop', 'kitchen-counter', 'base-cabinet'].includes(
                  item.kind,
                ) &&
                roomContains(room, item.position),
            )
          : [];
      if (kitchen.length) {
        const x =
          kitchen.reduce((s, i) => s + i.position[0], 0) / kitchen.length;
        const z =
          kitchen.reduce((s, i) => s + i.position[1], 0) / kitchen.length;
        const dx = destination.point[0] - x,
          dz = destination.point[1] - z;
        enter(
          destination,
          Math.atan2(dx, dz),
          -Math.atan2(0.43, Math.max(1, Math.hypot(dx, dz))),
        );
      } else {
        const view = views.get(rooms.value);
        enter(destination, view?.yaw, view?.pitch);
      }
    }
    rooms.value = '';
    canvas.focus({ preventScroll: true });
  });
  reset.addEventListener('click', () => {
    remember();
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
  function state() {
    return {
      position,
      yaw,
      pitch,
      third,
      player,
      lastView,
      distance: chase.distance,
      fullscreen: fullscreen.state(),
    };
  }
  return {
    state,
    restore(s: ReturnType<typeof state>) {
      position = s.position;
      yaw = s.yaw;
      pitch = s.pitch;
      third = s.third;
      player = s.player;
      lastView = s.lastView;
      backButton.disabled = !lastView;
      stop();
      chase.reset(s.distance);
      updateVisibility();
      updateView();
      fullscreen.restore(s.fullscreen);
    },
    toolbar,
    avatar: avatar.root,
    meter: avatar.meter,
    update,
    resize() {
      aimDirty = true;
    },
    get occupiedRoom() {
      return position && currentRoom(world, position);
    },
    setSuspended(next: boolean) {
      suspended = next;
      if (next) measure.cancel();
      lastTime = remainingTime = viewDt = 0;
      updateVisibility();
      if (!next && active && visible) updateView();
    },
    setActive(nextActive: boolean, nextVisible: boolean) {
      active = nextActive;
      visible = nextVisible;
      if (!active || !visible) {
        measure.cancel();
        house.positionSlidingDoors();
      }
      updateVisibility();
      if (active && visible) {
        chase.reset();
        updateView();
      }
    },
    tick(time: number): boolean {
      if (suspended || !active || !visible || !position) return false;
      if (measure.enabled) {
        if (aimDirty) updateView();
        return false;
      }
      const dt = lastTime ? Math.min((time - lastTime) / 1000, 0.1) : WALK_STEP;
      mouse.tick(dt, turn);
      const direction = input.direction();
      // Coalesce mouse and wheel events into one scene raycast per frame.
      if (aimDirty && player.stance === 2)
        alignProne(player, world, position, yaw);
      if (
        !aimDirty &&
        !direction.some(Boolean) &&
        !moving(player) &&
        !chase.settling
      ) {
        stop();
        return false;
      }

      remainingTime += dt;
      viewDt += dt;
      lastTime = time;
      let stepped = false;
      while (remainingTime >= WALK_STEP) {
        position = stepPlayer(
          player,
          world,
          position,
          yaw,
          direction,
          input.running(),
        );
        remainingTime -= WALK_STEP;
        stepped = true;
      }
      if (stepped || aimDirty || chase.settling) {
        updateView(viewDt);
        viewDt = 0;
      }
      return true;
    },
    toggleFullscreen: fullscreen.toggle,
    exitFullscreen: fullscreen.exit,
    isFullscreen: fullscreen.isImmersive,
    bindFullscreen: fullscreen.bindTrigger,
    invalidateCamera: chase.invalidate,
    releaseAvatar: () => avatar.dispose(),
    dispose(transfer = false) {
      fullscreen.dispose(transfer);
      measure.dispose();
      input.dispose();
      character.dispose();
    },
  };
}
