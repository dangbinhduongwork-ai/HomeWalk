import { GEOMETRY_TOLERANCE, roomArea } from '../schema/geometry';
import type { Point2D, Stair, Wall } from '../schema/house-file';

export function wallFootprint(
  { start, end, thickness }: Wall,
  angle: number,
): Point2D[] {
  const offsetX = (-Math.sin(angle) * thickness) / 2;
  const offsetZ = (Math.cos(angle) * thickness) / 2;
  return [
    [start[0] - offsetX, start[1] - offsetZ],
    [end[0] - offsetX, end[1] - offsetZ],
    [end[0] + offsetX, end[1] + offsetZ],
    [start[0] + offsetX, start[1] + offsetZ],
    [start[0] - offsetX, start[1] - offsetZ],
  ];
}

export function stairSteps(rise: number, length: number) {
  const height = Math.abs(rise);
  if (height <= GEOMETRY_TOLERANCE || length <= GEOMETRY_TOLERANCE) return [];

  const count = Math.min(64, Math.ceil(height / 0.18));
  const depth = length / count;
  return Array.from({ length: count }, (_, index) => ({
    z: (index + 0.5) * depth - length / 2,
    depth,
    height: (height * (rise > 0 ? index + 1 : count - index)) / count,
  }));
}

export function stairFootprint({
  position,
  rotationDeg,
  width,
  length,
}: Stair): Point2D[] {
  const angle = ((rotationDeg % 360) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const corners: Point2D[] = [
    [-width / 2, -length / 2],
    [width / 2, -length / 2],
    [width / 2, length / 2],
    [-width / 2, length / 2],
  ];
  return corners.map(([x, z]) => [
    position[0] + x * cos - z * sin,
    position[1] + x * sin + z * cos,
  ]);
}

function splitPolygon(polygon: Point2D[], start: Point2D, end: Point2D) {
  const dx = end[0] - start[0];
  const dz = end[1] - start[1];
  const length = Math.hypot(dx, dz);
  const inside: Point2D[] = [];
  const outside: Point2D[] = [];
  const distance = ([x, z]: Point2D) => {
    const signed =
      (dx / length) * (z - start[1]) - (dz / length) * (x - start[0]);
    return Math.abs(signed) <= GEOMETRY_TOLERANCE ? 0 : signed;
  };

  let previous = polygon.at(-1);
  if (!previous) return { inside, outside };
  let last = distance(previous);
  for (const point of polygon) {
    const next = distance(point);
    if ((last < 0 && next > 0) || (last > 0 && next < 0)) {
      const t = last / (last - next);
      const intersection: Point2D = [
        previous[0] + (point[0] - previous[0]) * t,
        previous[1] + (point[1] - previous[1]) * t,
      ];
      inside.push(intersection);
      outside.push(intersection);
    }
    if (next >= 0) inside.push(point);
    if (next <= 0) outside.push(point);
    previous = point;
    last = next;
  }
  return { inside, outside };
}

// Each rejected piece lies outside a different edge of the convex cutout.
export function subtractFootprint(
  polygon: Point2D[],
  cutout: Point2D[],
): Point2D[][] {
  const pieces: Point2D[][] = [];
  let inside = polygon;
  let start = cutout.at(-1);
  if (!start) return [polygon];
  for (const end of cutout) {
    if (Math.hypot(end[0] - start[0], end[1] - start[1]) > GEOMETRY_TOLERANCE) {
      const split = splitPolygon(inside, start, end);
      if (roomArea({ polygon: split.outside }) > GEOMETRY_TOLERANCE ** 2)
        pieces.push(split.outside);
      inside = split.inside;
    }
    start = end;
  }
  return pieces;
}

export function footprintBounds(polygon: Point2D[]) {
  let left = Infinity;
  let right = -Infinity;
  let front = Infinity;
  let back = -Infinity;
  for (const [x, z] of polygon) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    front = Math.min(front, z);
    back = Math.max(back, z);
  }
  return { left, right, front, back };
}
