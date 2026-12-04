import { projectOntoWall } from '../../editor2d/geometry';
import {
  GEOMETRY_TOLERANCE,
  pointOnWall,
  wallLength,
} from '../../schema/geometry';
import type { HouseFile, Opening, Point2D } from '../../schema/house-file';
import { openingCut, openingFrameRail, wallPanels } from '../wall-panels';

export const EYE_HEIGHT = 1.6;
export const PLAYER_RADIUS = 0.2;
const BODY_HEIGHT = 1.7;

export type Barrier = {
  start: Point2D;
  end: Point2D;
  halfThickness: number;
  bottom: number;
  top: number;
};

export function wallBarriers(house: HouseFile): Barrier[] {
  const levels = new Map(house.levels.map((level) => [level.id, level]));
  const openings = new Map<string, Opening[]>();
  for (const opening of house.openings) {
    const list = openings.get(opening.wallId) ?? [];
    list.push(opening);
    openings.set(opening.wallId, list);
  }
  return house.walls.flatMap((wall) => {
    const level = levels.get(wall.levelId);
    const length = wallLength(wall);
    if (!level || length <= GEOMETRY_TOLERANCE) return [];
    const height = wall.height ?? level.height;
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
    return panels.map(({ left, right, low, high }) => ({
      start: pointOnWall(wall, left),
      end: pointOnWall(wall, right),
      halfThickness: wall.thickness / 2,
      bottom: level.elevation + low,
      top: level.elevation + high,
    }));
  });
}

function overlapsHeight(barrier: Barrier, feet: number): boolean {
  return (
    feet < barrier.top - GEOMETRY_TOLERANCE &&
    feet + BODY_HEIGHT > barrier.bottom + GEOMETRY_TOLERANCE
  );
}

export function isBlocked(
  point: Point2D,
  feet: number,
  barriers: readonly Barrier[],
): boolean {
  return barriers.some(
    (barrier) =>
      overlapsHeight(barrier, feet) &&
      projectOntoWall(point, barrier).distance <
        PLAYER_RADIUS + barrier.halfThickness - GEOMETRY_TOLERANCE,
  );
}

// Called with substeps shorter than the player radius. Push out along contact
// normals so the player can slide along diagonal walls and around jambs.
export function slideAgainstWalls(
  from: Point2D,
  target: Point2D,
  feet: number,
  barriers: readonly Barrier[],
): Point2D {
  let point = target;
  for (let pass = 0; pass < 4; pass++) {
    let adjusted = false;
    for (const barrier of barriers) {
      if (!overlapsHeight(barrier, feet)) continue;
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
  return isBlocked(point, feet, barriers) ? from : point;
}
