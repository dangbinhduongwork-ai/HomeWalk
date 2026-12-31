import { triangulatePolygon, type Region } from './polygons';
import {
  footprintBounds,
  stairFootprint,
  subtractFootprint,
} from '../schema/model-geometry';
import { GEOMETRY_TOLERANCE as EPS, roomArea, stairStart } from './geometry';
import type { HouseFile, Level, Point2D, Stair } from './house-file';

export type Cutout = {
  bottom: number;
  top: number;
  polygon: Point2D[];
  bounds: ReturnType<typeof footprintBounds>;
};
export function stairCutouts(
  stairs: readonly Stair[],
  levels: Map<string, Level>,
): Cutout[] {
  return stairs.flatMap((stair) => {
    const from = levels.get(stair.levelId),
      b = levels.get(stair.toLevelId);
    if (!from || !b) return [];
    const a = stairStart(stair, from);
    if (Math.abs(a.elevation - b.elevation) <= EPS) return [];
    const polygon = stairFootprint(stair);
    return [
      {
        bottom: Math.min(a.elevation, b.elevation),
        top: Math.max(a.elevation, b.elevation),
        polygon,
        bounds: footprintBounds(polygon),
      },
    ];
  });
}
export function holesAt(
  polygon: Point2D[],
  elevation: number,
  cutouts: Cutout[],
) {
  const { left, right, front, back } = footprintBounds(polygon);
  return cutouts
    .filter(
      ({ bottom, top, bounds }) =>
        elevation - bottom > EPS &&
        elevation <= top + EPS &&
        left < bounds.right &&
        right > bounds.left &&
        front < bounds.back &&
        back > bounds.front,
    )
    .map((c) => c.polygon);
}

// Voids inside the room outline as convex cutouts, plus the stair openings.
export function openHoles(room: Region, elevation: number, cutouts: Cutout[]) {
  return [...roomVoids(room), ...holesAt(room.polygon, elevation, cutouts)];
}
function roomVoids({ holes }: Region): Point2D[][] {
  return (holes ?? []).flatMap((hole) => {
    const contour = hole.slice(0, -1);
    const indices = triangulatePolygon(contour);
    const pieces: Point2D[][] = [];
    for (let i = 0; i < indices.length; i += 3)
      pieces.push(indices.slice(i, i + 3).map((j) => contour[j]!));
    return pieces;
  });
}

// Input is a closed room or wall. Triangulate concave outlines before clipping.
// Sequential subtraction counts the union of overlapping openings just once.
export function surfacePieces(
  outline: Point2D[],
  holes: Point2D[][],
): Point2D[][] {
  const contour = outline.slice(0, -1);
  if (!holes.length) return [contour];
  const indices = triangulatePolygon(contour);
  let pieces: Point2D[][] = [];
  for (let i = 0; i < indices.length; i += 3)
    pieces.push(indices.slice(i, i + 3).map((j) => contour[j]!));
  for (const hole of holes)
    pieces = pieces.flatMap((piece) => subtractFootprint(piece, hole));
  return pieces;
}

type Measurements = ReadonlyMap<
  string,
  { floorArea: number; ceilingArea: number }
>;
const measured = new WeakMap<HouseFile, Measurements>();

export function roomMeasurements(house: HouseFile): Measurements {
  const cached = measured.get(house);
  if (cached) return cached;
  const levels = new Map(house.levels.map((l) => [l.id, l]));
  const cuts = stairCutouts(house.stairs, levels);
  const result = new Map(
    house.rooms.map((room) => {
      const level = levels.get(room.levelId)!;
      const areaAt = (z: number) =>
        surfacePieces(room.polygon, openHoles(room, z, cuts)).reduce(
          (area, polygon) => area + roomArea({ polygon }),
          0,
        );
      return [
        room.id,
        {
          floorArea: areaAt(level.elevation),
          ceilingArea: areaAt(level.elevation + level.height),
        },
      ];
    }),
  );
  // HouseStore freezes committed models. Drag previews may still be mutable.
  if (Object.isFrozen(house)) measured.set(house, result);
  return result;
}
