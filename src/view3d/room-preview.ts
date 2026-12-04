import {
  AmbientLight,
  Box3,
  Color,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { HouseFile } from '../schema/house-file';
import { HouseScene } from './house-scene';
import { mountWalkthrough } from './walk/walkthrough';

const viewingDirection = new Vector3(1.05, 0.99, -1.15).normalize();

export function mountRoomPreview(
  container: HTMLElement,
  house: HouseFile,
  goToEditor: () => void,
) {
  const viewport = document.createElement('div');
  viewport.className = 'preview walk-viewport';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', 'Mô hình 3D của ngôi nhà');
  canvas.tabIndex = 0;
  const context = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
  });
  if (!context) throw new Error('WebGL 2 unavailable');
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const model = new HouseScene(house);
  const scene = model.scene;
  scene.background = new Color();
  const ambient = new AmbientLight();
  const sun = new DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 2;
  sun.shadow.normalBias = 0.015;
  sun.shadow.bias = -0.0002;
  const ground = new Mesh(
    new PlaneGeometry(),
    new MeshStandardMaterial({ roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ambient, sun, sun.target, ground);

  const camera = new PerspectiveCamera(38, 1, 0.01, 1000);
  const walkCamera = new PerspectiveCamera(65, 1, 0.025, 1000);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enabled = false;
  orbit.maxPolarAngle = Math.PI * 0.51;
  orbit.listenToKeyEvents(canvas);

  const toolbar = document.createElement('div');
  toolbar.className = 'walk-toolbar';
  const editor = document.createElement('button');
  editor.type = 'button';
  editor.textContent = 'Về chỉnh sửa';
  const mode = document.createElement('button');
  mode.type = 'button';
  const orbitActions = document.createElement('div');
  orbitActions.className = 'walk-actions';
  const levels = document.createElement('select');
  const levelLabel = document.createElement('label');
  levelLabel.append('Hiển thị', levels);
  const night = document.createElement('button');
  night.type = 'button';
  night.textContent = 'Ban đêm';
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = 'Đặt lại góc nhìn';
  orbitActions.append(levelLabel, reset);
  const empty = document.createElement('p');
  empty.textContent = 'Chưa có mặt bằng để hiển thị mô hình 3D.';
  viewport.append(canvas, empty);
  container.replaceChildren(toolbar, viewport);

  let bounds = new Box3();
  let active = false;
  let walking = true;
  let needsFit = true;
  let frame = 0;
  let levelSignature = '';
  const walk = mountWalkthrough(viewport, canvas, walkCamera, requestRender);
  toolbar.append(editor, mode, walk.toolbar, orbitActions, night);

  function render(time: number): void {
    frame = 0;
    if (!active || bounds.isEmpty()) return;
    const moving = walking && walk.tick(time);
    renderer.render(scene, walking ? walkCamera : camera);
    if (moving) requestRender();
  }

  function requestRender(): void {
    if (active && !frame) frame = requestAnimationFrame(render);
  }

  function updateStage(): void {
    bounds = model.bounds();
    const isEmpty = bounds.isEmpty();
    canvas.hidden = isEmpty;
    empty.hidden = !isEmpty;
    reset.disabled = isEmpty;
    if (isEmpty) {
      needsFit = true;
      return;
    }

    const center = bounds.getCenter(new Vector3());
    const radius = Math.max(bounds.getSize(new Vector3()).length() / 2, 0.2);
    const shadowCamera = sun.shadow.camera;
    shadowCamera.left = shadowCamera.bottom = -radius;
    shadowCamera.right = shadowCamera.top = radius;
    shadowCamera.near = radius * 0.5;
    shadowCamera.far = radius * 5;
    shadowCamera.updateProjectionMatrix();
    sun.target.position.copy(center);
    sun.position
      .copy(center)
      .addScaledVector(new Vector3(-0.55, 0.95, -0.75), radius * 2);
    ground.scale.set(radius * 25, radius * 25, 1);
    ground.position.set(center.x, bounds.min.y - radius * 0.002, center.z);
    camera.near = Math.max(radius / 2000, 0.001);
    camera.far = radius * 80;
    walkCamera.far = Math.max(camera.far, 100);
    orbit.minDistance = radius * 0.05;
    orbit.maxDistance = radius * 25;
    camera.updateProjectionMatrix();
    walkCamera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  }

  function fit(): void {
    if (
      !active ||
      walking ||
      bounds.isEmpty() ||
      !viewport.clientWidth ||
      !viewport.clientHeight
    )
      return;
    needsFit = false;
    const center = bounds.getCenter(new Vector3());
    const right = new Vector3()
      .crossVectors(camera.up, viewingDirection)
      .normalize();
    const up = new Vector3().crossVectors(viewingDirection, right);
    const slope = Math.tan((camera.fov * Math.PI) / 360);
    const corner = new Vector3();
    let distance = 0;
    for (const x of [bounds.min.x, bounds.max.x]) {
      for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) {
          corner.set(x, y, z).sub(center);
          distance = Math.max(
            distance,
            viewingDirection.dot(corner) +
              1.13 *
                Math.max(
                  Math.abs(corner.dot(right)) / (slope * camera.aspect),
                  Math.abs(corner.dot(up)) / slope,
                ),
          );
        }
      }
    }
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

  function resize(): void {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!active || !width || !height) return;
    walkCamera.aspect = camera.aspect = width / height;
    camera.updateProjectionMatrix();
    walkCamera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    if (needsFit) fit();
    requestRender();
  }

  function setNight(enabled: boolean): void {
    night.setAttribute('aria-pressed', String(enabled));
    scene.background = new Color(enabled ? 0x172338 : 0xd8e8f0);
    ground.material.color.setHex(enabled ? 0x43557a : 0xbac9cb);
    ambient.color.setHex(enabled ? 0xadc4fc : 0xe6edff);
    ambient.intensity = enabled ? 0.65 : 1.55;
    sun.color.setHex(enabled ? 0x97b6ff : 0xffecd1);
    sun.intensity = enabled ? 0.85 : 2.4;
    requestRender();
  }

  function update(next: HouseFile, refit = false): void {
    walk.update(next, refit);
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
      levels.value = '';
      needsFit = true;
    }
    const changed = model.update(next);
    if (changed || levelsChanged || refit) {
      model.showThrough(walking ? '' : levels.value);
      updateStage();
      if (needsFit) fit();
      requestRender();
    }
  }

  function setMode(firstPerson: boolean): void {
    walking = firstPerson;
    mode.textContent = walking ? 'Xem tổng thể' : 'Đi bộ';
    orbitActions.hidden = walking;
    orbit.enabled = !walking;
    viewport.toggleAttribute('data-walking', walking);
    canvas.setAttribute(
      'aria-label',
      walking ? 'Góc nhìn thứ nhất' : 'Mô hình 3D của ngôi nhà',
    );
    walk.setActive(active, walking);
    model.showThrough(walking ? '' : levels.value);
    updateStage();
    resize();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  orbit.addEventListener('change', requestRender);
  levels.addEventListener('change', () => {
    model.showThrough(levels.value);
    updateStage();
    fit();
  });
  night.addEventListener('click', () =>
    setNight(night.getAttribute('aria-pressed') !== 'true'),
  );
  editor.addEventListener('click', goToEditor);
  mode.addEventListener('click', () => setMode(!walking));
  reset.addEventListener('click', fit);
  setNight(false);
  update(house);
  setMode(true);

  return {
    update,
    setActive(visible: boolean) {
      active = visible;
      walk.setActive(active, walking);
      if (visible) resize();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    },
    dispose() {
      active = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      walk.dispose();
      orbit.dispose();
      model.dispose();
      ground.geometry.dispose();
      ground.material.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      container.replaceChildren();
    },
  };
}
