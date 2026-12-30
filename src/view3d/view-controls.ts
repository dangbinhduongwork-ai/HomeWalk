import { Euler, Vector3, type PerspectiveCamera } from 'three';
import type { Box3 } from 'three';
import type { StreetEntry } from '../schema/street-entry';
import type { Level } from '../schema/house-file';
import { siteOutline } from '../schema/site';
import { walkAxes } from './walk/coordinates';

export const viewpoints = {
  perspective: 'Phối cảnh',
  overview: 'Toàn cảnh nhà',
  garden: 'Nhìn từ vườn',
  top: 'Từ trên xuống',
  front: 'Mặt trước',
  back: 'Mặt sau',
  left: 'Bên trái',
  right: 'Bên phải',
};
export type Viewpoint = keyof typeof viewpoints;
export type CameraMode = 'orbit' | 'pan' | 'fly';

// Front faces the entrance at -Z. Keep the plan's +Z axis down on screen
// in the overhead view, including at the pole of OrbitControls.
export function viewDirection(
  preset: Viewpoint,
  isolatedAngle?: number,
  aspect = 1,
) {
  const directions: Record<Viewpoint, [number, number, number]> = {
    perspective:
      isolatedAngle === undefined ? [1.05, 0.99, -1.15] : [0.48, 0.43, 1],
    // Look along the house in portrait, across it in landscape.
    overview: [Math.min(1.9, Math.max(0.16, aspect - 0.4)), 0.95, -1],
    garden: [0.36, 0.39, -1],
    top: [0, 1, 0.00001],
    front: [0, 0, -1],
    back: [0, 0, 1],
    left: [-1, 0, 0],
    right: [1, 0, 0],
  };
  const vector = new Vector3(...directions[preset]).normalize();
  if (isolatedAngle !== undefined && preset !== 'top') {
    const angle =
      preset === 'perspective' || preset === 'overview'
        ? -isolatedAngle
        : 180 - isolatedAngle;
    vector.applyAxisAngle(new Vector3(0, 1, 0), (angle * Math.PI) / 180);
  }
  return vector;
}

export function viewDistance(
  bounds: Box3,
  direction: Vector3,
  camera: PerspectiveCamera,
  verticalSpace = 1,
) {
  const corners: Vector3[] = [];
  for (const x of [bounds.min.x, bounds.max.x])
    for (const y of [bounds.min.y, bounds.max.y])
      for (const z of [bounds.min.z, bounds.max.z])
        corners.push(new Vector3(x, y, z));
  return fitPoints(
    corners,
    bounds.getCenter(new Vector3()),
    direction,
    camera,
    verticalSpace,
  );
}

function fitPoints(
  points: Vector3[],
  center: Vector3,
  direction: Vector3,
  camera: PerspectiveCamera,
  verticalSpace: number,
) {
  const right = new Vector3().crossVectors(camera.up, direction).normalize();
  const up = new Vector3().crossVectors(direction, right);
  const slope = Math.tan((camera.fov * Math.PI) / 360);
  let distance = 0;
  for (const point of points) {
    const offset = point.clone().sub(center);
    distance = Math.max(
      distance,
      direction.dot(offset) +
        1.13 *
          Math.max(
            Math.abs(offset.dot(right)) / (slope * camera.aspect),
            Math.abs(offset.dot(up)) / (slope * verticalSpace),
          ),
    );
  }
  return distance;
}

export function entryView(
  entry: StreetEntry,
  building: { left: number; top: number; width: number; height: number },
  ground: number,
  upper: Level,
  camera: PerspectiveCamera,
  verticalSpace: number,
  aerial = false,
) {
  const { left, top, width, height } = building;
  const street = ground + entry.road.startHeight;
  const { yaw } = entry;
  const front = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const faceCenter = new Vector3(
    left + width / 2,
    upper.elevation,
    top + height / 2,
  );
  const halfDepth =
    (Math.abs(front.x) * width + Math.abs(front.z) * height) / 2;
  faceCenter.addScaledVector(front, halfDepth);
  const target = faceCenter
    .clone()
    .lerp(new Vector3(entry.foot[0], street, entry.foot[1]), 0.38);
  target.y = (street + upper.elevation + upper.height * 0.62) / 2;
  const side = new Vector3(-front.z, 0, front.x);
  const halfWidth = (Math.abs(side.x) * width + Math.abs(side.z) * height) / 2;
  const points = siteOutline(entry.landing).map(
    ([x, z]) => new Vector3(x, street - 0.15, z),
  );
  for (const x of [-halfWidth, halfWidth]) {
    const corner = faceCenter.clone().addScaledVector(side, x);
    points.push(
      corner.clone().setY(ground),
      corner.clone().setY(upper.elevation + upper.height),
    );
  }
  if (aerial) {
    target.addScaledVector(
      side,
      Math.min(1, halfWidth * 0.32) *
        Math.min(1, Math.max(0, camera.aspect - 1)),
    );
    for (const x of [-halfWidth, halfWidth]) {
      points.push(
        faceCenter
          .clone()
          .addScaledVector(front, -halfDepth * 2)
          .addScaledVector(side, x)
          .setY(upper.elevation + upper.height),
      );
    }
  }
  const angle = yaw + (aerial ? -0.36 : 0.39);
  const direction = new Vector3(
    Math.sin(angle),
    aerial ? 0.39 : 0.07,
    Math.cos(angle),
  ).normalize();
  const distance = fitPoints(points, target, direction, camera, verticalSpace);
  return {
    target,
    position: target.clone().addScaledVector(direction, distance),
  };
}

export function flyDirection(
  camera: PerspectiveCamera,
  keys: ReadonlySet<string>,
) {
  const down = (...codes: string[]) =>
    Number(codes.some((code) => keys.has(code)));
  const side = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
  const ahead = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown');
  const up = down('KeyE', 'PageUp') - down('KeyQ', 'PageDown');
  const result = new Vector3(side, 0, -ahead).applyQuaternion(
    camera.quaternion,
  );
  result.y += up;
  return result.normalize();
}

export function lookAround(camera: PerspectiveCamera, dx: number, dy: number) {
  const angles = new Euler().setFromQuaternion(camera.quaternion, 'YXZ');
  const limit = Math.PI / 2 - 0.001;
  angles.y -= dx * 0.004;
  angles.x = Math.max(-limit, Math.min(limit, angles.x - dy * 0.004));
  camera.rotation.set(angles.x, angles.y, 0, 'YXZ');
}

// Bound both the device scale and the number of shaded pixels on dense touch screens.
export function previewPixelRatio(
  width: number,
  height: number,
  density: number,
  mobile: boolean,
  low = false,
) {
  if (low)
    return Math.min(
      density,
      1,
      Math.sqrt(420000 / Math.max(1, width * height)),
    );
  if (!mobile) return Math.min(density, 1.5);
  return Math.min(
    density,
    1.25,
    Math.sqrt(720000 / Math.max(1, width * height)),
  );
}

export function bindFlight(
  canvas: HTMLCanvasElement,
  camera: PerspectiveCamera,
  wake: () => void,
  exit: () => void,
  pad: HTMLElement,
) {
  const controller = new AbortController();
  const { signal } = controller;
  const keys = new Set<string>();
  const held = new Map<number, string>();
  pad.addEventListener(
    'pointerdown',
    (event) => {
      if (!active || !(event.target instanceof Element)) return;
      const code = event.target.closest('button')?.dataset.direction;
      if (!code || event.button !== 0) return;
      event.preventDefault();
      canvas.focus({ preventScroll: true });
      pad.setPointerCapture(event.pointerId);
      held.set(event.pointerId, code);
      wake();
    },
    { signal },
  );
  for (const type of [
    'pointerup',
    'pointercancel',
    'lostpointercapture',
  ] as const) {
    pad.addEventListener(
      type,
      (event) => {
        held.delete(event.pointerId);
      },
      { signal },
    );
  }
  const movement = new Set([
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'KeyQ',
    'KeyE',
    'PageUp',
    'PageDown',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'ShiftLeft',
    'ShiftRight',
  ]);
  let active = false;
  let pointer: { id: number; x: number; y: number } | undefined;
  let previous = 0;
  function clear() {
    keys.clear();
    held.clear();
    previous = 0;
    if (pointer && canvas.hasPointerCapture(pointer.id))
      canvas.releasePointerCapture(pointer.id);
    pointer = undefined;
  }
  canvas.addEventListener(
    'keydown',
    (e) => {
      if (!active || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        exit();
        return;
      }
      if (!movement.has(e.code)) return;
      e.preventDefault();
      keys.add(e.code);
      wake();
    },
    { signal },
  );
  canvas.addEventListener(
    'keyup',
    (e) => {
      keys.delete(e.code);
    },
    { signal },
  );
  canvas.addEventListener('blur', clear, { signal });
  window.addEventListener('blur', clear, { signal });
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (!active || pointer || e.button !== 0) return;
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(e.pointerId);
      pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (pointer?.id !== e.pointerId) return;
      const [dx, dy] = walkAxes(
        e.clientX - pointer.x,
        e.clientY - pointer.y,
        Boolean(canvas.closest('[data-turned]')),
      );
      lookAround(camera, dx, dy);
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      wake();
    },
    { signal },
  );
  for (const type of [
    'pointerup',
    'pointercancel',
    'lostpointercapture',
  ] as const) {
    canvas.addEventListener(
      type,
      (e) => {
        if (pointer?.id === e.pointerId) pointer = undefined;
      },
      { signal },
    );
  }
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!active) return;
      e.preventDefault();
      const pixels = e.deltaY * (e.deltaMode === 0 ? 1 : 16);
      camera.translateZ(Math.max(-2, Math.min(2, pixels * 0.004)));
      wake();
    },
    { passive: false, signal },
  );
  return {
    setActive(enabled: boolean) {
      active = enabled;
      if (!enabled) clear();
    },
    tick(time: number) {
      if (!active || (!keys.size && !held.size)) {
        previous = 0;
        return false;
      }
      const direction = flyDirection(
        camera,
        held.size ? new Set([...keys, ...held.values()]) : keys,
      );
      if (!direction.lengthSq()) {
        previous = 0;
        return false;
      }
      const seconds = previous
        ? Math.min(0.08, (time - previous) / 1000)
        : 1 / 60;
      previous = time;
      const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 10 : 3.5;
      camera.position.addScaledVector(direction, speed * seconds);
      return true;
    },
    dispose() {
      controller.abort();
      clear();
    },
  };
}
