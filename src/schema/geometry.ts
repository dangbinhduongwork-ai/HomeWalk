import type { Point2D, Room, Wall } from './house-file';

export const GEOMETRY_TOLERANCE = 1e-9;

type WallSegment = Pick<Wall, 'start' | 'end'>;

export function pointsCoincide(first: Point2D, second: Point2D): boolean {
  return (
    Math.hypot(second[0] - first[0], second[1] - first[1]) <= GEOMETRY_TOLERANCE
  );
}

export function wallLength({ start, end }: WallSegment): number {
  return Math.hypot(end[0] - start[0], end[1] - start[1]);
}

export function pointOnWall(wall: WallSegment, offset: number): Point2D {
  const { start, end } = wall;
  const length = wallLength(wall);
  if (length === 0 || offset <= 0) return [...start];
  if (offset >= length) return [...end];

  const fraction = offset / length;
  return [
    start[0] + (end[0] - start[0]) * fraction,
    start[1] + (end[1] - start[1]) * fraction,
  ];
}

export function roomArea({ polygon }: Pick<Room, 'polygon'>): number {
  const origin = polygon[0];
  if (!origin) return 0;

  const last = polygon.at(-1);
  const end = last && pointsCoincide(origin, last) ? -1 : undefined;
  let twiceArea = 0;
  let previous = origin;
  for (const current of polygon.slice(1, end)) {
    twiceArea +=
      (previous[0] - origin[0]) * (current[1] - origin[1]) -
      (previous[1] - origin[1]) * (current[0] - origin[0]);
    previous = current;
  }

  return Math.abs(twiceArea) / 2;
}
