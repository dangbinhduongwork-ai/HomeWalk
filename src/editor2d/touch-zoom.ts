import type { Point2D } from '../schema/house-file';

type View = { origin: Point2D; scale: number };
type Pair = [Point2D, Point2D];

function midpoint([a, b]: Pair): Point2D {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}
function distance([a, b]: Pair) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

// Keep the original world point under the midpoint as the fingers move.
export function pinchView(view: View, previous: Pair, next: Pair): View {
  const before = distance(previous);
  const after = distance(next);
  if (before < 1 || after < 1) return view;
  const scale = Math.max(
    Math.min(0.02, view.scale),
    Math.min(900, (view.scale * after) / before),
  );
  const ratio = scale / view.scale;
  const [x, y] = midpoint(previous);
  const [nx, ny] = midpoint(next);
  return {
    scale,
    origin: [
      nx + (view.origin[0] - x) * ratio,
      ny + (view.origin[1] - y) * ratio,
    ],
  };
}

export function bindPinch(
  surface: HTMLElement,
  point: (event: PointerEvent) => Point2D,
  cancel: () => void,
  change: (prev: Pair, next: Pair) => void,
  signal?: AbortSignal,
) {
  const fingers = new Map<number, Point2D>();
  let pinching = false;
  function pair(): Pair {
    const positions = Array.from(fingers.values());
    return [positions[0]!, positions[1]!];
  }
  surface.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType !== 'touch') return;
      fingers.set(event.pointerId, point(event));
      surface.setPointerCapture(event.pointerId);
      if (fingers.size < 2 && !pinching) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      if (!pinching) {
        pinching = true;
        cancel();
      }
    },
    { capture: true, signal },
  );
  surface.addEventListener(
    'pointermove',
    (event) => {
      if (!fingers.has(event.pointerId)) return;
      const previous = fingers.size === 2 ? pair() : undefined;
      fingers.set(event.pointerId, point(event));
      if (!pinching) return;
      event.stopImmediatePropagation();
      if (previous) change(previous, pair());
    },
    { capture: true, signal },
  );
  function release(event: PointerEvent) {
    if (!fingers.delete(event.pointerId) || !pinching) return;
    event.stopImmediatePropagation();
    if (!fingers.size) pinching = false;
  }
  for (const type of [
    'pointerup',
    'pointercancel',
    'lostpointercapture',
  ] as const)
    surface.addEventListener(type, release, { capture: true, signal });
}
