import type { HouseFile, Point2D } from '../schema/house-file';
import { furnitureFootprint } from '../schema/furniture';
import { stairFootprint } from '../schema/model-geometry';
import { planBounds } from './geometry';
import { furnitureCoord, furnitureSelection, type Selection } from './edits';

export type MoveScope = 'house' | 'level';
export type Region = NonNullable<ReturnType<typeof planBounds>>;

export function regionBetween([x, y]: Point2D, [u, v]: Point2D): Region {
  return {
    left: Math.min(x, u),
    top: Math.min(y, v),
    width: Math.abs(x - u),
    height: Math.abs(y - v),
  };
}

export function inside(box: Region, [x, y]: Point2D, padding = 0) {
  return (
    x >= box.left - padding &&
    x <= box.left + box.width + padding &&
    y >= box.top - padding &&
    y <= box.top + box.height + padding
  );
}

export function boxSelection(
  house: HouseFile,
  levelId: string,
  box: Region,
  padding = 0,
): Selection | 'house' | undefined {
  const bounds = planBounds(house, levelId, true);
  if (!bounds) return;
  const enclosed = (p: Point2D) => inside(box, p, padding);
  if (
    enclosed([bounds.left, bounds.top]) &&
    enclosed([bounds.left + bounds.width, bounds.top + bounds.height])
  )
    return 'house';

  const ids = house.furniture
    .filter(
      (item) =>
        item.levelId === levelId && furnitureFootprint(item).every(enclosed),
    )
    .map((item) => item.id);
  if (ids.length) return furnitureSelection(ids);
  const stairs = house.stairs.filter(
    (s) =>
      (s.levelId === levelId || s.toLevelId === levelId) &&
      stairFootprint(s).every(enclosed),
  );
  if (stairs.length === 1) return { kind: 'stairs', id: stairs[0]!.id };
}

// A rigid translation keeps wall-relative openings, room IDs and finishes intact.
// Each stair is shared by both plans, so move it once even when both levels move.
export function movePlan(
  house: HouseFile,
  levelId: string,
  scope: MoveScope,
  [dx, dy]: Point2D,
): HouseFile {
  if ((!dx && !dy) || !house.levels.some((level) => level.id === levelId))
    return house;
  const moves = (id: string) => scope === 'house' || id === levelId;
  const shift = ([x, y]: Point2D): Point2D => [
    furnitureCoord(x + dx),
    furnitureCoord(y + dy),
  ];
  return {
    ...house,
    ...(house.site && {
      site: house.site.map((s) =>
        moves(s.levelId)
          ? { ...s, start: shift(s.start), end: shift(s.end) }
          : s,
      ),
    }),
    walls: house.walls.map((w) =>
      moves(w.levelId) ? { ...w, start: shift(w.start), end: shift(w.end) } : w,
    ),
    rooms: house.rooms.map((r) =>
      moves(r.levelId)
        ? {
            ...r,
            polygon: r.polygon.map(shift),
            ...(r.holes && { holes: r.holes.map((h) => h.map(shift)) }),
          }
        : r,
    ),
    furniture: house.furniture.map((item) =>
      moves(item.levelId) ? { ...item, position: shift(item.position) } : item,
    ),
    stairs: house.stairs.map((s) =>
      moves(s.levelId) || moves(s.toLevelId)
        ? { ...s, position: shift(s.position) }
        : s,
    ),
  };
}
