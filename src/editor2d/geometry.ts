import { furnitureFootprint } from '../schema/furniture';
import { GEOMETRY_TOLERANCE as EPSILON, wallLength } from '../schema/geometry';
import type { FurnitureItem, Point2D, Stair } from '../schema/house-file';
import { stairFootprint } from '../schema/model-geometry';
import { containsPoint, type Segment } from '../schema/plan-geometry';

export {
  containsPoint,
  detectFaces,
  detectRooms,
  doorSwingSign,
  hasSwingLeaf,
  planBounds,
  projectOntoWall,
  roomContains,
  roomLabelLayout,
  sameRoom,
  smallestRoomAt,
} from '../schema/plan-geometry';

export function roundToGrid(value: number, step = 0.1) {
  if (!Number.isFinite(step) || step <= 0) return value;
  return Math.round(Math.round(value / step) * step * 1e6) / 1e6 || 0;
}

export function snapPoint(
  point: Point2D,
  walls: readonly Segment[],
  endpointRadius: number,
  step = 0.1,
): Point2D {
  let nearest: Point2D | undefined;
  let distance = endpointRadius;
  for (const { start, end } of walls) {
    for (const endpoint of [start, end]) {
      const gap = wallLength({ start: point, end: endpoint });
      if (gap <= distance) {
        nearest = endpoint;
        distance = gap;
      }
    }
  }
  const [x, y] = point;
  return nearest ? [...nearest] : [roundToGrid(x, step), roundToGrid(y, step)];
}

export function stairAt(
  stairs: readonly Stair[],
  point: Point2D,
): Stair | undefined {
  for (let index = stairs.length - 1; index >= 0; index--) {
    const stair = stairs[index];
    if (stair && containsPoint(stairFootprint(stair), point)) return stair;
  }
  return undefined;
}

export function furnitureAt(
  items: readonly FurnitureItem[],
  point: Point2D,
): FurnitureItem | undefined {
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index];
    if (item && containsPoint(furnitureFootprint(item), point)) return item;
  }
  return undefined;
}

const precise = (value: number) => Math.round(value * 1e9) / 1e9 || 0;

export function constrainAngle(
  start: Point2D,
  point: Point2D,
  stepDeg = 45,
  gridStep = 0.1,
): Point2D {
  const dx = point[0] - start[0];
  const dy = point[1] - start[1];
  const length = Math.hypot(dx, dy);
  if (length <= EPSILON) return [...start];
  const step = (stepDeg * Math.PI) / 180;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const proj = Math.max(0, dx * cos + dy * sin);
  // Keep the anchor's own coordinate on a straight run. Rounding it would
  // tilt the wall whenever the anchor lies off the grid.
  if (Math.abs(sin) <= EPSILON)
    return [roundToGrid(start[0] + cos * proj, gridStep), start[1]];
  if (Math.abs(cos) <= EPSILON)
    return [start[0], roundToGrid(start[1] + sin * proj, gridStep)];
  if (Math.abs(Math.abs(sin) - Math.abs(cos)) <= EPSILON) {
    const run = roundToGrid(Math.abs(cos) * proj, gridStep);
    return [
      precise(start[0] + Math.sign(cos) * run),
      precise(start[1] + Math.sign(sin) * run),
    ];
  }
  return [
    roundToGrid(start[0] + cos * proj, gridStep),
    roundToGrid(start[1] + sin * proj, gridStep),
  ];
}

export function alignmentGuides(
  point: Point2D,
  walls: readonly Segment[],
  tolerance: number,
  anchor?: Point2D,
): { snapped: Point2D; guides: [Point2D, Point2D][] } {
  let xTarget: Point2D | undefined;
  let yTarget: Point2D | undefined;
  let xDist = tolerance;
  let yDist = tolerance;
  for (const { start, end } of walls) {
    for (const endpoint of [start, end]) {
      const dx = Math.abs(point[0] - endpoint[0]);
      if (dx <= xDist) {
        xDist = dx;
        xTarget = endpoint;
      }
      const dy = Math.abs(point[1] - endpoint[1]);
      if (dy <= yDist) {
        yDist = dy;
        yTarget = endpoint;
      }
    }
  }
  const snapped: Point2D = [
    xTarget ? xTarget[0] : point[0],
    yTarget ? yTarget[1] : point[1],
  ];
  if (anchor) {
    // The direction from the anchor is locked: slide along it, never off it.
    const dx = point[0] - anchor[0];
    const dy = point[1] - anchor[1];
    if (Math.abs(dy) <= EPSILON) {
      snapped[1] = point[1];
      yTarget = undefined;
    } else if (Math.abs(dx) <= EPSILON) {
      snapped[0] = point[0];
      xTarget = undefined;
    } else if (xTarget && (!yTarget || xDist <= yDist)) {
      snapped[1] = precise(anchor[1] + ((xTarget[0] - anchor[0]) * dy) / dx);
      yTarget = undefined;
    } else if (yTarget) {
      snapped[0] = precise(anchor[0] + ((yTarget[1] - anchor[1]) * dx) / dy);
      xTarget = undefined;
    }
  }
  const guides: [Point2D, Point2D][] = [];
  if (xTarget) guides.push([xTarget, snapped]);
  if (yTarget) guides.push([yTarget, snapped]);
  return { snapped, guides };
}
