import type { Level, Opening, Point2D, Room, Stair, Wall } from './house-file';

export const GEOMETRY_TOLERANCE = 1e-9;

// A street landing may be above the storey datum without adding a storey.
export function stairStart(stair: Stair, level: Level): Level {
  return stair.startHeight
    ? { ...level, elevation: level.elevation + stair.startHeight }
    : level;
}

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

// A surface-mounted slider parks parallel to the wall, preferably toward
// its start. A fixed pane may sit behind it, but not another doorway.
export function slidingTravel(
  length: number,
  door: Opening,
  openings: readonly Opening[],
) {
  const left = door.offset - door.width / 2,
    right = left + door.width;
  let before = left,
    after = length - right;
  if (before < -GEOMETRY_TOLERANCE || after < -GEOMETRY_TOLERANCE) return 0;
  for (const o of openings) {
    if (o.wallId !== door.wallId || o.id === door.id || o.type !== 'door')
      continue;
    if (o.offset < door.offset)
      before = Math.min(before, left - o.offset - o.width / 2);
    else after = Math.min(after, o.offset - o.width / 2 - right);
  }
  const travel = door.width + 0.16;
  if (before + GEOMETRY_TOLERANCE >= door.width)
    return -Math.min(before, travel);
  if (after + GEOMETRY_TOLERANCE >= door.width) return Math.min(after, travel);
  return 0;
}

export const SLIDER_OFFSET = 0.045;

// Endpoints in metres relative to the start of the opening. The first
// line is the parked leaf and the remaining three show the travel arrow.
export function sliderSymbol(
  wall: Wall,
  door: Opening,
  openings: readonly Opening[],
): [Point2D, Point2D][] {
  const travel = slidingTravel(wallLength(wall), door, openings);
  const tip = door.width * (travel < 0 ? 0.14 : 0.86);
  const tail = tip - Math.sign(travel) * door.width * 0.14;
  const side = wall.thickness * 0.4;
  const y = wall.thickness / 2 + SLIDER_OFFSET;
  return [
    [
      [travel, y],
      [travel + door.width, y],
    ],
    [
      [door.width - tip, 0],
      [tip, 0],
    ],
    [
      [tail, -side],
      [tip, 0],
    ],
    [
      [tail, side],
      [tip, 0],
    ],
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
