import { furnitureFootprint } from '../schema/furniture';
import { wallLength } from '../schema/geometry';
import type {
  FurnitureItem,
  HouseFile,
  Point2D,
  Room,
} from '../schema/house-file';
import { regionOverlap } from '../schema/polygons';
import {
  furnitureCoord as precise,
  selectedIds,
  type Selection,
} from './edits';
import { projectOntoWall, smallestRoomAt } from './geometry';

type Edge = { room: Room; start: Point2D; end: Point2D; length: number };
type Piece = Pick<
  FurnitureItem,
  'position' | 'size' | 'rotationDeg' | 'id' | 'levelId'
>;

export function placementPieces(
  house: HouseFile,
  selection: Selection,
): Piece[] {
  if (selection.kind === 'stairs') {
    const step = house.stairs.find((s) => s.id === selection.id);
    return step ? [{ ...step, size: [step.width, step.length, 0] }] : [];
  }
  const ids = new Set(selectedIds(selection));
  const pieces = house.furniture.filter((item) => ids.has(item.id));
  return pieces.sort(
    (a, b) => Number(b.id === selection.id) - Number(a.id === selection.id),
  );
}

// Keep A -> B oriented so that local +Y (the cabinet front) faces into the room.
export function roomEdges(
  rooms: Room[],
  primary: Piece,
  levelId = primary.levelId,
): Edge[] {
  const sameLevel = rooms.filter((r) => r.levelId === levelId);
  const current = smallestRoomAt(sameLevel, primary.position);
  const outlines = sameLevel.flatMap((room) => [
    { room, points: room.polygon, turn: 1 },
    // Walls around an enclosed void face outwards, into this room.
    ...(room.holes ?? []).map((points) => ({ room, points, turn: -1 })),
  ]);
  const edges = outlines.flatMap(({ room, points, turn }) => {
    const signed = points
      .slice(1)
      .reduce(
        (sum, [x, y], i) => sum + points[i]![0] * y - points[i]![1] * x,
        0,
      );
    const path = signed * turn < 0 ? [...points].reverse() : points;
    return path.slice(1).map((end, i) => {
      const start = path[i]!;
      return { room, start, end, length: wallLength({ start, end }) };
    });
  });
  const priority = (e: Edge) => projectOntoWall(primary.position, e).distance;
  return edges.sort(
    (a, b) =>
      Number(b.room === current) - Number(a.room === current) ||
      priority(a) - priority(b),
  );
}

export type Placement = {
  edge: Edge;
  anchor: 'a' | 'center' | 'b';
  offset: number;
  gap: number;
  turn: number;
};

export function fitToEdge(
  pieces: Piece[],
  { edge, anchor, offset, gap, turn }: Placement,
) {
  const { start, end, length, room } = edge;
  const ux = (end[0] - start[0]) / length,
    uy = (end[1] - start[1]) / length;
  const angle = (Math.atan2(uy, ux) * 180) / Math.PI;
  const first = pieces[0]!;
  const rotation = turn - (first.rotationDeg % 360);
  const r = (rotation * Math.PI) / 180,
    c = Math.cos(r),
    s = Math.sin(r);
  const local = pieces.map((piece) => {
    const dx = piece.position[0] - first.position[0],
      dy = piece.position[1] - first.position[1];
    return {
      ...piece,
      position: [dx * c - dy * s, dx * s + dy * c] as Point2D,
      rotationDeg: (piece.rotationDeg % 360) + rotation,
    };
  });
  const points = local.flatMap(furnitureFootprint);
  const xs = points.map((p) => p[0]);
  const left = Math.min(...xs),
    width = Math.max(...xs) - left;
  const x0 =
    (anchor === 'center'
      ? (length - width) / 2
      : anchor === 'b'
        ? length - width - offset
        : offset) - left;
  const y0 = gap - Math.min(...points.map((p) => p[1]));
  const moved = local.map((piece) => {
    const x = x0 + piece.position[0],
      y = y0 + piece.position[1];
    const position: Point2D = [
      precise(start[0] + ux * x - uy * y),
      precise(start[1] + uy * x + ux * y),
    ];
    return {
      ...piece,
      position,
      rotationDeg: precise((piece.rotationDeg + angle) % 360),
    };
  });
  // Check individual footprints, including the inside corners of non-convex rooms.
  const fits =
    width + (anchor === 'center' ? 0 : offset) <= length + 1e-8 &&
    moved.every((piece) => {
      const corners = furnitureFootprint(piece);
      const area = piece.size[0] * piece.size[1];
      return (
        regionOverlap(room, { polygon: [...corners, corners[0]!] }) >=
        area - 1e-8 * Math.max(1, area)
      );
    });
  return { moved, fits, width };
}

export function applyPlacement(
  house: HouseFile,
  selection: Selection,
  result: ReturnType<typeof fitToEdge>,
): HouseFile {
  if (!result.fits) return house;
  const changes = new Map(
    result.moved.map(({ id, position, rotationDeg }) => [
      id,
      { position, rotationDeg },
    ]),
  );
  const move = <T extends { id: string }>(item: T) =>
    changes.has(item.id) ? { ...item, ...changes.get(item.id) } : item;
  return selection.kind === 'stairs'
    ? { ...house, stairs: house.stairs.map(move) }
    : { ...house, furniture: house.furniture.map(move) };
}
