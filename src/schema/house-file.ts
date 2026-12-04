import { z } from 'zod';
import {
  GEOMETRY_TOLERANCE,
  pointsCoincide,
  roomArea,
  wallLength,
} from './geometry';

const text = z.string().regex(/\S/, 'Expected non-blank text.');
const number = z.number();
const positiveLength = number.positive();
const nonNegativeLength = number.nonnegative();
const pointSchema = z.tuple([number, number]);

const levelSchema = z.strictObject({
  id: text,
  name: text,
  elevation: number,
  height: positiveLength,
  floorThickness: nonNegativeLength,
});

const wallSchema = z.strictObject({
  id: text,
  levelId: text,
  start: pointSchema,
  end: pointSchema,
  thickness: positiveLength,
  height: positiveLength.optional(),
  material: text,
});

const openingSchema = z.strictObject({
  id: text,
  wallId: text,
  type: z.enum(['door', 'window']),
  offset: nonNegativeLength,
  width: positiveLength,
  height: positiveLength,
  sillHeight: nonNegativeLength,
});

const roomSchema = z.strictObject({
  id: text,
  levelId: text,
  name: text,
  polygon: z.array(pointSchema).min(4),
  floorMaterial: text,
  ceilingMaterial: text.optional(),
});

const stairSchema = z.strictObject({
  id: text,
  levelId: text,
  toLevelId: text,
  position: pointSchema,
  rotationDeg: number,
  width: positiveLength,
  length: positiveLength,
});

const furnitureItemSchema = z.strictObject({
  id: text,
  levelId: text,
  kind: text,
  position: pointSchema,
  rotationDeg: number,
  size: z.tuple([positiveLength, positiveLength, positiveLength]),
});

const houseFileShape = z.strictObject({
  version: z.literal(1),
  meta: z.strictObject({ name: text, northAngleDeg: number }),
  levels: z.array(levelSchema),
  walls: z.array(wallSchema),
  openings: z.array(openingSchema),
  rooms: z.array(roomSchema),
  stairs: z.array(stairSchema),
  furniture: z.array(furnitureItemSchema),
});

export type Point2D = z.infer<typeof pointSchema>;
export type Level = z.infer<typeof levelSchema>;
export type Wall = z.infer<typeof wallSchema>;
export type Opening = z.infer<typeof openingSchema>;
export type Room = z.infer<typeof roomSchema>;
export type Stair = z.infer<typeof stairSchema>;
export type FurnitureItem = z.infer<typeof furnitureItemSchema>;

const entityCollections = [
  'levels',
  'walls',
  'openings',
  'rooms',
  'stairs',
  'furniture',
] as const;
const levelCollections = ['walls', 'rooms', 'stairs', 'furniture'] as const;

export const houseFileSchema = houseFileShape.superRefine((house, ctx) => {
  const report = (
    collection: (typeof entityCollections)[number],
    index: number,
    field: string,
    message: string,
  ) =>
    ctx.addIssue({ code: 'custom', path: [collection, index, field], message });

  for (const collection of entityCollections) {
    const ids = new Set<string>();
    for (const [index, { id }] of house[collection].entries()) {
      if (ids.has(id)) report(collection, index, 'id', 'Duplicate ID.');
      ids.add(id);
    }
  }

  const levels = new Map(house.levels.map((level) => [level.id, level]));
  for (const collection of levelCollections) {
    for (const [index, { levelId }] of house[collection].entries()) {
      if (!levels.has(levelId)) {
        report(collection, index, 'levelId', 'Unknown level ID.');
      }
    }
  }
  for (const [index, stair] of house.stairs.entries()) {
    if (!levels.has(stair.toLevelId)) {
      report('stairs', index, 'toLevelId', 'Unknown destination level ID.');
    }
  }

  const walls = new Map<
    string,
    { length: number; height: number | undefined }
  >();
  for (const [index, wall] of house.walls.entries()) {
    const length = wallLength(wall);
    if (!Number.isFinite(length) || length <= GEOMETRY_TOLERANCE) {
      report('walls', index, 'end', 'Wall must have a finite, nonzero length.');
    }
    walls.set(wall.id, {
      length,
      height: wall.height ?? levels.get(wall.levelId)?.height,
    });
  }

  for (const [index, opening] of house.openings.entries()) {
    const wall = walls.get(opening.wallId);
    if (!wall) {
      report('openings', index, 'wallId', 'Unknown wall ID.');
      continue;
    }

    const halfWidth = opening.width / 2;
    if (
      opening.offset - halfWidth < -GEOMETRY_TOLERANCE ||
      opening.offset + halfWidth - wall.length > GEOMETRY_TOLERANCE
    ) {
      report(
        'openings',
        index,
        'offset',
        'Opening extends beyond the wall segment.',
      );
    }
    if (
      wall.height !== undefined &&
      opening.sillHeight + opening.height - wall.height > GEOMETRY_TOLERANCE
    ) {
      report('openings', index, 'height', 'Opening extends above the wall.');
    }
  }

  for (const [index, room] of house.rooms.entries()) {
    const first = room.polygon[0];
    const last = room.polygon.at(-1);
    if (!first || !last || !pointsCoincide(first, last)) {
      report(
        'rooms',
        index,
        'polygon',
        'Room polygon must end at its first point.',
      );
      continue;
    }

    const area = roomArea(room);
    if (!Number.isFinite(area) || area === 0) {
      report(
        'rooms',
        index,
        'polygon',
        'Room polygon must have a finite, nonzero area.',
      );
    }
  }
});

export type HouseFile = z.infer<typeof houseFileSchema>;

export function parseHouseFile(value: unknown): HouseFile {
  return houseFileSchema.parse(value);
}
