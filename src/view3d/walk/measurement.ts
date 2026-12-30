import {
  Raycaster,
  Vector2,
  Vector3,
  type Object3D,
  type PerspectiveCamera,
} from 'three';
import type { HouseScene } from '../house-scene';
import { LAWN_DROP } from '../landscape';
import { localPointer } from './coordinates';

// Use CSS coordinates, independent of the renderer's pixel ratio. Only
// actual model and terrain surfaces are targets, never the player or sky.
export function surfacePoint(
  camera: PerspectiveCamera,
  house: Pick<HouseScene, 'focusPoint'> &
    Partial<Pick<HouseScene, 'focusPointWithDistance'>>,
  ground: Object3D,
  rect: Pick<DOMRect, 'width' | 'height' | 'left' | 'top'>,
  clientX: number,
  clientY: number,
  snapping = false,
) {
  if (!rect.width || !rect.height) return;
  const x = (2 * (clientX - rect.left)) / rect.width - 1;
  const y = 1 - (2 * (clientY - rect.top)) / rect.height;
  if (Math.abs(x) > 1 || Math.abs(y) > 1) return;
  camera.updateMatrixWorld();
  const ray = new Raycaster();
  ray.setFromCamera(new Vector2(x, y), camera);
  const cosine = ray.ray.direction.dot(camera.getWorldDirection(new Vector3()));
  ray.near = camera.near / cosine;
  ray.far = camera.far / cosine;
  // A six-pixel pick radius, capped in world units by the scene.
  const snapRatio = snapping
    ? (12 * Math.tan((camera.getEffectiveFOV() * Math.PI) / 360)) / rect.height
    : 0;
  const hit = house.focusPointWithDistance
    ? house.focusPointWithDistance(ray, snapRatio)
    : (() => {
        const point = house.focusPoint(ray, snapRatio);
        return point
          ? { point, distance: ray.ray.origin.distanceTo(point) }
          : undefined;
      })();
  if (!ground.visible) return hit?.point;
  ground.updateWorldMatrix(true, false);
  if (hit) ray.far = Math.max(ray.near, hit.distance - 1e-4);
  // Intersect the lawn at design grade, preserving cutouts and the exact
  // screen position of the marker without moving the rendered mesh.
  ray.ray.origin.y -= LAWN_DROP;
  const lawn = ray.intersectObject(ground, false)[0]?.point;
  if (!lawn) return hit?.point;
  lawn.y += LAWN_DROP;
  return lawn;
}

export function measureSpan(a: Vector3, b: Vector3) {
  return {
    distance: a.distanceTo(b),
    horizontal: Math.hypot(a.x - b.x, a.z - b.z),
    vertical: Math.abs(a.y - b.y),
  };
}

// Both pointer preview and release must agree at the displayed millimetre.
const minSpan = 0.0005;
const metres = new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 3,
});
export const distanceLabel = (value: number) => metres.format(value) + ' m';

export function mountMeasurement(
  hud: HTMLElement,
  canvas: HTMLCanvasElement,
  camera: PerspectiveCamera,
  house: HouseScene,
  ground: Object3D,
  tip: Object3D,
  canStart: (fromKeyboard?: boolean) => boolean,
  changed: (enabled: boolean) => void,
) {
  const events = new AbortController();
  const { signal } = events;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'meter-toggle';
  button.innerHTML = `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
    <g transform="rotate(-42 12 12)"><rect x="1.5" y="7" width="21" height="10" rx="1.6"/><path d="M6 7v4m4-4v2m4-2v4m4-4v2"/></g>
  </svg><span></span><kbd></kbd>`;
  hud.querySelector('.walk-perspective')!.prepend(button);
  const layer = document.createElement('div');
  layer.className = 'walk-meter';
  layer.hidden = true;
  const marker = (name: string) => `<g class="meter-mark">
    <circle r="6" fill="#ffda62" stroke="#132f2b" stroke-width="2"/>
    <circle r="2" fill="#132f2b"/><text text-anchor="middle">${name}</text>
  </g>`;
  layer.innerHTML = `<svg width="100%" height="100%" aria-hidden="true">
    <path class="meter-laser"/>
    <path class="meter-edge"/>
    <path class="meter-span"/>
    <circle class="meter-dot" r="4" fill="#fc492f" stroke="white" stroke-width="1.5"/>
    ${marker('A')}${marker('B')}
  </svg>
  <output class="meter-value" hidden></output>
  <div class="meter-bar"><span></span><button type="button" hidden>Đo lại</button><button type="button" class="meter-snap" aria-pressed="false" title="Bắt góc và cạnh trong phạm vi 5 cm">Bắt cạnh</button></div>`;
  hud.prepend(layer);
  const value = layer.querySelector('output')!;
  const info = layer.querySelector('span')!;
  const again = layer.querySelector('button')!;
  const snap = layer.querySelector<HTMLButtonElement>('.meter-snap')!;
  let snapping = false;
  snap.addEventListener(
    'click',
    () => {
      snapping = !snapping;
      snap.setAttribute('aria-pressed', String(snapping));
      canvas.focus({ preventScroll: true });
    },
    { signal },
  );
  const laser = layer.querySelector('.meter-laser')!;
  const dot = layer.querySelector('.meter-dot')!;
  const lines = layer.querySelectorAll('.meter-edge, .meter-span');
  const marks = layer.querySelectorAll<SVGGElement>('.meter-mark');
  let start: Vector3 | undefined;
  let end: Vector3 | undefined;
  let pointer: number | undefined;
  let hover: Vector3 | undefined;
  let missed = false;
  let frame = 0;
  function draw() {
    const { clientWidth: width, clientHeight: height } = canvas;
    const screen = (p: Vector3) => {
      const v = p.clone().project(camera);
      return { x: ((1 + v.x) * width) / 2, y: ((1 - v.y) * height) / 2 };
    };
    const a = start && screen(start);
    const target = end ?? hover;
    const span = start && target && measureSpan(start, target);
    const b =
      span && span.distance >= minSpan && target ? screen(target) : undefined;
    const point = hover && !end && screen(hover);
    const beamOrigin = tip.getWorldPosition(new Vector3()).project(camera);
    if (point && Math.abs(beamOrigin.z) <= 1) {
      laser.setAttribute(
        'd',
        `M${((1 + beamOrigin.x) * width) / 2} ${((1 - beamOrigin.y) * height) / 2}L${point.x} ${point.y}`,
      );
    } else laser.removeAttribute('d');
    dot.setAttribute('visibility', point && !start ? 'visible' : 'hidden');
    if (point)
      dot.setAttribute('transform', `translate(${point.x} ${point.y})`);
    const upright = a && b && Math.abs(a.x - b.x) < Math.abs(a.y - b.y);
    marks.forEach((mark, i) => {
      const p = i === 0 ? a : b;
      mark.style.display = p ? '' : 'none';
      if (!p) return;
      mark.setAttribute('transform', `translate(${p.x} ${p.y})`);
      const text = mark.querySelector('text')!;
      text.setAttribute('x', upright ? (p.x < 32 ? '18' : '-18') : '0');
      text.setAttribute('y', upright ? '5' : p.y < 30 ? '25' : '-13');
    });
    for (const line of lines) {
      if (a && b) line.setAttribute('d', `M${a.x} ${a.y}L${b.x} ${b.y}`);
      else line.removeAttribute('d');
    }
    value.hidden = !b;
    again.hidden = !end;
    if (a && b && span) {
      value.value = distanceLabel(span.distance);
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      // Offset the number from the segment, especially for short spans.
      const x = upright ? midX + (midX < width / 2 ? 82 : -82) : midX;
      const y = upright ? midY : midY + (midY < 82 ? 40 : -43);
      value.style.left = Math.max(64, Math.min(width - 64, x)) + 'px';
      value.style.top = Math.max(20, Math.min(height - 24, y)) + 'px';
      info.textContent =
        'Ngang ' +
        distanceLabel(span.horizontal) +
        '  ·  Chênh cao ' +
        distanceLabel(span.vertical);
    } else {
      info.textContent = missed
        ? 'Chọn điểm ' + (start ? 'B' : 'A') + ' trên một bề mặt'
        : start
          ? 'Chọn B để hoàn tất phép đo'
          : 'Đo trên mô hình · Kéo từ A đến B';
    }
  }
  function release() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (pointer !== undefined && canvas.hasPointerCapture(pointer))
      canvas.releasePointerCapture(pointer);
    pointer = undefined;
  }
  function reset() {
    release();
    start = end = hover = undefined;
    missed = false;
    if (!layer.hidden) draw();
  }
  function label() {
    const name = layer.hidden ? 'Thước đo' : 'Hủy đo';
    const key = layer.hidden ? 'M' : 'Esc';
    button.querySelector('span')!.textContent = name;
    button.querySelector('kbd')!.textContent = key;
    button.title = name + ' (' + key + ')';
    button.setAttribute('aria-label', name);
    button.setAttribute('aria-keyshortcuts', layer.hidden ? 'M' : 'Escape M');
    button.setAttribute('aria-pressed', String(!layer.hidden));
  }
  function enable(on: boolean, focus = false, fromKeyboard = false) {
    if (on !== layer.hidden || (on && !canStart(fromKeyboard))) return;
    layer.hidden = !on;
    hud.toggleAttribute('data-measuring', on);
    label();
    reset();
    changed(on);
    if (focus) canvas.focus({ preventScroll: true });
  }
  label();
  // A drag on the scene can suppress the next synthesized click on a touch screen.
  // Consume that click and activate only when the finger lifts inside the button.
  for (const control of [button, again, snap]) {
    control.addEventListener(
      'touchend',
      (event) => {
        const touch = event.changedTouches[0];
        if (!event.cancelable || !touch || event.touches.length) return;
        event.preventDefault();
        const target = document.elementFromPoint(touch.clientX, touch.clientY);
        if (control.contains(target)) control.click();
      },
      { passive: false, signal },
    );
  }
  button.addEventListener('click', () => enable(layer.hidden, true), {
    signal,
  });
  again.addEventListener(
    'click',
    () => {
      reset();
      canvas.focus({ preventScroll: true });
    },
    { signal },
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.repeat ||
        event.defaultPrevented
      )
        return;
      if (event.code !== 'KeyM' && (layer.hidden || event.key !== 'Escape'))
        return;
      if (
        event.target instanceof HTMLElement &&
        event.target.matches('select,input,textarea,[contenteditable]')
      )
        return;
      if (layer.hidden && !canStart(true)) return;
      event.preventDefault();
      enable(layer.hidden, true, true);
    },
    { signal },
  );
  function aim(event: PointerEvent) {
    const { x, y, width, height } = localPointer(canvas, event);
    hover = surfacePoint(
      camera,
      house,
      ground,
      { left: 0, top: 0, width, height },
      x,
      y,
      snapping,
    );
    missed = !hover;
  }
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (
        layer.hidden ||
        !event.isPrimary ||
        event.button !== 0 ||
        pointer !== undefined
      )
        return;
      event.preventDefault();
      canvas.focus({ preventScroll: true });
      release();
      aim(event);
      if (hover) {
        if (!start || end) start = hover;
        end = undefined;
        pointer = event.pointerId;
        canvas.setPointerCapture(pointer);
      }
      draw();
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (
        layer.hidden ||
        end ||
        !event.isPrimary ||
        (pointer !== undefined && pointer !== event.pointerId)
      )
        return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = 0;
        aim(event);
        draw();
      });
    },
    { signal },
  );
  canvas.addEventListener(
    'pointerup',
    (event) => {
      if (event.pointerId !== pointer) return;
      release();
      aim(event);
      // A click without a drag leaves A anchored for a second click on B.
      if (start && hover && start.distanceTo(hover) >= minSpan) end = hover;
      draw();
    },
    { signal },
  );
  function interrupt() {
    if (layer.hidden || end) return;
    release();
    hover = undefined;
    missed = false;
    draw();
  }
  canvas.addEventListener(
    'pointerleave',
    () => {
      if (pointer === undefined) interrupt();
    },
    { signal },
  );
  for (const type of ['pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(
      type,
      (event) => {
        if (event.pointerId === pointer) interrupt();
      },
      { signal },
    );
  window.addEventListener('blur', interrupt, { signal });

  return {
    get enabled() {
      return !layer.hidden;
    },
    cancel: () => enable(false),
    redraw: draw,
    dispose() {
      release();
      events.abort();
      layer.remove();
      button.remove();
    },
  };
}
