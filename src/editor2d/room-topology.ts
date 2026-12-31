import {
  GEOMETRY_TOLERANCE as EPS,
  pointOnWall,
  pointsCoincide,
  wallLength,
} from '../schema/geometry';
import type { HouseFile, Point2D, Wall, Room } from '../schema/house-file';
import { isSimpleRoom, regionOverlap, sharedSpan } from '../schema/polygons';
import { detectFaces, sameRoom } from './geometry';

// Only trim incoming segments. This preserves existing wall IDs, directions
// and opening offsets when rooms share all or part of a side.
export function uncoveredWalls(
  previous: Wall[],
  walls: Wall[],
  levelId: string,
) {
  const oldIds = new Set(previous.map((w) => w.id));
  const result = walls.filter((w) => oldIds.has(w.id) || w.levelId !== levelId);
  const used = new Set(walls.map((w) => w.id));
  for (const wall of walls) {
    if (wall.levelId !== levelId || oldIds.has(wall.id)) continue;
    const spans = result
      .flatMap((other) => {
        const interval = other.levelId === levelId && sharedSpan(wall, other);
        return interval ? [interval] : [];
      })
      .sort(([a], [b]) => a - b);
    const length = wallLength(wall);
    let cursor = 0,
      part = 0;
    function append(left: number, right: number) {
      if (right - left <= EPS) return;
      let id = wall.id;
      part++;
      if (part > 1) {
        id = wall.id + '-phan-' + part;
        while (used.has(id)) id = wall.id + '-phan-' + ++part;
        used.add(id);
      }
      result.push({
        ...wall,
        id,
        start: pointOnWall(wall, left),
        end: pointOnWall(wall, right),
      });
    }
    for (const [left, right] of spans) {
      append(cursor, left);
      cursor = Math.max(cursor, right);
    }
    append(cursor, length);
  }
  return result;
}

type Side = { start: Point2D; end: Point2D; dx: number; dy: number };
function insetSides(start: Point2D, end: Point2D, walls: Wall[]) {
  const segment = { start, end };
  const length = wallLength(segment);
  const dx = (end[0] - start[0]) / length,
    dy = (end[1] - start[1]) / length;
  const parts = walls
    .flatMap((w) => {
      const span = sharedSpan(segment, w);
      return span
        ? [{ left: span[0], right: span[1], half: w.thickness / 2 }]
        : [];
    })
    .sort((a, b) => a.left - b.left);
  const inset = (offset: number, half: number): Point2D => [
    start[0] + dx * offset - dy * half,
    start[1] + dy * offset + dx * half,
  ];
  const sides: Side[] = [];
  for (const part of parts) {
    const a = inset(part.left, part.half),
      b = inset(part.right, part.half);
    const last = sides.at(-1);
    if (last && pointsCoincide(last.end, a)) last.end = b;
    else sides.push({ start: a, end: b, dx, dy });
  }
  return sides;
}

function signedArea(polygon: Point2D[]): number {
  let area = 0;
  for (let i = 0; i < polygon.length - 1; i++) {
    const [x1, y1] = polygon[i]!;
    const [x2, y2] = polygon[i + 1]!;
    area += x1 * y2 - y1 * x2;
  }
  return area / 2;
}

// Faces are traversed with the room to the left of each oriented wall.
// A void is traversed the other way round, so its inset grows outwards to the
// far face of the enclosing walls.
function interior(
  center: Point2D[],
  walls: Wall[],
  turn: 1 | -1 = 1,
): Point2D[] {
  const sides = center
    .slice(0, -1)
    .flatMap((a, i) => insetSides(a, center[i + 1]!, walls));
  const points: Point2D[] = [];
  const startIdx: number[] = [];
  const endIdx: number[] = [];
  for (const [i, side] of sides.entries()) {
    const prev = (i - 1 + sides.length) % sides.length;
    const last = sides[prev]!;
    const det = last.dx * side.dy - last.dy * side.dx;
    if (Math.abs(det) < EPS) {
      endIdx[prev] = points.length;
      points.push(last.end);
      startIdx[i] = points.length;
      points.push(side.start);
      continue;
    }
    const x = side.start[0] - last.end[0],
      y = side.start[1] - last.end[1];
    const offset = (x * side.dy - y * side.dx) / det;
    endIdx[prev] = points.length;
    startIdx[i] = points.length;
    points.push([
      last.end[0] + offset * last.dx,
      last.end[1] + offset * last.dy,
    ]);
  }
  if (points.length < 3) return [];
  points.push(points[0]!);
  if (!isSimpleRoom(points)) return [];
  // Reject collapsed or inverted strips when wall thickness exceeds the room.
  if (turn * signedArea(points) <= EPS) return [];
  if (
    sides.some(({ dx, dy }, i) => {
      const a = points[startIdx[i]!]!;
      const b = points[endIdx[i]!]!;
      return (b[0] - a[0]) * dx + (b[1] - a[1]) * dy <= EPS;
    })
  )
    return [];
  return points;
}

export function roomFaces(walls: Wall[]) {
  return detectFaces(walls)
    .map(({ polygon: center, holes }) => ({
      center,
      polygon: interior(center, walls),
      holes: holes.flatMap((hole) => {
        const outline = interior(hole, walls, -1);
        return outline.length ? [outline] : [];
      }),
    }))
    .filter((f) => f.polygon.length);
}

function sameHoles(a: Point2D[][] = [], b: Point2D[][] = []) {
  return (
    a.length === b.length && a.every((hole) => b.some((h) => sameRoom(hole, h)))
  );
}

export function withOutline(
  room: Room,
  polygon: Point2D[],
  holes: Point2D[][],
): Room {
  const next: Room = { ...room, polygon };
  if (holes.length) next.holes = holes;
  else delete next.holes;
  return next;
}

export function rebuildRooms(
  house: HouseFile,
  walls: Wall[],
  levelId: string,
  create: (rooms: Room[], polygon: Point2D[]) => Room,
) {
  const before = roomFaces(house.walls.filter((w) => w.levelId === levelId));
  const after = roomFaces(walls.filter((w) => w.levelId === levelId));
  const existing = house.rooms.filter((r) => r.levelId === levelId);
  const linked = new Map<Room, (typeof before)[number]>();
  for (const room of existing) {
    const match = before.find(
      (f) =>
        sameRoom(room.polygon, f.polygon) || sameRoom(room.polygon, f.center),
    );
    if (match) linked.set(room, match);
  }
  const fixed = existing.filter((r) => !linked.has(r));
  const rooms = house.rooms.filter((r) => !linked.has(r));
  const reserved = [...house.rooms];
  const taken = new Set<string>();
  const assignments = after
    .map((face) => {
      const same = before.find((b) => sameRoom(b.center, face.center));
      const matches = [...linked]
        .map(([room, prev]) => ({
          room,
          score: prev === same ? Infinity : regionOverlap(room, face),
        }))
        .filter((m) => m.score > EPS ** 2)
        .sort((a, b) => b.score - a.score);
      return { face, same, best: matches[0] };
    })
    .sort((a, b) => (b.best?.score ?? 0) - (a.best?.score ?? 0));

  // A split keeps the original identity on the largest piece. Other pieces
  // inherit finishes but get their own names and IDs. Merges use the largest contributor.
  for (const { face, best, same } of assignments) {
    const { polygon, holes } = face;
    if (same && !best) continue; // A deliberately removed room stays removed.
    if (fixed.some((r) => regionOverlap(r, face) > EPS ** 2)) continue;
    if (best && !taken.has(best.room.id)) {
      taken.add(best.room.id);
      rooms.push(
        sameRoom(best.room.polygon, polygon) &&
          sameHoles(best.room.holes, holes)
          ? best.room
          : withOutline(best.room, polygon, holes),
      );
    } else {
      const fresh = withOutline(create(reserved, polygon), polygon, holes);
      reserved.push(fresh);
      rooms.push(
        best
          ? withOutline(
              { ...best.room, id: fresh.id, name: fresh.name },
              polygon,
              holes,
            )
          : fresh,
      );
    }
  }
  // Keep saved order stable when an unrelated wall is edited.
  const order = new Map(house.rooms.map((r, i) => [r.id, i]));
  return rooms.sort(
    (a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity),
  );
}
