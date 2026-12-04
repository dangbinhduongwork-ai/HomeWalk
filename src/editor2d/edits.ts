import { GEOMETRY_TOLERANCE, wallLength } from '../schema/geometry';
import type {
  HouseFile,
  Opening,
  Point2D,
  Room,
  Wall,
} from '../schema/house-file';
import { detectRooms, sameRoom } from './geometry';

export type Selection = { kind: 'walls' | 'openings' | 'rooms'; id: string };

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
    floorMaterial: 'gach',
  };
}

export function changeWalls(
  house: HouseFile,
  walls: Wall[],
  levelId: string,
): HouseFile {
  const before = detectRooms(
    house.walls.filter((wall) => wall.levelId === levelId),
  );
  const after = detectRooms(walls.filter((wall) => wall.levelId === levelId));
  const rooms = house.rooms.filter(
    (room) =>
      room.levelId !== levelId ||
      !before.some((polygon) => sameRoom(room.polygon, polygon)) ||
      after.some((polygon) => sameRoom(room.polygon, polygon)),
  );
  for (const polygon of after) {
    if (
      !before.some((previous) => sameRoom(previous, polygon)) &&
      !rooms.some(
        (room) => room.levelId === levelId && sameRoom(room.polygon, polygon),
      )
    ) {
      rooms.push(newRoom(rooms, levelId, polygon));
    }
  }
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
  return { ...house, rooms: house.rooms.filter((room) => room.id !== id) };
}

export function newOpening(
  house: HouseFile,
  wall: Wall,
  type: Opening['type'],
  offset: number,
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
  return {
    id: nextId(house.openings, 'cua'),
    wallId: wall.id,
    type,
    offset: Math.max(start + width / 2, Math.min(end - width / 2, offset)),
    width,
    height: Math.min(door ? 2.1 : 1.1, wallHeight - sillHeight),
    sillHeight,
  };
}
