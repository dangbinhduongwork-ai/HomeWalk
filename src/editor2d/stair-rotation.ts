import type { Level, Point2D, Stair } from '../schema/house-file';
import { stairStart, GEOMETRY_TOLERANCE } from '../schema/geometry';
import { stairTransform, stairTravel } from '../view3d/stair-layout';

export type StairPivot = 'center' | 'from' | 'to';

export function stairPivotPoint(
  stair: Stair,
  pivot: StairPivot,
  levels: readonly Level[],
): Point2D {
  if (pivot === 'center') return stair.position;
  const from = levels.find((l) => l.id === stair.levelId);
  const to = levels.find((l) => l.id === stair.toLevelId);
  if (!from || !to) return stair.position;
  const travel = stairTravel(
    stair,
    to.elevation - stairStart(stair, from).elevation,
  );
  return travel.heights.length
    ? travel.landing(pivot === 'from', 0)
    : stair.position;
}

export function normalizedAngle(degrees: number) {
  const value = degrees % 360;
  return value < 0 ? value + 360 : value || 0;
}

// Always measure against the initial pointer ray. The handle can be grabbed
// slightly off centre, including on a touch screen.
export function draggedAngle(
  initial: number,
  pivot: Point2D,
  start: Point2D,
  end: Point2D,
  step = 0.1,
) {
  const ray = ([x, y]: Point2D) => Math.atan2(y - pivot[1], x - pivot[0]);
  if (Math.hypot(end[0] - pivot[0], end[1] - pivot[1]) <= GEOMETRY_TOLERANCE)
    return initial;
  const angle = initial + ((ray(end) - ray(start)) * 180) / Math.PI;
  return normalizedAngle(Number((Math.round(angle / step) * step).toFixed(6)));
}

export function rotateStair(
  stair: Stair,
  degrees: number,
  pivot: Point2D = stair.position,
): Stair {
  const rotationDeg = normalizedAngle(degrees);
  const angle =
    ((rotationDeg - normalizedAngle(stair.rotationDeg)) * Math.PI) / 180;
  if (!angle || pivot === stair.position) return { ...stair, rotationDeg };
  const [x, y] = [stair.position[0] - pivot[0], stair.position[1] - pivot[1]];
  return {
    ...stair,
    rotationDeg,
    position: [
      +(pivot[0] + x * Math.cos(angle) - y * Math.sin(angle)).toFixed(10),
      +(pivot[1] + x * Math.sin(angle) + y * Math.cos(angle)).toFixed(10),
    ],
  };
}

export function rotationHandle(stair: Stair, scale: number) {
  const radius =
    (stair.style === 'spiral'
      ? Math.min(stair.width, stair.length)
      : stair.width) / 2;
  return stairTransform(stair).world([radius + 34 / scale, 0]);
}
