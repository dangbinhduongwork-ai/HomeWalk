import {
  graphicsSession,
  lower,
  qualityNames,
  isQuality,
  type Quality,
} from './quality';
import { WalkResolution } from './walk/visibility';
import { createWalkBatches } from './walk/static-batches';
import {
  ACESFilmicToneMapping,
  AmbientLight,
  Box3,
  BufferGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Fog,
  Mesh,
  MeshStandardMaterial,
  MOUSE,
  TOUCH,
  PCFShadowMap,
  PMREMGenerator,
  SpotLight,
  PerspectiveCamera,
  Raycaster,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  bindFlight,
  entryView,
  viewDirection,
  viewDistance,
  previewPixelRatio,
  viewpoints,
  type CameraMode,
  type Viewpoint,
} from './view-controls';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { HouseFile } from '../schema/house-file';
import { selectionLevel } from '../schema/house-selection';
import type { HouseSelection } from '../schema/house-selection';
import { roomLabelLayout, planBounds } from '../schema/plan-geometry';
import { stripAxes } from '../schema/site';
import { streetEntry } from '../schema/street-entry';
import { groundLayout, lawnGeometry, LandscapeScene } from './landscape';
import { landscapeOptions, sunlight } from '../schema/landscape';
import { HouseScene } from './house-scene';
import { swatches } from './surface-patterns';
import { mountWalkthrough } from './walk/walkthrough';
import { mobileLayout, mobileSheet } from '../ui/mobile';
import './walk/mobile.css';
import './walk/fullscreen.css';

function buildEnvironment(renderer: WebGLRenderer) {
  const room = new RoomEnvironment();
  const generator = new PMREMGenerator(renderer);
  try {
    return generator.fromScene(room, 0, 0.1, 100, { size: 128 });
  } finally {
    room.dispose();
    generator.dispose();
  }
}

export async function mountRoomPreview(
  container: HTMLElement,
  house: HouseFile,
  goToEditor: () => void,
  onSelect: (selection?: HouseSelection) => void,
  goToBlueprint: () => void,
  {
    editorLabel,
    initialView,
  }: { editorLabel?: string; initialView?: Viewpoint } = {},
) {
  const guard = await graphicsSession();
  let preview: ReturnType<typeof buildPreview>;
  let selected: HouseSelection | undefined;
  function build(current: HouseFile, level: Quality) {
    guard.start(level);
    return buildPreview(
      container,
      current,
      goToEditor,
      onSelect,
      goToBlueprint,
      level,
      guard,
      replace,
      { editorLabel, initialView },
    );
  }
  function replace(next: Quality) {
    const state = preview.state();
    guard.save(next);
    preview.dispose(true);
    preview = build(state.currentHouse, next);
    preview.setSelection(selected);
    preview.restore(state);
  }
  try {
    preview = build(house, guard.quality);
  } catch (error) {
    guard.dispose();
    throw error;
  }
  return {
    update: (next: HouseFile, refit = false) => preview.update(next, refit),
    inspect: (keys: string[], rotation: number) =>
      preview.inspect(keys, rotation),
    setSelection(selection?: HouseSelection, reveal = false) {
      selected = selection;
      preview.setSelection(selection, reveal);
    },
    focusLevel: (id: string) => preview.focusLevel(id),
    setActive: (visible: boolean) => preview.setActive(visible),
    toggleFullscreen: () => preview.toggleFullscreen(),
    isFullscreen: () => preview.isFullscreen(),
    dispose() {
      guard.dispose();
      preview.dispose();
    },
  };
}
function buildPreview(
  container: HTMLElement,
  house: HouseFile,
  goToEditor: () => void,
  onSelect: (selection?: HouseSelection) => void,
  goToBlueprint: () => void,
  quality: Quality,
  guard: Awaited<ReturnType<typeof graphicsSession>>,
  replace: (next: Quality) => void,
  {
    editorLabel,
    initialView,
  }: { editorLabel?: string; initialView?: Viewpoint } = {},
) {
  const layout = mobileLayout();
  const mobileGraphics = quality !== 'high';
  const low = quality === 'low';
  const viewport = document.createElement('div');
  viewport.className = 'preview walk-viewport';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', 'Mô hình 3D của ngôi nhà');
  canvas.tabIndex = 0;
  const context = canvas.getContext('webgl2', {
    alpha: false,
    antialias: !mobileGraphics,
  });
  if (!context) throw new Error('WebGL 2 unavailable');
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;

  const model = new HouseScene(house, requestRender, mobileGraphics, renderer);
  const scene = model.scene;
  scene.background = new Color();
  // A prefiltered interior provides soft highlights on varnish, glaze and metal.
  // It is independent of the colour shown outside the model.
  const environment = context.getExtension('EXT_color_buffer_float')
    ? buildEnvironment(renderer)
    : undefined;
  scene.environment = environment?.texture ?? null;
  const interiorLamp = new SpotLight(0xffe3bb, 0, 8, 1.48, 0.57, 2);
  scene.add(interiorLamp, interiorLamp.target);
  const ambient = new AmbientLight();
  const hemi = new HemisphereLight(0xdce8f8, 0xa89b8a, 0.45);
  const sun = new DirectionalLight();
  sun.castShadow = true;
  const shadowSize = Math.min(
    renderer.capabilities.maxTextureSize,
    low ? 512 : mobileGraphics ? 1024 : 2048,
  );
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.radius = 1.2;
  sun.shadow.normalBias = mobileGraphics ? 0.043 : 0.024;
  sun.shadow.bias = -0.000095;
  const groundTextures = model.groundTextures;
  const ground = new Mesh(
    new BufferGeometry(),
    new MeshStandardMaterial({
      roughness: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 3,
      ...(groundTextures
        ? {
            map: groundTextures.map,
            normalMap: groundTextures.normalMap,
            roughnessMap: groundTextures.roughnessMap,
          }
        : {}),
    }),
  );
  ground.receiveShadow = true;
  const plainGround = ground.material;
  const landscape = new LandscapeScene(
    mobileGraphics,
    requestRender,
    model.foliageMap!,
    low,
  );
  const haze = new Fog(0xe6eddf, 38, 132);
  scene.fog = haze;
  scene.add(ambient, hemi, sun, sun.target, ground, landscape.root);

  const camera = new PerspectiveCamera(38, 1, 0.01, 1000);
  const walkCamera = new PerspectiveCamera(65, 1, 0.025, 1000);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enabled = false;
  orbit.zoomToCursor = true;
  orbit.screenSpacePanning = true;
  orbit.zoomSpeed = 1.2;
  orbit.rotateSpeed = 0.78;
  orbit.listenToKeyEvents(canvas);

  const toolbar = document.createElement('div');
  toolbar.className = 'walk-toolbar';
  const editor = document.createElement('button');
  editor.type = 'button';
  editor.className = 'walk-to-editor';
  editor.textContent = editorLabel ?? 'Về chỉnh sửa';
  const mode = document.createElement('button');
  mode.type = 'button';
  mode.className = 'walk-mode';
  const orbitActions = document.createElement('div');
  orbitActions.className = 'walk-actions';
  const levels = document.createElement('select');
  const levelLabel = document.createElement('label');
  levelLabel.append('Hiển thị', levels);
  const garden = document.createElement('button');
  garden.type = 'button';
  garden.textContent = 'Góc sân';
  garden.title = 'Nhìn từ sân về phía ngôi nhà';
  const night = document.createElement('button');
  night.type = 'button';
  night.textContent = 'Ban đêm';
  const graphics = document.createElement('label');
  const picker = document.createElement('select');
  picker.setAttribute('aria-label', 'Chất lượng đồ họa');
  for (const [value, label] of Object.entries(qualityNames))
    picker.add(new Option(label, value));
  picker.value = quality;
  graphics.append('Đồ họa', picker);
  picker.addEventListener('change', () => {
    if (isQuality(picker.value) && picker.value !== quality) {
      menu.close();
      replace(picker.value);
    }
  });
  const snapshot = document.createElement('button');
  snapshot.type = 'button';
  snapshot.textContent = 'Chụp ảnh 3D';
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = 'Đặt lại góc nhìn';
  const angles = document.createElement('select');
  angles.setAttribute('aria-label', 'Góc nhìn 3D');
  angles.append(
    new Option('Đổi góc nhìn', ''),
    ...Object.entries(viewpoints).map(([id, label]) => new Option(label, id)),
  );
  const street = document.createElement('button');
  street.type = 'button';
  street.textContent = 'Từ mặt đường';
  street.title = 'Đứng ở phía bên kia đường và nhìn về nhà';
  orbitActions.append(levelLabel, angles, reset, street);
  const controls = document.createElement('div');
  controls.className = 'camera-controls';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Điều khiển góc nhìn');
  controls.innerHTML = `<button type="button" data-camera="orbit" title="Kéo chuột trái để xoay quanh tâm">Xoay</button>
    <button type="button" data-camera="pan" title="Kéo chuột trái để dịch khung nhìn">Dịch</button>
    <button type="button" data-camera="fly" title="Bay qua các phòng, kể cả xuyên tường">Bay tự do</button>
    <button type="button" data-zoom="out" aria-label="Thu nhỏ 3D">−</button>
    <button type="button" data-zoom="in" aria-label="Phóng to 3D">+</button>
    <button type="button" data-fullscreen aria-pressed="false" aria-label="Toàn màn hình (F)" title="Toàn màn hình (F)"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path/></svg></button>`;
  const cameraHint = document.createElement('p');
  cameraHint.className = 'camera-hint';
  cameraHint.setAttribute('aria-live', 'polite');
  const allParts = document.createElement('button');
  allParts.type = 'button';
  allParts.textContent = 'Xem cả nhà';
  allParts.hidden = true;
  let isolated: Set<string> | undefined;
  let isolatedAngle = 0;
  const blueprint = document.createElement('button');
  blueprint.type = 'button';
  blueprint.textContent = 'Xem bản vẽ';
  blueprint.hidden = true;
  const empty = document.createElement('p');
  empty.textContent = 'Chưa có mặt bằng để hiển thị mô hình 3D.';
  viewport.append(canvas, empty);
  container.replaceChildren(toolbar, viewport);

  let bounds = new Box3();
  let active = false;
  const resolution = new WalkResolution();
  let walking = false;
  let controlMode: CameraMode = 'orbit';
  let flightDistance = 1;
  let lastPreset: Viewpoint = 'perspective';
  let nightEnabled = false;
  let needsFit = true;
  let framedPreset: Viewpoint | undefined = initialView;
  let frame = 0;
  let contextLost = false;
  let disposed = false;
  let bench: ReturnType<typeof import('./benchmark').diagnostics> | undefined;
  const contextNotice = document.createElement('div');
  contextNotice.className = 'walk-context-notice';
  contextNotice.setAttribute('role', 'status');
  contextNotice.textContent = 'Đang khôi phục hiển thị 3D…';
  contextNotice.hidden = true;
  viewport.append(contextNotice);
  let recovery: number | undefined;
  function loseContext(event: Event) {
    event.preventDefault();
    if (contextLost || disposed) return;
    bench?.stop();
    contextLost = true;
    picker.disabled = true;
    const auto = guard.lost(quality, performance.now());
    function offerRetry() {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Thử mở lại 3D ở mức Thấp';
      retry.addEventListener('click', restoreContext, { once: true });
      contextNotice.replaceChildren(retry);
    }
    if (!auto) {
      canvas.removeEventListener('webglcontextrestored', restoreContext);
      offerRetry();
    } else {
      // Some drivers never dispatch a restore event.
      recovery = window.setTimeout(low ? offerRetry : restoreContext, 6000);
    }
    cancelAnimationFrame(frame);
    frame = 0;
    contextNotice.hidden = false;
    walk.setSuspended(true);
    flight.setActive(false);
    releaseGraphics();
    snapshot.disabled = true;
  }
  function restoreContext() {
    // Recreate the context to apply immutable MSAA settings and regenerate
    // render targets. Leave the native fullscreen parent mounted.
    queueMicrotask(() => {
      if (!disposed && contextLost) replace(lower(quality));
    });
  }
  canvas.addEventListener('webglcontextlost', loseContext);
  canvas.addEventListener('webglcontextrestored', restoreContext);
  let levelSignature = '';
  let currentHouse = house;
  const walk = mountWalkthrough(
    viewport,
    canvas,
    walkCamera,
    model,
    ground,
    requestRender,
  );
  walk.bindFullscreen(
    controls.querySelector<HTMLButtonElement>('[data-fullscreen]')!,
  );
  scene.add(walk.avatar, walk.meter);
  const pad = document.createElement('div');
  pad.className = 'flight-pad';
  pad.setAttribute('role', 'group');
  pad.setAttribute('aria-label', 'Di chuyển khi bay');
  pad.innerHTML = [
    ['KeyQ', 'Hạ xuống', '−'],
    ['KeyW', 'Tiến', '↑'],
    ['KeyE', 'Bay lên', '+'],
    ['KeyA', 'Sang trái', '←'],
    ['KeyS', 'Lùi', '↓'],
    ['KeyD', 'Sang phải', '→'],
  ]
    .map(
      ([code, label, icon]) =>
        `<button type="button" data-direction="${code}" aria-label="${label}">${icon}</button>`,
    )
    .join('');
  viewport.append(controls, cameraHint, pad);
  const flight = bindFlight(
    canvas,
    camera,
    requestRender,
    () => setControl('orbit'),
    pad,
  );
  function setControl(next: CameraMode) {
    if (controlMode === 'fly' && next !== 'fly') {
      const forward = camera.getWorldDirection(new Vector3());
      orbit.target
        .copy(camera.position)
        .addScaledVector(forward, flightDistance);
      orbit.update();
    }
    if (next === 'fly') {
      lastPreset = 'perspective';
      framedPreset = undefined;
    }
    if (next === 'fly' && controlMode !== 'fly')
      flightDistance = orbit.getDistance();
    controlMode = next;
    const flying = next === 'fly';
    orbit.enabled = !walking && !flying;
    orbit.mouseButtons.LEFT = next === 'pan' ? MOUSE.PAN : MOUSE.ROTATE;
    orbit.touches.ONE = next === 'pan' ? TOUCH.PAN : TOUCH.ROTATE;
    flight.setActive(active && !contextLost && !walking && flying);
    viewport.dataset.camera = next;
    controls.hidden = cameraHint.hidden = walking || bounds.isEmpty();
    for (const b of controls.querySelectorAll('button[data-camera]'))
      b.setAttribute(
        'aria-pressed',
        String(b.getAttribute('data-camera') === next),
      );
    if (layout.matches || matchMedia('(pointer: coarse)').matches) {
      cameraHint.textContent = flying
        ? 'Vuốt để nhìn · Giữ mũi tên để bay · ± lên xuống'
        : (next === 'pan' ? 'Vuốt để dịch' : 'Vuốt để xoay') +
          ' · Chụm hai ngón để thu phóng';
    } else
      cameraHint.textContent = flying
        ? 'Kéo để nhìn · WASD di chuyển · E lên / Q xuống · Shift tăng tốc · Esc thoát'
        : (next === 'pan'
            ? 'Kéo trái để dịch'
            : 'Kéo trái xoay · Kéo phải dịch') +
          ' · Cuộn để thu phóng · Bấm đúp để lấy tâm';
    requestRender();
  }
  controls.addEventListener('click', (e) => {
    if (!(e.target instanceof HTMLButtonElement)) return;
    const { camera: mode, zoom } = e.target.dataset;
    if (mode === 'pan' || mode === 'orbit' || mode === 'fly') setControl(mode);
    if (zoom) {
      framedPreset = undefined;
      if (controlMode === 'fly') camera.translateZ(zoom === 'in' ? -0.6 : 0.6);
      else {
        const delta = camera.position.clone().sub(orbit.target);
        const distance = orbit.getDistance() * (zoom === 'in' ? 0.8 : 1.25);
        camera.position
          .copy(orbit.target)
          .add(
            delta.setLength(
              Math.max(
                orbit.minDistance,
                Math.min(orbit.maxDistance, distance),
              ),
            ),
          );
        orbit.update();
      }
      requestRender();
    }
    canvas.focus({ preventScroll: true });
  });
  toolbar.append(
    editor,
    mode,
    walk.toolbar,
    orbitActions,
    allParts,
    garden,
    night,
    graphics,
    snapshot,
    blueprint,
  );

  const more = document.createElement('button');
  more.type = 'button';
  more.id = 'walk-menu';
  more.className = 'mobile-only';
  more.setAttribute('aria-label', 'Tùy chọn 3D');
  more.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zm6 10h4v4h-4z"/></svg>';
  toolbar.append(more);
  const walkingActions = [...walk.toolbar.querySelectorAll('button')];
  for (const item of walkingActions) item.classList.add('walk-in-motion');
  for (const item of [levelLabel, reset, street])
    item.classList.add('walk-in-orbit');
  const menu = mobileSheet(
    layout,
    toolbar,
    more,
    'Tùy chọn 3D',
    [
      levelLabel,
      allParts,
      street,
      garden,
      reset,
      ...walkingActions,
      night,
      graphics,
      snapshot,
      editor,
      blueprint,
    ],
    'button',
  );
  levels.addEventListener('change', menu.close);

  let batches: ReturnType<typeof createWalkBatches> | undefined;
  function invalidateBatches() {
    batches?.dispose();
    batches = undefined;
  }
  function showLevels() {
    bench?.stop();
    invalidateBatches();
    allParts.hidden = !isolated;
    levelLabel.hidden = !!isolated;
    landscape.root.visible = ground.visible = !isolated;
    model.showThrough(
      walking ? '' : levels.value,
      !walking && Boolean(levels.value),
      isolated,
    );
  }

  let litRoom: HouseFile['rooms'][number] | undefined;
  let entryRoom: HouseFile['rooms'][number] | undefined;
  function drawFrame(shot?: PerspectiveCamera) {
    const walkingNow = !!shot || walking;
    const room = shot
      ? entryRoom
      : walkingNow
        ? walk.occupiedRoom
        : !levels.value && !isolated
          ? entryRoom
          : undefined;
    if (room !== litRoom) {
      litRoom = room;
      if (room) {
        const [x, z] = roomLabelLayout(room.polygon).point;
        const level = currentHouse.levels.find((l) => l.id === room.levelId)!;
        interiorLamp.position.set(x, level.elevation + level.height * 0.97, z);
        interiorLamp.target.position.set(x, level.elevation, z);
      }
    }
    interiorLamp.intensity = !room
      ? 0
      : walkingNow
        ? nightEnabled
          ? 11
          : 5.25
        : nightEnabled
          ? 19
          : 10;
    const view = shot ?? (walkingNow ? walkCamera : camera);
    // A millimetre-scale near plane makes distant floors indistinguishable
    // from the yard on lower-precision depth buffers. Adapt to orbit zoom.
    if (!walkingNow) {
      const near =
        controlMode === 'fly'
          ? 0.025
          : Math.max(0.01, orbit.getDistance() / 65);
      if (Math.abs(near - camera.near) > 1e-6) {
        camera.near = near;
        camera.updateProjectionMatrix();
      }
    }
    const distance = walkingNow ? 0 : orbit.getDistance();
    haze.near = Math.max(22, distance + 4);
    haze.far = haze.near + 95;
    landscape.sky.position.copy(view.position);
    landscape.sky.scale.setScalar(view.far * 0.5);
    const range = shot
      ? 18
      : walkingNow
        ? resolution.range
        : controlMode === 'fly'
          ? 18
          : Math.max(18, distance + 12);
    landscape.grassDistance.value = range;
    const shadows = renderer.shadowMap.needsUpdate;
    if (walkingNow) {
      const active = (batches ??= createWalkBatches(
        model.model,
        currentHouse,
        mobileGraphics,
      ));
      active.draw(
        scene,
        () => {
          landscape.filter(
            view,
            range,
            shadows,
            shadows ? undefined : active.visible,
          );
          renderer.render(scene, view);
        },
        shadows ? undefined : view,
      );
    } else {
      landscape.filter(view, range, shadows);
      renderer.render(scene, view);
    }
  }

  function render(time: number): void {
    frame = 0;
    if (!active || bounds.isEmpty()) return;
    const shot = bench?.begin(time, camera.aspect);
    if (shot && bench) {
      const was = walk.avatar.visible;
      walk.avatar.visible = false;
      try {
        drawFrame(shot);
      } finally {
        walk.avatar.visible = was;
        bench.end();
      }
      requestRender();
      return;
    }
    const moving = walking ? walk.tick(time) : flight.tick(time);
    if (resolution.sample(time, walking && moving)) syncBuffer();
    drawFrame();
    guard.rendered();
    if (moving) requestRender();
  }

  function requestRender(): void {
    if (active && !frame && !contextLost) frame = requestAnimationFrame(render);
  }

  function updateStage(): void {
    bounds = model.bounds();
    if (isolated && bounds.isEmpty()) {
      isolated = undefined;
      showLevels();
      bounds = model.bounds();
      needsFit = true;
    }
    const isEmpty = bounds.isEmpty();
    canvas.hidden = isEmpty;
    empty.hidden = !isEmpty;
    controls.hidden = cameraHint.hidden = walking || isEmpty;
    angles.disabled = isEmpty;
    reset.disabled = isEmpty;
    snapshot.disabled = isEmpty || contextLost;
    if (isEmpty) {
      needsFit = true;
      return;
    }

    const center = bounds.getCenter(new Vector3());
    const radius = Math.max(bounds.getSize(new Vector3()).length() / 2, 0.2);
    const shadowRadius = Math.max(
      radius + 7,
      landscapeOptions(currentHouse.meta).groveTrees ? 54 : 0,
    );
    const shadowCamera = sun.shadow.camera;
    shadowCamera.left = shadowCamera.bottom = -shadowRadius;
    shadowCamera.right = shadowCamera.top = shadowRadius;
    shadowCamera.near = shadowRadius * 0.25;
    shadowCamera.far = shadowRadius * 5;
    shadowCamera.updateProjectionMatrix();
    sun.target.position.copy(center);
    sun.position
      .copy(center)
      .addScaledVector(
        new Vector3(...sunlight(currentHouse.meta)),
        shadowRadius * 2.5,
      );
    const groundSize = Math.max(150, radius * 52);
    ground.scale.set(groundSize, 1, groundSize);
    if (groundTextures) {
      for (const layer of Object.values(groundTextures)) {
        layer.repeat.set(
          groundSize / swatches.ground.width,
          groundSize / swatches.ground.height,
        );
      }
    }
    const { y: groundY, holes } = groundLayout(
      currentHouse,
      walking ? '' : levels.value,
    );
    ground.geometry.dispose();
    ground.geometry = lawnGeometry(holes, center, groundSize);
    ground.position.set(center.x, groundY, center.z);
    landscape.meadow.resize(groundSize);
    landscape.update(currentHouse, groundY);
    landscape.light(currentHouse.meta, nightEnabled);
    walkCamera.near = 0.055;
    camera.far = Math.max(150, radius * 80);
    walkCamera.far = Math.max(camera.far, 100);
    orbit.minDistance = Math.min(0.12, radius * 0.05);
    orbit.maxDistance = Math.max(30, radius * 25);
    camera.updateProjectionMatrix();
    walkCamera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  }

  function unobstructedHeight() {
    // On narrow screens the controls overlap the centre of the image.
    const margin =
      viewport.clientWidth < 720 && !controls.hidden && controls.offsetHeight
        ? Math.max(controls.offsetHeight, cameraHint.offsetHeight) + 10
        : 0;
    return Math.max(0.5, 1 - (2 * margin) / viewport.clientHeight);
  }

  function fit(preset: Viewpoint = 'perspective'): void {
    if (
      !active ||
      walking ||
      bounds.isEmpty() ||
      !viewport.clientWidth ||
      !viewport.clientHeight
    )
      return;
    needsFit = false;
    lastPreset = framedPreset = preset;
    if (model.setExterior(preset === 'garden' && !isolated && !levels.value)) {
      invalidateBatches();
      renderer.shadowMap.needsUpdate = true;
    }
    const framed = visibleBounds();
    if (preset === 'overview' && !isolated) {
      // Include the entrance stairs, but keep a wide road from shrinking the house.
      const plan = planBounds(
        { ...currentHouse, site: [] },
        levels.value || undefined,
        true,
      );
      if (plan) {
        framed.min.set(plan.left, framed.min.y, plan.top);
        framed.max.set(
          plan.left + plan.width,
          framed.max.y,
          plan.top + plan.height,
        );
      }
    }
    const center = framed.getCenter(new Vector3());
    setControl('orbit');
    if (preset === 'garden' && !isolated && !levels.value) {
      const entry = streetEntry(currentHouse);
      const building =
        entry && planBounds(currentHouse, entry.stair.toLevelId, false, false);
      const lower = currentHouse.levels.find(
        (l) => l.id === entry?.stair.levelId,
      );
      const upper = currentHouse.levels.find(
        (l) => l.id === entry?.stair.toLevelId,
      );
      if (entry && building && lower && upper) {
        const framing = entryView(
          entry,
          building,
          lower.elevation,
          upper,
          camera,
          unobstructedHeight(),
          true,
        );
        orbit.target.copy(framing.target);
        camera.position.copy(framing.position);
        orbit.update();
        requestRender();
        return;
      }
    }
    const viewingDirection = viewDirection(
      preset,
      isolated ? isolatedAngle : undefined,
      camera.aspect,
    );
    const distance = viewDistance(
      framed,
      viewingDirection,
      camera,
      unobstructedHeight(),
    );
    orbit.target.copy(center);
    camera.position
      .copy(center)
      .addScaledVector(
        viewingDirection,
        Math.max(distance, orbit.minDistance * 2),
      );
    orbit.update();
    requestRender();
  }

  function visibleBounds() {
    const framed = bounds.clone();
    if (
      !isolated &&
      ground.position.y > bounds.min.y &&
      ground.position.y < bounds.max.y
    )
      framed.min.y = ground.position.y;
    return framed;
  }

  function resize(): void {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (contextLost || !active || !width || !height) return;
    walkCamera.aspect = camera.aspect = width / height;
    if (walking) walk.resize();
    camera.updateProjectionMatrix();
    walkCamera.updateProjectionMatrix();
    const resized = syncBuffer();
    if (resized) bench?.stop();
    if (needsFit || (resized && framedPreset)) fit(framedPreset);
    requestRender();
  }

  function syncBuffer() {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return false;
    const ratio =
      (walking ? resolution.scale : 1) *
      previewPixelRatio(
        width,
        height,
        window.devicePixelRatio,
        mobileGraphics,
        low,
      );
    const resized =
      canvas.width !== Math.floor(width * ratio) ||
      canvas.height !== Math.floor(height * ratio);
    if (resized) renderer.setDrawingBufferSize(width, height, ratio);
    return resized;
  }

  function applyGroundColor(): void {
    const { lawn } = landscapeOptions(currentHouse.meta);
    ground.material = lawn ? landscape.meadow.material : plainGround;
    if (lawn) {
      ground.material.color.setScalar(nightEnabled ? 0.52 : 1);
      return;
    }
    const custom = currentHouse.meta.groundColor;
    if (custom) {
      ground.material.color.set(custom);
      if (nightEnabled) ground.material.color.multiplyScalar(0.38);
    } else {
      ground.material.color.setHex(nightEnabled ? 0x43557a : 0xbac9cb);
    }
  }

  function setNight(enabled: boolean): void {
    nightEnabled = enabled;
    model.setNight(enabled);
    night.setAttribute('aria-pressed', String(enabled));
    landscape.light(currentHouse.meta, enabled);
    haze.color.setHex(enabled ? 0x172338 : 0xe7eddb);
    scene.background = new Color(enabled ? 0x172338 : 0xd8e8f0);
    applyGroundColor();
    ambient.color.setHex(enabled ? 0xadc4fc : 0xe6edff);
    scene.environmentIntensity = enabled ? 0.075 : 0.235;
    ambient.intensity = environment
      ? enabled
        ? 0.23
        : 0.37
      : enabled
        ? 0.5
        : 1.15;

    hemi.color.setHex(enabled ? 0x5671a8 : 0xe0eeff);
    hemi.groundColor.setHex(enabled ? 0x2a2433 : 0xa59684);
    hemi.intensity = enabled ? 0.29 : 0.49;
    sun.color.setHex(enabled ? 0x97b6ff : 0xffecd1);
    sun.intensity = enabled ? 0.72 : 3.7;
    requestRender();
  }

  function update(next: HouseFile, refit = false): void {
    const groundChanged =
      next.meta.groundColor !== currentHouse.meta.groundColor ||
      next.meta.northAngleDeg !== currentHouse.meta.northAngleDeg ||
      JSON.stringify(next.meta.landscape) !==
        JSON.stringify(currentHouse.meta.landscape);
    const siteChanged =
      JSON.stringify(next.site) !== JSON.stringify(currentHouse.site);
    currentHouse = next;
    const entrance = streetEntry(next);
    entryRoom = entrance
      ? next.rooms.find(
          (r) =>
            r.levelId === entrance.stair.toLevelId &&
            r.polygon.some(
              ([x, z]) =>
                Math.hypot(x - entrance.top[0], z - entrance.top[1]) <
                entrance.stair.width + 1,
            ),
        )
      : undefined;
    street.hidden = !next.site?.some((s) => s.kind === 'road');
    applyGroundColor();
    litRoom = undefined;
    const signature = JSON.stringify(
      next.levels.map(({ id, name, elevation }) => [id, name, elevation]),
    );
    const levelsChanged = signature !== levelSignature;
    if (levelsChanged) {
      const selected = levels.value;
      const sorted = [...next.levels].sort((a, b) => a.elevation - b.elevation);
      levels.replaceChildren(
        new Option('Tất cả các tầng', ''),
        ...sorted.map(({ name, id }) => new Option(`Đến ${name}`, id)),
      );
      levels.value = sorted.some(({ id }) => id === selected) ? selected : '';
      levels.disabled = sorted.length < 2;
      levelSignature = signature;
    }
    if (refit) {
      framedPreset = undefined;
      isolated = undefined;
      levels.value = '';
      needsFit = true;
    }
    invalidateBatches();
    const changed = model.update(next);
    walk.update(next, refit);
    if (changed && !refit && !bounds.isEmpty()) {
      const nextBounds = model.bounds();
      if (!nextBounds.isEmpty()) {
        const before = bounds.getCenter(new Vector3());
        const delta = nextBounds.getCenter(new Vector3()).sub(before);
        const resized =
          nextBounds
            .getSize(new Vector3())
            .distanceTo(bounds.getSize(new Vector3())) > 1e-5;
        // Track a rigid move of the entire house even if it happened in 2D
        // while the 3D tab was hidden. Keep the chosen orbit and zoom.
        if (isolated || !resized) {
          camera.position.add(delta);
          orbit.target.add(delta);
        }
        if (
          (isolated || siteChanged) &&
          resized &&
          !walking &&
          controlMode !== 'fly'
        )
          needsFit = true;
      }
    }
    if (changed || levelsChanged || refit || groundChanged) {
      showLevels();
      updateStage();
      if (needsFit) fit();
      requestRender();
    }
  }

  function setMode(walkMode: boolean): void {
    if (walking && !walkMode && framedPreset) needsFit = true;
    walking = walkMode;
    if (walkMode) isolated = undefined;
    mode.textContent = walking ? 'Xem tổng thể' : 'Đi bộ';
    orbitActions.hidden = walking;
    toolbar.toggleAttribute('data-walking', walking);
    setControl('orbit');
    viewport.toggleAttribute('data-walking', walking);
    if (!walking) canvas.setAttribute('aria-label', 'Mô hình 3D của ngôi nhà');
    walk.setActive(active, walking);
    showLevels();
    updateStage();
    resize();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  orbit.addEventListener('start', () => {
    framedPreset = undefined;
    lastPreset = 'perspective';
  });
  orbit.addEventListener('change', () => {
    // Orbit may look up at the facade from eye level. Keep the camera in front of the lawn.
    if (
      !isolated &&
      controlMode !== 'fly' &&
      camera.position.y < ground.position.y + 0.08
    ) {
      camera.position.y = ground.position.y + 0.08;
      camera.lookAt(orbit.target);
    }
    requestRender();
  });
  angles.addEventListener('change', () => {
    const preset = angles.value as Viewpoint;
    if (!preset) return;
    angles.value = '';
    if (
      preset === 'top' &&
      !isolated &&
      !levels.value &&
      levels.options.length > 1
    ) {
      levels.selectedIndex = levels.options.length - 1;
      showLevels();
      updateStage();
    }
    fit(preset);
    canvas.focus({ preventScroll: true });
  });
  levels.addEventListener('change', () => {
    showLevels();
    updateStage();
    fit(lastPreset);
  });
  allParts.addEventListener('click', () => {
    levels.value = '';
    isolated = undefined;
    needsFit = true;
    setMode(false);
  });
  street.addEventListener('click', () => {
    const roads = currentHouse.site?.filter((s) => s.kind === 'road');
    const entry = streetEntry(currentHouse);
    const road = entry?.road ?? roads?.find((s) => s.frontage) ?? roads?.[0];
    if (!road) return;
    isolated = undefined;
    levels.value = '';
    lastPreset = 'perspective';
    setMode(false);
    framedPreset = undefined;
    needsFit = false;
    const level = currentHouse.levels.find((l) => l.id === road.levelId)!;
    const building = planBounds(currentHouse, level.id, false, false);
    const axes = stripAxes(road);
    if (entry && building) {
      const upper = currentHouse.levels.find(
        (l) => l.id === entry.stair.toLevelId,
      )!;
      // A close street view has to frame the kerb as well as the upstairs
      // doorway. A fixed eye-level target clips one of them in a narrow pane.
      const framing = entryView(
        entry,
        building,
        level.elevation,
        upper,
        camera,
        unobstructedHeight(),
      );
      orbit.target.copy(framing.target);
      camera.position.copy(framing.position);
      orbit.update();
      requestRender();
      return;
    }
    const yard =
      road.frontage &&
      currentHouse.site?.find(
        (s) => s.frontage && s.levelId === level.id && s.kind === 'yard',
      );
    const [tx, tz] = yard
      ? yard.start
      : building
        ? [
            building.left + building.width / 2,
            building.top + building.height / 2,
          ]
        : axes.world(axes.length / 2, road.width);
    const dir = axes.local([tx, tz])[1] < 0 ? 1 : -1;
    const [cx, cz] = axes.world(
      axes.length / 2 + Math.min(axes.length * 0.18, 2),
      dir * road.width * 0.43,
    );
    const h =
      road.startHeight +
      ((road.endHeight - road.startHeight) * axes.local([cx, cz])[0]) /
        axes.length;
    camera.position.set(cx, level.elevation + h + 1.65, cz);
    orbit.target.set(tx, level.elevation + level.height * 0.35, tz);
    // Make the difference between the road surface and the threshold visible.
    if (yard) orbit.target.y = level.elevation + 0.7;
    orbit.update();
    requestRender();
  });
  garden.addEventListener('click', () => {
    isolated = undefined;
    levels.value = '';
    lastPreset = 'perspective';
    setMode(false);
    framedPreset = undefined;
    needsFit = false;
    if (bounds.isEmpty()) return;
    const framed = visibleBounds();
    const size = framed.getSize(new Vector3()),
      center = framed.getCenter(new Vector3());
    const distance = Math.max(6, (size.x * 1.5) / camera.aspect, size.y * 1.6);
    orbit.target.set(center.x, framed.min.y + size.y * 0.55, bounds.min.z);
    camera.position.set(
      center.x + distance * 0.28,
      ground.position.y + 1.75,
      bounds.min.z - distance,
    );
    orbit.update();
    requestRender();
  });
  night.addEventListener('click', () =>
    setNight(night.getAttribute('aria-pressed') !== 'true'),
  );
  snapshot.addEventListener('click', () => {
    if (bounds.isEmpty() || contextLost) return;
    drawFrame();
    snapshot.disabled = true;
    snapshot.textContent = 'Đang tạo ảnh…';
    canvas.toBlob((blob) => {
      snapshot.disabled = bounds.isEmpty() || contextLost;
      snapshot.textContent = 'Chụp ảnh 3D';
      if (!blob) {
        snapshot.textContent = 'Chụp lại ảnh';
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'homewalk-3d.png';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    }, 'image/png');
  });
  editor.addEventListener('click', goToEditor);
  blueprint.addEventListener('click', goToBlueprint);
  mode.addEventListener('click', () => {
    setMode(!walking);
    if (walking) canvas.focus({ preventScroll: true });
  });
  reset.addEventListener('click', () => fit());
  const ray = new Raycaster();
  function pointerRay(event: MouseEvent) {
    const box = canvas.getBoundingClientRect();
    const coordinates = walking
      ? new Vector2()
      : new Vector2(
          ((event.clientX - box.left) / box.width) * 2 - 1,
          1 - ((event.clientY - box.top) / box.height) * 2,
        );
    const activeCamera = walking ? walkCamera : camera;
    activeCamera.updateMatrixWorld();
    ray.setFromCamera(coordinates, activeCamera);
    return ray;
  }
  canvas.addEventListener('dblclick', (event) => {
    if (walking || controlMode === 'fly' || event.button !== 0) return;
    const hit = model.focusPoint(pointerRay(event));
    if (!hit) return;
    framedPreset = undefined;
    const offset = camera.position.clone().sub(orbit.target);
    const distance = Math.max(
      orbit.minDistance,
      Math.min(orbit.getDistance(), camera.position.distanceTo(hit)) * 0.62,
    );
    camera.position.copy(hit).add(offset.setLength(distance));
    orbit.target.copy(hit);
    orbit.update();
    canvas.focus({ preventScroll: true });
    requestRender();
  });
  let pressed: { id: number; x: number; y: number } | undefined;
  canvas.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) pressed = undefined;
    if (!walking) canvas.focus({ preventScroll: true });
    if (
      event.button !== 0 ||
      !event.isPrimary ||
      (walking && document.pointerLockElement !== canvas)
    )
      return;
    pressed = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener('pointermove', (event) => {
    if (
      pressed?.id === event.pointerId &&
      Math.hypot(pressed.x - event.clientX, pressed.y - event.clientY) > 5
    )
      pressed = undefined;
  });
  canvas.addEventListener('pointercancel', () => {
    pressed = undefined;
  });
  canvas.addEventListener('pointerup', (event) => {
    if (pressed?.id !== event.pointerId) return;
    const wasClick =
      Math.hypot(pressed.x - event.clientX, pressed.y - event.clientY) <= 5;
    pressed = undefined;
    if (!wasClick) return;
    onSelect(model.pick(pointerRay(event)));
  });
  if (import.meta.env.DEV || import.meta.env.MODE === 'benchmark') {
    void import('./benchmark').then(({ diagnostics }) => {
      if (!disposed && !contextLost)
        bench = diagnostics(
          viewport,
          renderer,
          () => currentHouse,
          () =>
            active &&
            !contextLost &&
            !isolated &&
            !levels.value &&
            !bounds.isEmpty(),
          requestRender,
        );
    });
  }
  setNight(false);
  update(house);
  setMode(false);

  let released = false;
  // Dispose while the old context is still lost. Old VAOs and targets cannot
  // be deleted through the restored context even on the same canvas.
  function releaseGraphics() {
    if (released) return;
    released = true;
    walk.releaseAvatar();
    landscape.dispose();
    invalidateBatches();
    model.dispose();
    ground.geometry.dispose();
    plainGround.dispose();

    scene.environment = null;
    environment?.dispose();
    sun.shadow.dispose();
    renderer.dispose();
  }
  function state() {
    return {
      currentHouse,
      level: levels.value,
      active,
      walking,
      nightEnabled,
      isolated,
      isolatedAngle,
      lastPreset,
      framedPreset,
      needsFit,
      controlMode,
      flightDistance,
      walk: walk.state(),
      eye: camera.position.clone(),
      rotation: camera.quaternion.clone(),
      target: orbit.target.clone(),
    };
  }
  return {
    state,
    restore(s: ReturnType<typeof state>) {
      levels.value = s.level;
      isolated = s.isolated;
      isolatedAngle = s.isolatedAngle;
      lastPreset = s.lastPreset;
      framedPreset = s.framedPreset;
      setNight(s.nightEnabled);
      model.setExterior(lastPreset === 'garden' && !isolated && !levels.value);
      setMode(s.walking);
      active = s.active;
      needsFit = s.needsFit;
      walk.setActive(active, walking);
      walk.restore(s.walk);
      orbit.target.copy(s.target);
      camera.position.copy(s.eye);
      orbit.update();
      setControl(s.controlMode);
      flightDistance = s.flightDistance;
      camera.quaternion.copy(s.rotation);
      resize();
    },
    update,
    inspect(keys: string[], rotation: number) {
      isolated = new Set(keys);
      isolatedAngle = rotation;
      framedPreset = undefined;
      needsFit = true;
      setMode(false);
    },
    setSelection(selection?: HouseSelection, reveal = false) {
      blueprint.hidden =
        !selection ||
        selection.kind === 'stairs' ||
        selection.kind === 'furniture' ||
        selection.kind === 'site';
      if (model.setSelection(currentHouse, selection)) {
        walk.invalidateCamera();
        invalidateBatches();
        requestRender();
      }
      const level = reveal
        ? selectionLevel(currentHouse, selection)
        : undefined;
      editor.textContent =
        editorLabel ??
        (selection?.kind === 'site'
          ? 'Sửa đường và nền'
          : selection?.kind === 'furniture'
            ? 'Sửa đồ vật'
            : selection?.kind === 'stairs'
              ? 'Sửa cầu thang'
              : 'Về chỉnh sửa');
      if (level) {
        isolated = undefined;
        const shouldFit = walking || levels.value !== level;
        levels.value = level;
        if (shouldFit) needsFit = true;
        setMode(false);
      }
    },
    focusLevel(id: string) {
      isolated = undefined;
      levels.value = id;
      needsFit = true;
      setMode(false);
    },
    toggleFullscreen: walk.toggleFullscreen,
    isFullscreen: walk.isFullscreen,
    setActive(visible: boolean) {
      if (!visible) bench?.stop();
      active = visible;
      walk.setActive(active, walking);
      flight.setActive(
        active && !contextLost && !walking && controlMode === 'fly',
      );
      if (visible) resize();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    },
    dispose(transfer = false) {
      window.clearTimeout(recovery);
      disposed = true;
      bench?.dispose();
      active = false;
      cancelAnimationFrame(frame);
      canvas.removeEventListener('webglcontextlost', loseContext);
      canvas.removeEventListener('webglcontextrestored', restoreContext);
      observer.disconnect();
      menu.dispose();
      walk.dispose(transfer);
      flight.dispose();
      orbit.dispose();
      releaseGraphics();
      if (!context.isContextLost()) renderer.forceContextLoss();
      container.replaceChildren();
    },
  };
}
