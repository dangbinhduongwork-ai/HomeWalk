import {
  furnitureFootprint,
  normalizeFurnitureKind,
} from '../../schema/furniture';
import {
  containsPoint,
  doorSwingSign,
  projectOntoWall,
} from '../../schema/plan-geometry';
import {
  GEOMETRY_TOLERANCE,
  pointOnWall,
  wallLength,
} from '../../schema/geometry';
import type { HouseFile, Opening, Point2D } from '../../schema/house-file';
import {
  doorLeafDimensions,
  openingCut,
  openingFrameRail,
  wallPanels,
} from '../../schema/wall-panels';

export const EYE_HEIGHT = 1.5;
export const PLAYER_RADIUS = 0.2;
export const BODY_HEIGHT = 1.65;

export type Barrier = {
  start: Point2D;
  end: Point2D;
  halfThickness: number;
  bottom: number;
  top: number;
  solid?: Point2D[];
};

export function wallBarriers(house: HouseFile): Barrier[] {
  const levels = new Map(house.levels.map((level) => [level.id, level]));
  const openings = new Map<string, Opening[]>();
  for (const opening of house.openings) {
    const list = openings.get(opening.wallId) ?? [];
    list.push(opening);
    openings.set(opening.wallId, list);
  }
  const walls = house.walls.flatMap((wall) => {
    const level = levels.get(wall.levelId);
    const length = wallLength(wall);
    if (!level || length <= GEOMETRY_TOLERANCE) return [];
    const height = wall.height ?? level.height;
    const leaves: Barrier[] = [];
    const doors = [];
    const windows = [];
    for (const opening of openings.get(wall.id) ?? []) {
      const cut = openingCut(length, height, opening);
      if (opening.type === 'window') {
        windows.push(cut);
        continue;
      }
      const rail = openingFrameRail(cut.right - cut.left, cut.high - cut.low);
      if (rail <= GEOMETRY_TOLERANCE) continue;
      if (opening.doorSwing) {
        const leaf = doorLeafDimensions(
          cut.right - cut.left,
          cut.high - cut.low,
        );
        const pivot = pointOnWall(
          wall,
          (cut.left + cut.right) / 2 + leaf.hingeX,
        );
        const sign = doorSwingSign(wall, opening, house.rooms);
        const at = (offset: number): Point2D => [
          pivot[0] - (sign * (wall.end[1] - wall.start[1]) * offset) / length,
          pivot[1] + (sign * (wall.end[0] - wall.start[0]) * offset) / length,
        ];
        leaves.push({
          start: at(wall.thickness / 2),
          end: at(wall.thickness / 2 + leaf.width),
          halfThickness: leaf.depth / 2,
          bottom: level.elevation + cut.low + leaf.bottom,
          top: level.elevation + cut.high - rail,
        });
      }
      doors.push({
        ...cut,
        left: cut.left + rail,
        right: cut.right - rail,
        high: cut.high - rail,
      });
    }
    // The glass remains solid even if an imported window overlaps a door.
    const panels = wallPanels(length, height, doors);
    if (doors.length) panels.push(...windows);
    return leaves.concat(
      panels.map(({ left, right, low, high }) => ({
        start: pointOnWall(wall, left),
        end: pointOnWall(wall, right),
        halfThickness: wall.thickness / 2,
        bottom: level.elevation + low,
        top: level.elevation + high,
      })),
    );
  });
  return walls;
}

export function furnitureBarriers(house: HouseFile): Barrier[] {
  const levels = new Map(house.levels.map((l) => [l.id, l]));
  const objects = house.furniture.flatMap((item) => {
    const floor = levels.get(item.levelId);
    const kind = normalizeFurnitureKind(item.kind);
    if (
      !floor ||
      kind === 'person' ||
      (kind === 'paver' && item.size[2] <= 0.08 && !item.elevation)
    )
      return [];
    const bottom = floor.elevation + (item.elevation ?? 0);
    // The shower head projects over a walkable area. Block the controls
    // at the wall and keep the high outlet as an overhead obstacle.
    if (kind === 'shower') {
      const [width, depth, height] = item.size;
      const base = furnitureFootprint(item);
      return [
        {
          start: base[0]!,
          end: base[1]!,
          bottom,
          top: bottom + height,
          halfThickness: depth * 0.25,
        },
        {
          start: base[2]!,
          end: base[3]!,
          bottom: bottom + height * 0.94,
          top: bottom + height,
          halfThickness: Math.min(width / 2, depth / 2),
        },
      ];
    }
    const outline = furnitureFootprint(item);
    return outline.map((start, i) => ({
      start,
      end: outline[(i + 1) % outline.length]!,
      bottom,
      top: bottom + item.size[2],
      halfThickness: 0,
      solid: i === 0 ? outline : undefined,
    }));
  });
  return objects;
}

function overlapsHeight(
  barrier: Barrier,
  feet: number,
  height: number,
): boolean {
  return (
    feet < barrier.top - GEOMETRY_TOLERANCE &&
    feet + height > barrier.bottom + GEOMETRY_TOLERANCE
  );
}

export function isBlocked(
  point: Point2D,
  feet: number,
  barriers: readonly Barrier[],
  height = BODY_HEIGHT,
): boolean {
  return barriers.some(
    (barrier) =>
      overlapsHeight(barrier, feet, height) &&
      ((barrier.solid && containsPoint(barrier.solid, point)) ||
        projectOntoWall(point, barrier).distance <
          PLAYER_RADIUS + barrier.halfThickness - GEOMETRY_TOLERANCE),
  );
}

// Called with substeps shorter than the player radius. Push out along contact
// normals so the player can slide along diagonal walls and around jambs.
export function slideAgainstWalls(
  from: Point2D,
  target: Point2D,
  feet: number,
  barriers: readonly Barrier[],
  height = BODY_HEIGHT,
): Point2D {
  let point = target;
  for (let pass = 0; pass < 4; pass++) {
    let adjusted = false;
    for (const barrier of barriers) {
      if (!overlapsHeight(barrier, feet, height)) continue;
      const radius = PLAYER_RADIUS + barrier.halfThickness;
      const { offset, distance } = projectOntoWall(point, barrier);
      if (distance >= radius - GEOMETRY_TOLERANCE) continue;
      const nearest = pointOnWall(barrier, offset);
      if (distance <= GEOMETRY_TOLERANCE) return from;
      const push = radius / distance;
      point = [
        nearest[0] + (point[0] - nearest[0]) * push,
        nearest[1] + (point[1] - nearest[1]) * push,
      ];
      adjusted = true;
    }
    if (!adjusted) return point;
  }
  return isBlocked(point, feet, barriers, height) ? from : point;
}

// Build cell lists once. Include a margin for contact sliding and the full
// interior of solids. Very long segments stay in a bounded fallback list.
export function barrierIndex(barriers: Barrier[]) {
  const cells = new Map<string, Barrier[]>(),
    global: Barrier[] = [];
  const cell = (v: number) => Math.floor(v / 2);
  for (const b of barriers) {
    const p = b.solid ?? [b.start, b.end];
    const margin = b.halfThickness + PLAYER_RADIUS + 0.5;
    const left = cell(Math.min(...p.map((a) => a[0])) - margin),
      right = cell(Math.max(...p.map((a) => a[0])) + margin);
    const top = cell(Math.min(...p.map((a) => a[1])) - margin),
      bottom = cell(Math.max(...p.map((a) => a[1])) + margin);
    if (
      ![left, right, top, bottom].every(Number.isSafeInteger) ||
      (right - left + 1) * (bottom - top + 1) > 256
    ) {
      global.push(b);
      continue;
    }
    for (let x = left; x <= right; x++)
      for (let y = top; y <= bottom; y++) {
        const key = x + ',' + y;
        const group = cells.get(key) ?? [];
        group.push(b);
        cells.set(key, group);
      }
  }
  if (global.length) for (const group of cells.values()) group.push(...global);
  return ([x, y]: Point2D) => cells.get(cell(x) + ',' + cell(y)) ?? global;
}
