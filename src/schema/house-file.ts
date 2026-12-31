import { z } from 'zod';
import { siteOutline } from './site';
import {
  polygonBounds,
  boundsIntersect,
  sharedSpan,
  isSimpleRoom,
  regionOverlap,
} from './polygons';
import {
  GEOMETRY_TOLERANCE,
  pointsCoincide,
  slidingTravel,
  stairStart,
  roomArea,
  wallLength,
} from './geometry';

const text = z.string().regex(/\S/, 'Expected non-blank text.');
const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Expected a #RRGGBB hex color.');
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
  paintSides: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
  color: hexColor.optional(),
});

const openingSchema = z.strictObject({
  id: text,
  wallId: text,
  type: z.enum(['door', 'window']),
  offset: nonNegativeLength,
  width: positiveLength,
  height: positiveLength,
  sillHeight: nonNegativeLength,
  doorSwing: z.enum(['inward', 'outward']).optional(),
  doorStyle: z.enum(['solid', 'passage', 'sliding']).optional(),
});

const roomSchema = z.strictObject({
  id: text,
  levelId: text,
  name: text,
  polygon: z.array(pointSchema).min(4),
  holes: z.array(z.array(pointSchema).min(4)).min(1).optional(),
  floorMaterial: text,
  floorColor: hexColor.optional(),
  paintCeiling: z.boolean().optional(),
  ceilingMaterial: text.optional(),
  ceilingColor: hexColor.optional(),
});

export const stairStyleSchema = z.enum([
  'straight',
  'l-shape',
  'u-shape',
  'spiral',
]);

const stairSchema = z.strictObject({
  id: text,
  levelId: text,
  toLevelId: text,
  startHeight: nonNegativeLength.optional(),
  position: pointSchema,
  rotationDeg: number,
  width: positiveLength,
  length: positiveLength,
  style: stairStyleSchema.optional(),
  steps: number.int().min(5).max(64).optional(),
  landing: positiveLength.optional(),
  flightSteps: number.int().min(2).max(61).optional(),
  gap: nonNegativeLength.optional(),
  sweep: number.min(90).max(350).optional(),
  mirrored: z.boolean().optional(),
  finish: z.enum(['concrete', 'wood', 'stone', 'tile']).optional(),
  treadThickness: positiveLength.optional(),
  railing: z.enum(['wood', 'metal', 'traditional', 'glass']).optional(),
  railColor: hexColor.optional(),
  railHeight: positiveLength.optional(),
  railSide: z.enum(['left', 'right', 'both', 'auto']).optional(),
  color: hexColor.optional(),
});

const furnitureItemSchema = z.strictObject({
  id: text,
  levelId: text,
  kind: text,
  name: text.max(80).optional(),
  groupId: text.optional(),
  elevation: nonNegativeLength.optional(),
  finish: z
    .enum([
      'wood',
      'stone',
      'paint',
      'metal',
      'fabric',
      'glass',
      'concrete',
      'ceramic',
    ])
    .optional(),
  sections: number.int().min(1).max(12).optional(),
  topFinish: z.enum(['wood', 'stone', 'concrete', 'metal']).optional(),
  topThickness: positiveLength.optional(),
  front: z.enum(['doors', 'drawers', 'open']).optional(),
  handles: z.enum(['bar', 'knob', 'none']).optional(),
  position: pointSchema,
  rotationDeg: number,
  size: z.tuple([positiveLength, positiveLength, positiveLength]),
  color: hexColor.optional(),
});

const siteSchema = z.strictObject({
  id: text,
  levelId: text,
  kind: z.enum(['road', 'yard', 'ramp']),
  name: text.max(80).optional(),
  start: pointSchema,
  end: pointSchema,
  width: positiveLength,
  startHeight: number,
  endHeight: number,
  finish: z.enum(['asphalt', 'concrete', 'tile', 'stone', 'grass']),
  markings: z.boolean().optional(),
  frontage: z.enum(['top', 'right', 'bottom', 'left']).optional(),
});

const houseFileShape = z.strictObject({
  version: z.literal(1),
  meta: z.strictObject({
    name: text,
    northAngleDeg: number,
    groundColor: hexColor.optional(),
    landscape: z
      .strictObject({
        lawn: z.boolean(),
        trees: number.int().min(0).max(36),
        groveTrees: number.int().min(0).max(160).optional(),
        gardenPath: z.boolean().optional(),
        extendRoad: z.boolean().optional(),
        sunAzimuth: number.min(0).max(360),
        sunElevation: number.min(1).max(90),
      })
      .optional(),
  }),
  levels: z.array(levelSchema),
  walls: z.array(wallSchema),
  openings: z.array(openingSchema),
  rooms: z.array(roomSchema),
  stairs: z.array(stairSchema),
  furniture: z.array(furnitureItemSchema),
  site: z.array(siteSchema).optional(),
});

export type SiteStrip = z.infer<typeof siteSchema>;
export type Point2D = z.infer<typeof pointSchema>;
export type Level = z.infer<typeof levelSchema>;
export type Wall = z.infer<typeof wallSchema>;
export type Opening = z.infer<typeof openingSchema>;
export type Room = z.infer<typeof roomSchema>;
export type StairStyle = z.infer<typeof stairStyleSchema>;
export type Stair = z.infer<typeof stairSchema>;
export type FurnitureItem = z.infer<typeof furnitureItemSchema>;

const entityCollections = [
  'levels',
  'walls',
  'openings',
  'rooms',
  'stairs',
  'furniture',
  'site',
] as const;
const levelCollections = [
  'walls',
  'rooms',
  'stairs',
  'furniture',
  'site',
] as const;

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
    for (const [index, { id }] of (house[collection] ?? []).entries()) {
      if (ids.has(id))
        report(collection, index, 'id', 'Mã định danh bị trùng.');
      ids.add(id);
    }
  }

  const levels = new Map(house.levels.map((level) => [level.id, level]));
  for (const collection of levelCollections) {
    for (const [index, { levelId }] of (house[collection] ?? []).entries()) {
      if (!levels.has(levelId)) {
        report(collection, index, 'levelId', 'Mã tầng không tồn tại.');
      }
    }
  }
  const roomBounds = house.rooms.map((room) => polygonBounds(room.polygon));
  const linked = new Set<string>();
  for (const [index, strip] of (house.site ?? []).entries()) {
    const length = wallLength(strip);
    if (
      !Number.isFinite(length) ||
      length <= GEOMETRY_TOLERANCE ||
      strip.width <= GEOMETRY_TOLERANCE
    )
      report(
        'site',
        index,
        'end',
        'Đường và nền cần hai điểm khác nhau và bề rộng dương.',
      );
    const polygon = siteOutline(strip);
    polygon.push(polygon[0]!);
    const bounds = polygonBounds(polygon);
    if (
      house.rooms.some(
        (r, i) =>
          r.levelId === strip.levelId &&
          boundsIntersect(bounds, roomBounds[i]!) &&
          regionOverlap(r, { polygon }) > GEOMETRY_TOLERANCE,
      )
    )
      report(
        'site',
        index,
        'start',
        'Đường hoặc nền đang chồng lên phòng. Hãy đặt ngoài nhà.',
      );
    if (strip.frontage) {
      const key = JSON.stringify([strip.levelId, strip.kind]);
      if (linked.has(key))
        report(
          'site',
          index,
          'frontage',
          'Trùng thành phần của bộ đường trước nhà.',
        );
      linked.add(key);
    }
  }
  for (const [index, stair] of house.stairs.entries()) {
    if (
      !Number.isFinite(stair.width) ||
      stair.width <= GEOMETRY_TOLERANCE ||
      !Number.isFinite(stair.length) ||
      stair.length <= GEOMETRY_TOLERANCE
    ) {
      report(
        'stairs',
        index,
        'width',
        'Kích thước cầu thang phải lớn hơn dung sai hình học.',
      );
    }
    if (
      stair.landing !== undefined &&
      ((stair.style === 'u-shape' &&
        stair.landing >= stair.length - GEOMETRY_TOLERANCE) ||
        (stair.style === 'l-shape' &&
          stair.landing >=
            Math.min(stair.length, stair.width) - GEOMETRY_TOLERANCE))
    ) {
      report(
        'stairs',
        index,
        'landing',
        'Chiếu nghỉ phải nhỏ hơn chiều dài vế thang và nằm trong khung.',
      );
    }
    if (
      stair.style === 'u-shape' &&
      stair.gap !== undefined &&
      stair.gap >= stair.width - GEOMETRY_TOLERANCE
    ) {
      report(
        'stairs',
        index,
        'gap',
        'Khoảng hở phải nhỏ hơn chiều rộng thang.',
      );
    }
    if (
      stair.flightSteps !== undefined &&
      (stair.style === 'u-shape' || stair.style === 'l-shape') &&
      (!stair.steps || stair.flightSteps > stair.steps - 3)
    ) {
      report(
        'stairs',
        index,
        'flightSteps',
        'Mỗi vế cần ít nhất hai bậc và một chiếu nghỉ ở giữa.',
      );
    }
    const from = levels.get(stair.levelId),
      to = levels.get(stair.toLevelId);
    if (
      from &&
      to &&
      (Math.abs(from.elevation - to.elevation) <= GEOMETRY_TOLERANCE ||
        (stair.startHeight &&
          stairStart(stair, from).elevation >=
            to.elevation - GEOMETRY_TOLERANCE))
    ) {
      report(
        'stairs',
        index,
        'toLevelId',
        stair.startHeight
          ? 'Chân thang nâng cao phải thấp hơn tầng đến.'
          : 'Cầu thang phải nối hai tầng khác cao độ.',
      );
    }
    if (!levels.has(stair.toLevelId)) {
      report('stairs', index, 'toLevelId', 'Mã tầng đến không tồn tại.');
    }
  }

  for (const [index, item] of house.furniture.entries()) {
    if (item.topThickness !== undefined && item.topThickness >= item.size[2]) {
      report(
        'furniture',
        index,
        'topThickness',
        'Mặt bàn phải mỏng hơn chiều cao tủ.',
      );
    }
  }

  const walls = new Map<
    string,
    { length: number; height: number | undefined }
  >();
  for (const [index, wall] of house.walls.entries()) {
    const length = wallLength(wall);
    if (!Number.isFinite(length) || length <= GEOMETRY_TOLERANCE) {
      report(
        'walls',
        index,
        'end',
        'Tường phải có chiều dài hữu hạn lớn hơn 0.',
      );
    }
    if (
      house.walls
        .slice(0, index)
        .some(
          (other) => other.levelId === wall.levelId && sharedSpan(wall, other),
        )
    ) {
      report(
        'walls',
        index,
        'start',
        'Tường trùng một phần hoặc toàn bộ với tường khác.',
      );
    }
    walls.set(wall.id, {
      length,
      height: wall.height ?? levels.get(wall.levelId)?.height,
    });
  }

  for (const [index, opening] of house.openings.entries()) {
    const wall = walls.get(opening.wallId);
    if (!wall) {
      report('openings', index, 'wallId', 'Mã tường không tồn tại.');
      continue;
    }

    if (opening.type !== 'door' && opening.doorSwing) {
      report('openings', index, 'doorSwing', 'Chỉ cửa đi mới có cánh mở.');
    }
    if (
      opening.doorStyle &&
      (opening.type !== 'door' ||
        (opening.doorStyle !== 'solid' && opening.doorSwing !== undefined) ||
        (opening.doorStyle === 'solid' && !opening.doorSwing))
    ) {
      report(
        'openings',
        index,
        'doorStyle',
        'Lối thông và cửa lùa không có hướng mở quay. Cửa gỗ kín cần có hướng mở.',
      );
    }
    if (
      opening.doorStyle === 'sliding' &&
      !slidingTravel(wall.length, opening, house.openings)
    ) {
      report(
        'openings',
        index,
        'width',
        'Cần chừa một đoạn tường bên cạnh rộng ít nhất bằng ô cửa để trượt cánh.',
      );
    }
    const halfWidth = opening.width / 2;
    if (
      house.openings
        .slice(0, index)
        .some(
          (other) =>
            other.wallId === opening.wallId &&
            Math.abs(other.offset - opening.offset) <
              (other.width + opening.width) / 2 - GEOMETRY_TOLERANCE &&
            Math.min(
              other.sillHeight + other.height,
              opening.sillHeight + opening.height,
            ) -
              Math.max(other.sillHeight, opening.sillHeight) >
              GEOMETRY_TOLERANCE,
        )
    ) {
      report(
        'openings',
        index,
        'offset',
        'Hai ô cửa trên cùng tường chồng lên nhau.',
      );
    }
    if (
      opening.offset - halfWidth < -GEOMETRY_TOLERANCE ||
      opening.offset + halfWidth - wall.length > GEOMETRY_TOLERANCE
    ) {
      report(
        'openings',
        index,
        'offset',
        'Ô cửa vượt quá chiều dài đoạn tường.',
      );
    }
    if (
      wall.height !== undefined &&
      opening.sillHeight + opening.height - wall.height > GEOMETRY_TOLERANCE
    ) {
      report('openings', index, 'height', 'Ô cửa vượt quá chiều cao tường.');
    }
  }

  const checked = new Map<string, number[]>();
  for (const [index, room] of house.rooms.entries()) {
    const earlier = checked.get(room.levelId) ?? [];
    const first = room.polygon[0];
    const last = room.polygon.at(-1);
    if (!first || !last || !pointsCoincide(first, last)) {
      report(
        'rooms',
        index,
        'polygon',
        'Đường bao phòng phải khép kín về điểm đầu.',
      );
      continue;
    }

    const area = roomArea(room);
    if (!Number.isFinite(area) || area === 0) {
      report(
        'rooms',
        index,
        'polygon',
        'Đường bao phòng phải có diện tích hữu hạn lớn hơn 0.',
      );
    } else if (!isSimpleRoom(room.polygon)) {
      report(
        'rooms',
        index,
        'polygon',
        'Đường bao phòng bị tự cắt hoặc có cạnh dài bằng 0.',
      );
    } else if (room.holes && !room.holes.every(isSimpleRoom)) {
      report(
        'rooms',
        index,
        'holes',
        'Phần rỗng trong phòng phải là đường khép kín và không tự cắt.',
      );
    } else if (
      room.holes &&
      regionOverlap(room, room) <= GEOMETRY_TOLERANCE ** 2
    ) {
      report(
        'rooms',
        index,
        'holes',
        'Phần rỗng không được chiếm hết diện tích phòng.',
      );
    } else if (
      earlier.some(
        (i) =>
          boundsIntersect(roomBounds[i]!, roomBounds[index]!) &&
          regionOverlap(house.rooms[i]!, room) > GEOMETRY_TOLERANCE ** 2,
      )
    ) {
      report(
        'rooms',
        index,
        'polygon',
        'Các phòng cùng tầng không được chồng diện tích.',
      );
    }
    earlier.push(index);
    checked.set(room.levelId, earlier);
  }
});

export type HouseFile = z.infer<typeof houseFileSchema>;

export function parseHouseFile(value: unknown): HouseFile {
  return houseFileSchema.parse(value);
}
