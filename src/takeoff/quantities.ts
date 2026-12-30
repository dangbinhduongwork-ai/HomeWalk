import { siteMaterials, siteNames } from '../schema/site';
import { furniturePreset, normalizeFurnitureKind } from '../schema/furniture';
import { roomMeasurements } from '../schema/surfaces';
import { stairFootprint } from '../schema/model-geometry';
import {
  GEOMETRY_TOLERANCE,
  roomArea,
  stairStart,
  wallLength,
} from '../schema/geometry';
import type { HouseFile, Level, Opening, Wall } from '../schema/house-file';
import { openingCut, wallPanels } from '../schema/wall-panels';

const items = {
  wallArea: { label: 'Diện tích tường', unit: 'm²', rate: false },
  wallVolume: { label: 'Thể tích tường', unit: 'm³', rate: true },
  glassRail: { label: 'Lan can kính ngang', unit: 'm²', rate: true },
  floor: { label: 'Diện tích sàn', unit: 'm²', rate: true },
  ceiling: { label: 'Diện tích trần', unit: 'm²', rate: true },
  wallPaint: { label: 'Sơn tường', unit: 'm²', rate: false },
  ceilingPaint: { label: 'Sơn trần', unit: 'm²', rate: false },
  paint: { label: 'Tổng diện tích sơn', unit: 'm²', rate: true },
  openings: { label: 'Ô mở cửa đi và lối thông', unit: 'ô', rate: false },
  roof: { label: 'Mái đã tính trong trần', unit: 'm²', rate: false },
  site: { label: 'Đường và sân', unit: 'm²', rate: true },
  furniture: { label: 'Đồ vật và cây', unit: 'cái', rate: true },
  passage: { label: 'Lối thông', unit: 'cái', rate: false },
  door: { label: 'Cửa đi', unit: 'cái', rate: true },
  window: { label: 'Cửa sổ', unit: 'cái', rate: true },
  stair: { label: 'Cầu thang', unit: 'bộ', rate: true },
  stairFootprint: {
    label: 'Diện tích chiếu bằng cầu thang',
    unit: 'm²',
    rate: false,
  },
} as const;

type Item = keyof typeof items;
type Breakdown = string | null | undefined;

export type QuantityLine = {
  item: Item;
  key: string;
  label: string;
  detail: string;
  unit: (typeof items)[Item]['unit'];
  rate: boolean;
  quantities: number[];
  total: number;
};

export function quantityKey(item: Item, detail?: Breakdown): string {
  return JSON.stringify(detail === undefined ? [item] : [item, detail]);
}

export type RoomQuantity = {
  level: Level;
  room: HouseFile['rooms'][number];
  floorArea: number;
  ceilingArea: number;
  paintedCeiling: number;
};

export type StairQuantity = {
  from: Level;
  to: Level;
  stair: HouseFile['stairs'][number];
  footprint: number;
  rise: number;
};

export type Takeoff = {
  levels: readonly Level[];
  lines: QuantityLine[];
  rooms: RoomQuantity[];
  stairs: StairQuantity[];
};

export function netWallArea(
  wall: Wall,
  levelHeight: number,
  openings: readonly Opening[],
): number {
  const length = wallLength(wall);
  const height = wall.height ?? levelHeight;
  const cuts = openings
    .map((opening) => openingCut(length, height, opening))
    .filter(({ left, right, low, high }) => right > left && high > low);
  return wallPanels(length, height, cuts).reduce(
    (area, { left, right, low, high }) => area + (right - left) * (high - low),
    0,
  );
}

const vi = new Intl.Collator('vi', { numeric: true });
const itemOrder = Object.keys(items) as Item[];
const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0);

export function dimensions(first: number, second: number): string {
  return `${String(first).replace('.', ',')} × ${String(second).replace('.', ',')} m`;
}

export function measureHouse(
  house: HouseFile,
  includeFurniture = false,
): Takeoff {
  const levels = new Map(
    house.levels.map((level, index) => [level.id, { level, index }]),
  );
  const openingsByWall = new Map<string, Opening[]>();
  for (const opening of house.openings) {
    const list = openingsByWall.get(opening.wallId) ?? [];
    list.push(opening);
    openingsByWall.set(opening.wallId, list);
  }

  const lines = new Map<string, QuantityLine>();
  const rooms: RoomQuantity[] = [];
  const stairs: StairQuantity[] = [];
  function add(index: number, item: Item, amount: number, detail?: Breakdown) {
    const key = quantityKey(item, detail);
    let line = lines.get(key);
    if (!line) {
      const { label, unit, rate } = items[item];
      line = {
        item,
        key,
        label,
        detail: detail === null ? 'Chưa khai báo' : (detail ?? ''),
        unit,
        rate:
          rate &&
          (item !== 'furniture' || includeFurniture) &&
          (detail !== undefined || item === 'paint' || item === 'stair'),
        quantities: Array<number>(house.levels.length).fill(0),
        total: 0,
      };
      lines.set(key, line);
    }
    line.quantities[index] = (line.quantities[index] ?? 0) + amount;
  }

  for (const wall of house.walls) {
    const entry = levels.get(wall.levelId);
    if (!entry) continue;
    const { level, index } = entry;
    const openings = openingsByWall.get(wall.id) ?? [];
    const area = netWallArea(wall, level.height, openings);
    if (wall.material === 'glass-railing') {
      add(index, 'glassRail', area, 'Theo biên sàn');
    } else {
      const volume = area * wall.thickness;
      add(index, 'wallArea', area);
      add(index, 'wallArea', area, wall.material);
      add(index, 'wallVolume', volume);
      add(index, 'wallVolume', volume, wall.material);
      const paint = (wall.paintSides ?? 2) * area;
      add(index, 'wallPaint', paint);
      add(index, 'paint', paint);
    }
    for (const opening of openings) {
      if (opening.type === 'door') add(index, 'openings', 1);
      const kind = opening.doorStyle === 'passage' ? 'passage' : opening.type;
      const style =
        opening.doorStyle === 'sliding'
          ? 'Kính lùa · '
          : opening.doorStyle === 'solid'
            ? 'Gỗ kín · '
            : opening.doorSwing
              ? 'Cánh mở · '
              : '';
      add(index, kind, 1);
      add(index, kind, 1, style + dimensions(opening.width, opening.height));
    }
  }

  for (const strip of house.site ?? []) {
    const entry = levels.get(strip.levelId);
    if (!entry) continue;
    const area =
      Math.hypot(wallLength(strip), strip.endHeight - strip.startHeight) *
      strip.width;
    add(entry.index, 'site', area);
    add(
      entry.index,
      'site',
      area,
      siteNames[strip.kind] + ' · ' + siteMaterials[strip.finish].label,
    );
  }

  for (const item of house.furniture) {
    const entry = levels.get(item.levelId);
    const kind = normalizeFurnitureKind(item.kind);
    if (entry && kind === 'glass-railing')
      add(entry.index, 'glassRail', item.size[0] * item.size[2], 'Đoạn rời');
    else if (entry && kind !== 'person') {
      const preset = furniturePreset(kind);
      const label =
        item.name ?? (preset.kind === kind ? preset.label : item.kind.trim());
      const [w, d, h] = item.size;
      const detail =
        label +
        ' · ' +
        dimensions(w, d) +
        ' · cao ' +
        String(h).replace('.', ',') +
        ' m' +
        (item.finish ? ' · ' + item.finish : '');
      add(entry.index, 'furniture', 1);
      add(entry.index, 'furniture', 1, detail);
    }
  }

  const measurements = roomMeasurements(house);
  for (const room of house.rooms) {
    const entry = levels.get(room.levelId);
    if (!entry) continue;
    const { level, index } = entry;
    const { floorArea, ceilingArea } = measurements.get(room.id)!;
    const paintedCeiling =
      (room.paintCeiling ?? room.ceilingMaterial !== 'mai-tre')
        ? ceilingArea
        : 0;
    rooms.push({ level, room, floorArea, ceilingArea, paintedCeiling });
    add(index, 'floor', floorArea);
    add(index, 'floor', floorArea, room.floorMaterial);
    add(index, 'ceiling', ceilingArea);
    add(index, 'ceiling', ceilingArea, room.ceilingMaterial ?? null);
    if (
      room.ceilingMaterial === 'mai-tre' ||
      room.ceilingMaterial === 'mai-bang'
    )
      add(
        index,
        'roof',
        ceilingArea,
        room.ceilingMaterial === 'mai-tre' ? 'Mái tre' : 'Mái bằng',
      );
    add(index, 'ceilingPaint', paintedCeiling);
    add(index, 'paint', paintedCeiling);
  }

  for (const stair of house.stairs) {
    const from = levels.get(stair.levelId);
    const to = levels.get(stair.toLevelId);
    if (!from || !to) continue;
    const footprint =
      stair.style === 'spiral'
        ? roomArea({ polygon: stairFootprint(stair) })
        : stair.width * stair.length;
    const height = Math.abs(
      to.level.elevation - stairStart(stair, from.level).elevation,
    );
    const rise = height <= GEOMETRY_TOLERANCE ? 0 : height;
    stairs.push({ from: from.level, to: to.level, stair, footprint, rise });
    add(from.index, 'stair', 1);
    add(from.index, 'stairFootprint', footprint);
  }

  return {
    levels: house.levels,
    lines: [...lines.values()]
      .sort(
        (a, b) =>
          itemOrder.indexOf(a.item) - itemOrder.indexOf(b.item) ||
          vi.compare(a.detail, b.detail),
      )
      .map((line) => ({
        ...line,
        total: sum(line.quantities),
      })),
    rooms,
    stairs,
  };
}
