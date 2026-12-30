import { furnitureFootprint } from '../schema/furniture';
import { GEOMETRY_TOLERANCE as EPSILON, wallLength } from '../schema/geometry';
import type { FurnitureItem, Point2D, Stair } from '../schema/house-file';
import { stairFootprint } from '../schema/model-geometry';
import { containsPoint, type Segment } from '../schema/plan-geometry';

export {
  containsPoint,
  detectRooms,
  doorSwingSign,
  planBounds,
  projectOntoWall,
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
  return [
    roundToGrid(start[0] + cos * proj, gridStep),
    roundToGrid(start[1] + sin * proj, gridStep),
  ];
}

export function alignmentGuides(
  point: Point2D,
  walls: readonly Segment[],
  tolerance: number,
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
  const guides: [Point2D, Point2D][] = [];
  if (xTarget) guides.push([xTarget, snapped]);
  if (yTarget) guides.push([yTarget, snapped]);
  return { snapped, guides };
}
