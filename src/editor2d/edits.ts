import { furniturePreset } from '../schema/furniture';
import {
  GEOMETRY_TOLERANCE,
  pointOnWall,
  pointsCoincide,
  slidingTravel,
  wallLength,
} from '../schema/geometry';
import type {
  FurnitureItem,
  HouseFile,
  Level,
  Opening,
  Point2D,
  Room,
  Stair,
  StairStyle,
  Wall,
} from '../schema/house-file';
import { projectOntoWall, roundToGrid, smallestRoomAt } from './geometry';
import { rebuildRooms, uncoveredWalls } from './room-topology';

export type Selection =
  | { kind: 'walls' | 'openings' | 'rooms' | 'stairs' | 'site'; id: string }
  | { kind: 'furniture'; id: string; others?: readonly string[] };

export function selectedIds(selection?: Selection): string[] {
  return selection?.kind === 'furniture'
    ? [selection.id, ...(selection.others ?? [])]
    : [];
}

export function furnitureSelection(
  ids: readonly string[],
): Selection | undefined {
  const [id, ...others] = ids;
  if (!id) return undefined;
  return others.length
    ? { kind: 'furniture', id, others }
    : { kind: 'furniture', id };
}

// Keep shared joins aligned after group transforms, including angled cabinets.
export const furnitureCoord = (value: number) =>
  Math.round(value * 1e9) / 1e9 || 0;

export function translateFurniture(
  house: HouseFile,
  selection: Selection,
  [dx, dy]: Point2D,
): HouseFile {
  const ids = new Set(selectedIds(selection));
  return {
    ...house,
    furniture: house.furniture.map((item) =>
      ids.has(item.id)
        ? {
            ...item,
            position: [
              furnitureCoord(item.position[0] + dx),
              furnitureCoord(item.position[1] + dy),
            ],
          }
        : item,
    ),
  };
}

export function attachFurniture(
  house: HouseFile,
  item: FurnitureItem,
  where: 'above' | 'next',
) {
  const angle = ((item.rotationDeg % 360) * Math.PI) / 180;
  const copy: FurnitureItem = { ...item };
  if (where === 'above')
    copy.elevation = furnitureCoord((item.elevation ?? 0) + item.size[2]);
  else
    copy.position = [
      furnitureCoord(item.position[0] + item.size[0] * Math.cos(angle)),
      furnitureCoord(item.position[1] + item.size[0] * Math.sin(angle)),
    ];
  return pasteFurniture(house, item.levelId, [copy], 0);
}

export function rotateFurniture(
  house: HouseFile,
  selection: Selection,
  degrees: number,
): HouseFile {
  const ids = new Set(selectedIds(selection));
  const items = house.furniture.filter((item) => ids.has(item.id));
  if (!items.length) return house;
  const cx = items.reduce((sum, i) => sum + i.position[0], 0) / items.length;
  const cy = items.reduce((sum, i) => sum + i.position[1], 0) / items.length;
  const radians = (degrees * Math.PI) / 180,
    c = Math.cos(radians),
    s = Math.sin(radians);
  return {
    ...house,
    furniture: house.furniture.map((item) => {
      if (!ids.has(item.id)) return item;
      const x = item.position[0] - cx,
        y = item.position[1] - cy;
      return {
        ...item,
        rotationDeg: (item.rotationDeg + degrees) % 360,
        position: [
          furnitureCoord(cx + x * c - y * s),
          furnitureCoord(cy + x * s + y * c),
        ],
      };
    }),
  };
}

function newGroupId(furniture: readonly FurnitureItem[]) {
  return nextId(
    furniture.flatMap((i) => (i.groupId ? [{ id: i.groupId }] : [])),
    'bo',
  );
}
export function furnitureGroup(house: HouseFile, item: FurnitureItem) {
  return item.groupId
    ? house.furniture.filter(
        (i) => i.levelId === item.levelId && i.groupId === item.groupId,
      )
    : [];
}
export function groupFurniture(
  house: HouseFile,
  selection: Selection,
  separate = false,
): HouseFile {
  const ids = new Set(selectedIds(selection));
  const groupId = separate ? undefined : newGroupId(house.furniture);
  return {
    ...house,
    furniture: house.furniture.map((item) =>
      ids.has(item.id) ? { ...item, groupId } : item,
    ),
  };
}

export function pasteFurniture(
  house: HouseFile,
  levelId: string,
  source: readonly FurnitureItem[],
  offset: number,
) {
  if (!source.length || !house.levels.some((level) => level.id === levelId))
    return undefined;
  const furniture = [...house.furniture];
  const ids: string[] = [];
  const groups = new Map<string, string>();
  for (const item of source) {
    const id = nextId(
      furniture,
      item.kind.trim().toLowerCase() === 'person' ? 'nguoi' : 'noi-that',
    );
    ids.push(id);
    const copy = { ...item };
    if (item.groupId) {
      if (source.filter((i) => i.groupId === item.groupId).length > 1) {
        const fresh = groups.get(item.groupId) ?? newGroupId(furniture);
        groups.set(item.groupId, fresh);
        copy.groupId = fresh;
      } else delete copy.groupId;
    }
    furniture.push({
      ...copy,
      id,
      levelId,
      size: [...item.size],
      position: offset
        ? [
            furnitureCoord(item.position[0] + offset),
            furnitureCoord(item.position[1] + offset),
          ]
        : [...item.position],
    });
  }
  return {
    house: { ...house, furniture },
    selection: furnitureSelection(ids)!,
  };
}

type RoomDefaults = {
  floorMaterial?: string;
  floorColor?: string;
};

function roundMm(value: number): number {
  return Math.round(value * 1000) / 1000 || 0;
}

export function nextId(
  entities: readonly { id: string }[],
  prefix: string,
): string {
  const taken = new Set(entities.map(({ id }) => id));
  let number = entities.length + 1;
  while (taken.has(`${prefix}-${number}`)) number++;
  return `${prefix}-${number}`;
}

export function newRoom(
  rooms: readonly Room[],
  levelId: string,
  polygon: Point2D[],
  defaults?: RoomDefaults,
): Room {
  const names = new Set(
    rooms.filter((room) => room.levelId === levelId).map(({ name }) => name),
  );
  let number = 1;
  while (names.has(`Phòng ${number}`)) number++;
  return {
    id: nextId(rooms, 'phong'),
    levelId,
    polygon,
    name: `Phòng ${number}`,
    floorMaterial: defaults?.floorMaterial ?? 'gach',
    ...(defaults?.floorColor ? { floorColor: defaults.floorColor } : {}),
  };
}

export function changeWalls(
  house: HouseFile,
  walls: Wall[],
  levelId: string,
  defaults?: RoomDefaults,
): HouseFile {
  walls = uncoveredWalls(house.walls, walls, levelId);
  const rooms = rebuildRooms(house, walls, levelId, (entries, polygon) =>
    newRoom(entries, levelId, polygon, defaults),
  );
  const wallIds = new Set(walls.map(({ id }) => id));
  return {
    ...house,
    walls,
    rooms,
    openings: house.openings.filter(({ wallId }) => wallIds.has(wallId)),
  };
}

export function removeSelection(
  house: HouseFile,
  selection: Selection,
): HouseFile {
  const { kind, id } = selection;
  if (kind === 'site') {
    const selected = house.site?.find((s) => s.id === id);
    return {
      ...house,
      site: house.site?.filter(
        (s) =>
          s.id !== id &&
          !(selected?.frontage && s.frontage && s.levelId === selected.levelId),
      ),
    };
  }
  if (kind === 'walls') {
    const wall = house.walls.find((wall) => wall.id === id);
    return wall
      ? changeWalls(
          house,
          house.walls.filter((wall) => wall.id !== id),
          wall.levelId,
        )
      : house;
  }
  if (kind === 'openings')
    return {
      ...house,
      openings: house.openings.filter((opening) => opening.id !== id),
    };
  if (kind === 'stairs')
    return {
      ...house,
      stairs: house.stairs.filter((stair) => stair.id !== id),
    };
  if (kind === 'furniture')
    return {
      ...house,
      furniture: house.furniture.filter(
        (item) => !selectedIds(selection).includes(item.id),
      ),
    };
  return { ...house, rooms: house.rooms.filter((room) => room.id !== id) };
}

export function newOpening(
  house: HouseFile,
  wall: Wall,
  type: Opening['type'],
  offset: number,
  gridStep = 0.001,
): Opening | undefined {
  const wallHeight =
    wall.height ?? house.levels.find(({ id }) => id === wall.levelId)?.height;
  if (wallHeight === undefined) return undefined;
  const door = type === 'door';
  let start = 0;
  let end = wallLength(wall);
  for (const opening of house.openings) {
    if (opening.wallId !== wall.id) continue;
    const left = opening.offset - opening.width / 2;
    const right = opening.offset + opening.width / 2;
    if (offset <= left) end = Math.min(end, left);
    else if (offset >= right) start = Math.max(start, right);
    else return undefined;
  }
  if (end - start <= GEOMETRY_TOLERANCE) return undefined;
  const width = Math.min(door ? 0.9 : 1.2, end - start);
  const sillHeight = door ? 0 : Math.min(0.9, wallHeight / 2);
  // Aim for the grid, but stay clear of the wall ends and other openings.
  const centre = roundOffsetInward(
    roundToGrid(offset, gridStep),
    start + width / 2,
    end - width / 2,
  );
  return {
    id: nextId(house.openings, 'cua'),
    wallId: wall.id,
    type,
    offset: centre,
    width,
    height: Math.min(door ? 2.1 : 1.1, wallHeight - sillHeight),
    sillHeight,
    ...(door ? { doorSwing: 'inward' as const } : {}),
  };
}

export function stairDefaultSize(style: StairStyle): {
  width: number;
  length: number;
} {
  switch (style) {
    case 'l-shape':
      return { width: 2.2, length: 2.4 };
    case 'u-shape':
      return { width: 2.2, length: 3.2 };
    case 'spiral':
      return { width: 1.8, length: 1.8 };
    default:
      return { width: 1, length: 3.2 };
  }
}

export function newStair(
  house: HouseFile,
  levelId: string,
  position: Point2D,
  defaults?: { style?: StairStyle; color?: string },
): Stair | undefined {
  if (house.levels.length < 2) return undefined;
  const current = house.levels.find(({ id }) => id === levelId);
  if (!current) return undefined;
  const others = house.levels.filter(({ id }) => id !== levelId);
  const above = others
    .filter(({ elevation }) => elevation > current.elevation)
    .sort((a, b) => a.elevation - b.elevation);
  const below = others
    .filter(({ elevation }) => elevation < current.elevation)
    .sort((a, b) => b.elevation - a.elevation);
  const target = above[0] ?? below[0] ?? others[0];
  if (!target) return undefined;
  const style = defaults?.style ?? 'straight';
  const { width, length } = stairDefaultSize(style);
  return {
    id: nextId(house.stairs, 'cau-thang'),
    levelId,
    toLevelId: target.id,
    position,
    rotationDeg: 0,
    width,
    length,
    railing: 'traditional',
    ...(style !== 'straight' ? { style } : {}),
    ...(defaults?.color ? { color: defaults.color } : {}),
  };
}

export function newFurniture(
  house: HouseFile,
  levelId: string,
  kind: string,
  position: Point2D,
  defaults?: { color?: string },
): FurnitureItem {
  const preset = furniturePreset(kind);
  const prefix = preset.kind === 'person' ? 'nguoi' : 'noi-that';
  return {
    id: nextId(house.furniture, prefix),
    levelId,
    kind: preset.kind,
    position,
    rotationDeg: 0,
    size: [...preset.size],
    ...(preset.elevation ? { elevation: preset.elevation } : {}),
    ...(defaults?.color ? { color: defaults.color } : {}),
  };
}

export function addLevel(house: HouseFile): {
  house: HouseFile;
  level: Level;
} {
  const highest = [...house.levels].sort(
    (a, b) => b.elevation - a.elevation,
  )[0];
  const elevation = highest
    ? roundMm(highest.elevation + highest.height + 0.2)
    : 0;
  const names = new Set(house.levels.map(({ name }) => name));
  let number = house.levels.length + 1;
  while (names.has(`Tầng ${number}`)) number++;
  const level: Level = {
    id: nextId(house.levels, 'tang'),
    name: `Tầng ${number}`,
    elevation,
    height: 3,
    floorThickness: 0.2,
  };
  return {
    house: { ...house, levels: [...house.levels, level] },
    level,
  };
}

export function updateLevel(
  house: HouseFile,
  levelId: string,
  patch: Pick<Level, 'name' | 'elevation' | 'height' | 'floorThickness'>,
  shiftUpperLevels: boolean,
): HouseFile {
  const previous = house.levels.find(({ id }) => id === levelId);
  if (!previous) return house;
  const oldTop = previous.elevation + previous.height;
  // The slab extends down from its level. Preserve its underside when
  // changing the thickness above another storey, unless elevation was explicit.
  if (
    shiftUpperLevels &&
    patch.elevation === previous.elevation &&
    patch.floorThickness !== previous.floorThickness &&
    house.levels.some(
      (l) => l.elevation < previous.elevation - GEOMETRY_TOLERANCE,
    )
  ) {
    patch = {
      ...patch,
      elevation: roundMm(
        previous.elevation + patch.floorThickness - previous.floorThickness,
      ),
    };
  }
  const newTop = patch.elevation + patch.height;
  const delta = roundMm(newTop - oldTop);
  return {
    ...house,
    levels: house.levels.map((level) => {
      if (level.id === levelId) return { ...level, ...patch };
      if (
        shiftUpperLevels &&
        delta !== 0 &&
        level.elevation > previous.elevation + GEOMETRY_TOLERANCE
      ) {
        return { ...level, elevation: roundMm(level.elevation + delta) };
      }
      return level;
    }),
  };
}

export function removeLevel(house: HouseFile, levelId: string): HouseFile {
  if (house.levels.length <= 1) return house;
  const remainingLevels = house.levels.filter(({ id }) => id !== levelId);
  if (remainingLevels.length === house.levels.length) return house;
  const walls = house.walls.filter((wall) => wall.levelId !== levelId);
  const wallIds = new Set(walls.map(({ id }) => id));
  return {
    ...house,
    levels: remainingLevels,
    ...(house.site && {
      site: house.site.filter((s) => s.levelId !== levelId),
    }),
    walls,
    openings: house.openings.filter(({ wallId }) => wallIds.has(wallId)),
    rooms: house.rooms.filter((room) => room.levelId !== levelId),
    stairs: house.stairs.filter(
      (stair) => stair.levelId !== levelId && stair.toLevelId !== levelId,
    ),
    furniture: house.furniture.filter((item) => item.levelId !== levelId),
  };
}

export function applyColorToLevelWalls(
  house: HouseFile,
  levelId: string,
  color?: string,
  glassRails = false,
): HouseFile {
  return {
    ...house,
    walls: house.walls.map((wall) => {
      if (
        wall.levelId !== levelId ||
        (wall.material === 'glass-railing') !== glassRails
      )
        return wall;
      const next = { ...wall };
      if (color) next.color = color;
      else delete next.color;
      return next;
    }),
  };
}

export function applyColorToLevelRooms(
  house: HouseFile,
  levelId: string,
  floorColor?: string,
): HouseFile {
  return {
    ...house,
    rooms: house.rooms.map((room) => {
      if (room.levelId !== levelId) return room;
      const next = { ...room };
      if (floorColor) next.floorColor = floorColor;
      else delete next.floorColor;
      return next;
    }),
  };
}

export function addRoomBox(
  house: HouseFile,
  levelId: string,
  first: Point2D,
  second: Point2D,
  defaults: {
    wallThickness: number;
    wallMaterial: string;
    wallColor?: string;
    floorMaterial?: string;
    floorColor?: string;
  },
): { house: HouseFile; roomId?: string } | undefined {
  const left = Math.min(first[0], second[0]);
  const right = Math.max(first[0], second[0]);
  const top = Math.min(first[1], second[1]);
  const bottom = Math.max(first[1], second[1]);
  if (
    right - left <= GEOMETRY_TOLERANCE ||
    bottom - top <= GEOMETRY_TOLERANCE
  ) {
    return undefined;
  }

  const levelWalls = house.walls.filter((wall) => wall.levelId === levelId);
  const edges: [Point2D, Point2D][] = [
    [
      [left, top],
      [right, top],
    ],
    [
      [right, top],
      [right, bottom],
    ],
    [
      [right, bottom],
      [left, bottom],
    ],
    [
      [left, bottom],
      [left, top],
    ],
  ];

  const walls = [...house.walls];
  let added = 0;
  for (const [start, end] of edges) {
    const exists = levelWalls.some(
      (wall) =>
        (pointsCoincide(wall.start, start) && pointsCoincide(wall.end, end)) ||
        (pointsCoincide(wall.end, start) && pointsCoincide(wall.start, end)),
    );
    if (exists) continue;
    walls.push({
      id: nextId(walls, 'tuong'),
      levelId,
      start,
      end,
      thickness: defaults.wallThickness,
      material: defaults.wallMaterial,
      ...(defaults.wallColor ? { color: defaults.wallColor } : {}),
    });
    added++;
  }
  if (added === 0) return undefined;

  const nextHouse = changeWalls(house, walls, levelId, defaults);
  if (
    nextHouse.walls.length === house.walls.length ||
    !nextHouse.rooms.some(
      (r) => r.levelId === levelId && !house.rooms.includes(r),
    )
  )
    return undefined;
  const center: Point2D = [(left + right) / 2, (top + bottom) / 2];
  const room = smallestRoomAt(
    nextHouse.rooms.filter((entry) => entry.levelId === levelId),
    center,
  );
  return { house: nextHouse, ...(room ? { roomId: room.id } : {}) };
}

export function moveWallEndpoint(
  house: HouseFile,
  wallId: string,
  which: 'start' | 'end',
  nextPoint: Point2D,
  moveConnected = true,
): HouseFile {
  const target = house.walls.find(({ id }) => id === wallId);
  if (!target) return house;
  const origin = target[which];
  if (pointsCoincide(origin, nextPoint)) return house;

  return relocateWall(
    house,
    target,
    which === 'start' ? nextPoint : target.start,
    which === 'end' ? nextPoint : target.end,
    moveConnected,
  );
}

function openingsOverlapVertically(a: Opening, b: Opening): boolean {
  return (
    Math.min(a.sillHeight + a.height, b.sillHeight + b.height) -
      Math.max(a.sillHeight, b.sillHeight) >
    GEOMETRY_TOLERANCE
  );
}

function roundOffsetInward(value: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, value));
  const minMm = Math.ceil((min - GEOMETRY_TOLERANCE) * 1000) / 1000;
  const maxMm = Math.floor((max + GEOMETRY_TOLERANCE) * 1000) / 1000;
  if (minMm <= maxMm) {
    return Math.max(minMm, Math.min(maxMm, roundMm(clamped)));
  }
  return clamped;
}

// Where a partition through `p` and `other` meets its relocated carrier.
function junctionOn(carrier: Wall, p: Point2D, other: Point2D): Point2D {
  const { start, end } = carrier;
  const length = wallLength(carrier);
  const ux = (end[0] - start[0]) / length,
    uy = (end[1] - start[1]) / length;
  const x = p[0] - start[0],
    y = p[1] - start[1];
  // The carrier was only stretched or trimmed along its own axis.
  if (Math.abs(ux * y - uy * x) <= GEOMETRY_TOLERANCE) return p;
  const dx = p[0] - other[0],
    dy = p[1] - other[1];
  const det = dx * uy - dy * ux;
  if (Math.abs(det) > 1e-6 * Math.hypot(dx, dy)) {
    const along = (dx * y - dy * x) / det;
    if (along >= -GEOMETRY_TOLERANCE && along <= length + GEOMETRY_TOLERANCE)
      return [
        furnitureCoord(start[0] + ux * along),
        furnitureCoord(start[1] + uy * along),
      ];
  }
  const nearest = pointOnWall(carrier, projectOntoWall(p, carrier).offset);
  return [furnitureCoord(nearest[0]), furnitureCoord(nearest[1])];
}

// Openings are stored from the start of their wall. Keep them in the same
// place on the plan when that start moves, and carry them with a shifted wall.
function openingOffset(from: Wall, to: Wall, offset: number): number {
  if (pointsCoincide(from.start, to.start)) return offset;
  const length = wallLength(to);
  if (pointsCoincide(from.end, to.end))
    return furnitureCoord(length - (wallLength(from) - offset));
  const dx = to.start[0] - from.start[0],
    dy = to.start[1] - from.start[1];
  if (
    Math.abs(to.end[0] - from.end[0] - dx) <= GEOMETRY_TOLERANCE &&
    Math.abs(to.end[1] - from.end[1] - dy) <= GEOMETRY_TOLERANCE
  )
    return offset;
  const [x, y] = pointOnWall(from, offset);
  return furnitureCoord(
    ((x - to.start[0]) * (to.end[0] - to.start[0]) +
      (y - to.start[1]) * (to.end[1] - to.start[1])) /
      length,
  );
}

export function relocateWall(
  house: HouseFile,
  target: Wall,
  start: Point2D,
  end: Point2D,
  connect = true,
) {
  const changed = new Map<string, Wall>();
  const joint = (point: Point2D) => {
    if (!connect) return point;
    if (pointsCoincide(point, target.start)) return start;
    if (pointsCoincide(point, target.end)) return end;
    return point;
  };
  for (const wall of house.walls) {
    if (wall.levelId !== target.levelId) continue;
    const next =
      wall.id === target.id
        ? { ...wall, start, end }
        : { ...wall, start: joint(wall.start), end: joint(wall.end) };
    if (wallLength(next) <= GEOMETRY_TOLERANCE) return house;
    if (next.start !== wall.start || next.end !== wall.end)
      changed.set(wall.id, next);
  }
  // Partitions keep their own line. Stretching a wall leaves its T-junctions
  // in place, and shifting it only extends or trims the partitions it carries.
  function attachment(p: Point2D, other: Point2D) {
    if (!connect) return p;
    for (const old of house.walls) {
      const moved = changed.get(old.id);
      if (!moved) continue;
      const { offset, distance } = projectOntoWall(p, old);
      if (
        distance <= GEOMETRY_TOLERANCE &&
        offset > GEOMETRY_TOLERANCE &&
        offset < wallLength(old) - GEOMETRY_TOLERANCE
      )
        return junctionOn(moved, p, other);
    }
    return p;
  }
  const updated = house.walls.map((w) =>
    w.levelId !== target.levelId
      ? w
      : (changed.get(w.id) ?? {
          ...w,
          start: attachment(w.start, w.end),
          end: attachment(w.end, w.start),
        }),
  );
  if (
    updated.some(
      (w) =>
        w.levelId === target.levelId && wallLength(w) <= GEOMETRY_TOLERANCE,
    )
  ) {
    return house;
  }
  const before = new Map(house.walls.map((w) => [w.id, w]));
  const after = new Map(updated.map((w) => [w.id, w]));
  const openings = house.openings.map((opening) => {
    const from = before.get(opening.wallId);
    const to = after.get(opening.wallId);
    if (!from || !to || from.levelId !== target.levelId) return opening;
    const offset = openingOffset(from, to, opening.offset);
    return Math.abs(offset - opening.offset) <= GEOMETRY_TOLERANCE
      ? opening
      : { ...opening, offset };
  });
  return changeWalls({ ...house, openings }, updated, target.levelId);
}

export function moveWall(house: HouseFile, id: string, [dx, dy]: Point2D) {
  const wall = house.walls.find((w) => w.id === id);
  if (!wall) return house;
  const shift = ([x, y]: Point2D): Point2D => [x + dx, y + dy];
  return relocateWall(house, wall, shift(wall.start), shift(wall.end));
}

export function moveOpeningOnWall(
  house: HouseFile,
  openingId: string,
  rawOffset: number,
): HouseFile {
  const opening = house.openings.find(({ id }) => id === openingId);
  if (!opening) return house;
  const wall = house.walls.find(({ id }) => id === opening.wallId);
  if (!wall) return house;
  const length = wallLength(wall);
  const half = opening.width / 2;
  let minOffset = half;
  let maxOffset = length - half;
  for (const sibling of house.openings) {
    if (
      sibling.wallId !== wall.id ||
      sibling.id === opening.id ||
      !openingsOverlapVertically(opening, sibling)
    )
      continue;
    if (sibling.offset <= opening.offset) {
      minOffset = Math.max(
        minOffset,
        sibling.offset + sibling.width / 2 + half,
      );
    } else {
      maxOffset = Math.min(
        maxOffset,
        sibling.offset - sibling.width / 2 - half,
      );
    }
  }
  if (minOffset > maxOffset + GEOMETRY_TOLERANCE) return house;
  const nextOffset = roundOffsetInward(rawOffset, minOffset, maxOffset);
  return {
    ...house,
    openings: house.openings.map((item) =>
      item.id === opening.id ? { ...item, offset: nextOffset } : item,
    ),
  };
}

export function splitWall(
  house: HouseFile,
  wallId: string,
  ratio = 0.5,
): { house: HouseFile; wallIds: [string, string] } | undefined {
  const wall = house.walls.find(({ id }) => id === wallId);
  if (!wall) return undefined;
  const length = wallLength(wall);
  if (!Number.isFinite(length) || length <= GEOMETRY_TOLERANCE * 2) {
    return undefined;
  }

  const wallOpenings = house.openings
    .filter((opening) => opening.wallId === wall.id)
    .sort((a, b) => a.offset - b.offset);

  // Build free intervals along [0, length] outside every opening
  const intervals: [number, number][] = [];
  let cursor = 0;
  for (const opening of wallOpenings) {
    const left = Math.max(0, opening.offset - opening.width / 2);
    const right = Math.min(length, opening.offset + opening.width / 2);
    if (left > cursor + GEOMETRY_TOLERANCE) {
      intervals.push([cursor, left]);
    }
    cursor = Math.max(cursor, right);
  }
  if (length > cursor + GEOMETRY_TOLERANCE) {
    intervals.push([cursor, length]);
  }

  const target = length * ratio;
  let splitOffset: number | undefined;
  let bestDistance = Infinity;
  for (const [start, end] of intervals) {
    const minPos = Math.max(start, GEOMETRY_TOLERANCE);
    const maxPos = Math.min(end, length - GEOMETRY_TOLERANCE);
    if (maxPos < minPos) continue;
    const candidate = Math.max(minPos, Math.min(maxPos, target));
    const dist = Math.abs(candidate - target);
    if (dist < bestDistance) {
      bestDistance = dist;
      splitOffset = candidate;
    }
  }
  if (splitOffset === undefined) return undefined;

  const splitPoint = pointOnWall(wall, splitOffset);
  const secondId = nextId(house.walls, 'tuong');
  const firstWall: Wall = { ...wall, end: splitPoint };
  const secondWall: Wall = { ...wall, id: secondId, start: splitPoint };
  if (
    wallLength(firstWall) <= GEOMETRY_TOLERANCE ||
    wallLength(secondWall) <= GEOMETRY_TOLERANCE
  ) {
    return undefined;
  }

  const nextWalls = house.walls.flatMap((entry) =>
    entry.id === wall.id ? [firstWall, secondWall] : [entry],
  );
  const nextOpenings = house.openings.map((opening) => {
    if (opening.wallId !== wall.id) return opening;
    if (opening.offset <= splitOffset + GEOMETRY_TOLERANCE) return opening;
    return {
      ...opening,
      wallId: secondId,
      offset: opening.offset - splitOffset,
    };
  });

  return {
    house: { ...house, walls: nextWalls, openings: nextOpenings },
    wallIds: [wall.id, secondId],
  };
}

export function duplicateSelection(
  house: HouseFile,
  selection: Selection,
): { house: HouseFile; selection: Selection } | undefined {
  if (selection.kind === 'furniture') {
    const ids = new Set(selectedIds(selection));
    const source = house.furniture.filter((item) => ids.has(item.id));
    if (!source.length) return undefined;
    return pasteFurniture(house, source[0]!.levelId, source, 0.5);
  }

  if (selection.kind === 'stairs') {
    const stair = house.stairs.find(({ id }) => id === selection.id);
    if (!stair) return undefined;
    const copy: Stair = {
      ...stair,
      id: nextId(house.stairs, 'cau-thang'),
      position: [
        roundMm(stair.position[0] + 0.5),
        roundMm(stair.position[1] + 0.5),
      ],
    };
    return {
      house: { ...house, stairs: [...house.stairs, copy] },
      selection: { kind: 'stairs', id: copy.id },
    };
  }

  if (selection.kind === 'openings') {
    const opening = house.openings.find(({ id }) => id === selection.id);
    if (!opening) return undefined;
    const wall = house.walls.find(({ id }) => id === opening.wallId);
    if (!wall) return undefined;
    const length = wallLength(wall);
    const half = opening.width / 2;
    const siblings = house.openings
      .filter(
        (entry) =>
          entry.wallId === wall.id && openingsOverlapVertically(opening, entry),
      )
      .sort((a, b) => a.offset - b.offset);

    const candidates: number[] = [];
    let cursor = 0;
    for (const entry of siblings) {
      const left = entry.offset - entry.width / 2;
      const right = entry.offset + entry.width / 2;
      if (left - cursor >= opening.width - GEOMETRY_TOLERANCE) {
        const min = cursor + half;
        const max = left - half;
        candidates.push(roundOffsetInward(min, min, max));
        candidates.push(roundOffsetInward(max, min, max));
      }
      cursor = Math.max(cursor, right);
    }
    if (length - cursor >= opening.width - GEOMETRY_TOLERANCE) {
      const min = cursor + half;
      const max = length - half;
      candidates.push(roundOffsetInward(min, min, max));
      candidates.push(roundOffsetInward(max, min, max));
    }
    if (!candidates.length) return undefined;
    candidates.sort(
      (a, b) => Math.abs(a - opening.offset) - Math.abs(b - opening.offset),
    );
    const wallOpenings = house.openings.filter((o) => o.wallId === wall.id);
    for (const nextOffset of candidates) {
      const copy: Opening = {
        ...opening,
        id: nextId(house.openings, 'cua'),
        offset: nextOffset,
      };
      const nextWallOpenings = [...wallOpenings, copy];
      const slidersValid = nextWallOpenings
        .filter((o) => o.doorStyle === 'sliding')
        .every((o) => slidingTravel(length, o, nextWallOpenings));
      if (!slidersValid) continue;
      return {
        house: { ...house, openings: [...house.openings, copy] },
        selection: { kind: 'openings', id: copy.id },
      };
    }
    return undefined;
  }

  return undefined;
}

export function duplicateLevel(
  house: HouseFile,
  sourceLevelId: string,
): { house: HouseFile; level: Level } | undefined {
  const source = house.levels.find(({ id }) => id === sourceLevelId);
  if (!source) return undefined;
  const { house: withLevel, level } = addLevel(house);
  const newLevel: Level = {
    ...level,
    elevation: roundMm(
      level.elevation + source.floorThickness - level.floorThickness,
    ),
    height: source.height,
    floorThickness: source.floorThickness,
  };

  const walls = [...withLevel.walls];
  const wallMap = new Map<string, string>();
  for (const wall of house.walls) {
    if (wall.levelId !== sourceLevelId) continue;
    const newWallId = nextId(walls, 'tuong');
    wallMap.set(wall.id, newWallId);
    walls.push({
      ...wall,
      id: newWallId,
      levelId: newLevel.id,
      start: [...wall.start],
      end: [...wall.end],
    });
  }

  const openings = [...withLevel.openings];
  for (const opening of house.openings) {
    const mappedWallId = wallMap.get(opening.wallId);
    if (!mappedWallId) continue;
    openings.push({
      ...opening,
      id: nextId(openings, 'cua'),
      wallId: mappedWallId,
    });
  }

  const rooms = [...withLevel.rooms];
  for (const room of house.rooms) {
    if (room.levelId !== sourceLevelId) continue;
    rooms.push({
      ...room,
      id: nextId(rooms, 'phong'),
      levelId: newLevel.id,
      polygon: room.polygon.map((point) => [...point] as Point2D),
      ...(room.holes && {
        holes: room.holes.map((hole) =>
          hole.map((point) => [...point] as Point2D),
        ),
      }),
    });
  }

  const furniture = [...withLevel.furniture];
  for (const item of house.furniture) {
    if (item.levelId !== sourceLevelId) continue;
    const prefix =
      item.kind.trim().toLowerCase() === 'person' ? 'nguoi' : 'noi-that';
    furniture.push({
      ...item,
      id: nextId(furniture, prefix),
      levelId: newLevel.id,
      position: [...item.position],
      size: [...item.size],
    });
  }

  return {
    house: {
      ...withLevel,
      levels: withLevel.levels.map((entry) =>
        entry.id === newLevel.id ? newLevel : entry,
      ),
      walls,
      openings,
      rooms,
      furniture,
    },
    level: newLevel,
  };
}
