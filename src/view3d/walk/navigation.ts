import {
  containsPoint,
  detectRooms,
  roomLabelLayout,
  smallestRoomAt,
} from '../../editor2d/geometry';
import {
  GEOMETRY_TOLERANCE,
  pointOnWall,
  wallLength,
} from '../../schema/geometry';
import type {
  HouseFile,
  Level,
  Point2D,
  Room,
  Stair,
} from '../../schema/house-file';
import { footprintBounds, stairSteps } from '../geometry';
import {
  isBlocked,
  PLAYER_RADIUS,
  slideAgainstWalls,
  wallBarriers,
} from './collision';

export type WalkPosition = {
  point: Point2D;
  levelId: string;
  feet: number;
  stairId?: string;
};

type WalkStair = {
  stair: Stair;
  start: Level;
  end: Level;
  cos: number;
  sin: number;
  steps: ReturnType<typeof stairSteps>;
};

export function createWalkWorld(house: HouseFile) {
  const levels = new Map(house.levels.map((level) => [level.id, level]));
  const rooms = new Map<string, Room[]>();
  for (const room of house.rooms) {
    const list = rooms.get(room.levelId) ?? [];
    list.push(room);
    rooms.set(room.levelId, list);
  }
  const stairs = house.stairs.flatMap((stair): WalkStair[] => {
    const start = levels.get(stair.levelId);
    const end = levels.get(stair.toLevelId);
    if (!start || !end || stair.width <= GEOMETRY_TOLERANCE) return [];
    const steps = stairSteps(end.elevation - start.elevation, stair.length);
    if (!steps.length) return [];
    const angle = ((stair.rotationDeg % 360) * Math.PI) / 180;
    return [
      { stair, start, end, cos: Math.cos(angle), sin: Math.sin(angle), steps },
    ];
  });
  return { house, levels, rooms, stairs, barriers: wallBarriers(house) };
}

export type WalkWorld = ReturnType<typeof createWalkWorld>;

export function currentRoom(
  world: WalkWorld,
  position: WalkPosition,
): Room | undefined {
  return smallestRoomAt(
    world.rooms.get(position.levelId) ?? [],
    position.point,
  );
}

function fromFloor(level: Level, point: Point2D): WalkPosition {
  return { point, levelId: level.id, feet: level.elevation };
}

function stairCoordinates(
  { stair, cos, sin }: WalkStair,
  point: Point2D,
): Point2D {
  const x = point[0] - stair.position[0];
  const z = point[1] - stair.position[1];
  return [x * cos + z * sin, -x * sin + z * cos];
}

function onStair(
  { stair, start, end, steps }: WalkStair,
  position: WalkPosition,
  point: Point2D,
  along: number,
): WalkPosition {
  const fraction = along / stair.length + 0.5;
  const index = Math.max(
    0,
    Math.min(steps.length - 1, Math.floor(fraction * steps.length)),
  );
  const feet =
    Math.min(start.elevation, end.elevation) + (steps[index]?.height ?? 0);
  return { point, levelId: position.levelId, feet, stairId: stair.id };
}

function floorAt(
  world: WalkWorld,
  position: WalkPosition,
  point: Point2D,
): WalkPosition | undefined {
  const active = world.stairs.find(
    ({ stair }) => stair.id === position.stairId,
  );
  if (active) {
    const [across, along] = stairCoordinates(active, point);
    if (Math.abs(across) > active.stair.width / 2 + GEOMETRY_TOLERANCE) return;
    if (along < -active.stair.length / 2) return fromFloor(active.start, point);
    if (along > active.stair.length / 2) return fromFloor(active.end, point);
    return onStair(active, position, point, along);
  }

  for (const entry of world.stairs) {
    const { start, end, stair } = entry;
    if (position.levelId !== start.id && position.levelId !== end.id) continue;
    const [across, along] = stairCoordinates(entry, point);
    const endDistance = stair.length / 2;
    if (Math.abs(across) > stair.width / 2 || Math.abs(along) > endDistance)
      continue;
    const [previousAcross, previousAlong] = stairCoordinates(
      entry,
      position.point,
    );
    if (Math.abs(previousAcross) > stair.width / 2 + GEOMETRY_TOLERANCE) return;
    const fromStart =
      position.levelId === start.id &&
      previousAlong <= -endDistance + GEOMETRY_TOLERANCE;
    const fromEnd =
      position.levelId === end.id &&
      previousAlong >= endDistance - GEOMETRY_TOLERANCE;
    if (fromStart || fromEnd) return onStair(entry, position, point, along);
    // The upper floor has a stairwell opening. Both floors enter at landings.
    return;
  }
  return { ...position, point };
}

export function movePlayer(
  world: WalkWorld,
  from: WalkPosition,
  delta: Point2D,
): WalkPosition {
  const distance = Math.hypot(...delta);
  if (distance <= GEOMETRY_TOLERANCE) return from;
  const count = Math.ceil(distance / (PLAYER_RADIUS / 2));
  const dx = delta[0] / count;
  const dz = delta[1] / count;
  let position = from;
  for (let step = 0; step < count; step++) {
    const target: Point2D = [position.point[0] + dx, position.point[1] + dz];
    const proposed = floorAt(world, position, target);
    if (!proposed) continue;
    const point = slideAgainstWalls(
      position.point,
      target,
      proposed.feet,
      world.barriers,
    );
    if (point === position.point) continue;
    const next = point === target ? proposed : floorAt(world, position, point);
    if (next && !isBlocked(next.point, next.feet, world.barriers))
      position = next;
  }
  return position;
}

export function isSafePosition(
  world: WalkWorld,
  position: WalkPosition,
): boolean {
  const { point, levelId, feet } = position;
  if (isBlocked(point, feet, world.barriers)) return false;
  return !world.stairs.some((entry) => {
    if (levelId !== entry.start.id && levelId !== entry.end.id) return false;
    const [across, along] = stairCoordinates(entry, point);
    return (
      Math.abs(across) <= entry.stair.width / 2 &&
      Math.abs(along) <= entry.stair.length / 2
    );
  });
}

function positionInPolygon(
  world: WalkWorld,
  level: Level,
  polygon: Point2D[],
): WalkPosition | undefined {
  const accepts = (point: Point2D) =>
    containsPoint(polygon, point) &&
    isSafePosition(world, fromFloor(level, point));
  const { point } = roomLabelLayout(polygon);
  if (accepts(point)) return fromFloor(level, point);

  const { left, right, front, back } = footprintBounds(polygon);
  const divisions = 16;
  let nearest: WalkPosition | undefined;
  let distance = Infinity;
  for (let row = 0; row < divisions; row++) {
    for (let column = 0; column < divisions; column++) {
      const candidate: Point2D = [
        left + ((right - left) * (column + 0.5)) / divisions,
        front + ((back - front) * (row + 0.5)) / divisions,
      ];
      const gap = Math.hypot(candidate[0] - point[0], candidate[1] - point[1]);
      if (gap < distance && accepts(candidate)) {
        nearest = fromFloor(level, candidate);
        distance = gap;
      }
    }
  }
  return nearest;
}

export function roomDestination(
  world: WalkWorld,
  room: Room,
): WalkPosition | undefined {
  const level = world.levels.get(room.levelId);
  return level && positionInPolygon(world, level, room.polygon);
}

export function entranceSpawn(
  world: WalkWorld,
): { position: WalkPosition; yaw: number } | undefined {
  const levels = [...world.levels.values()].sort(
    (a, b) => a.elevation - b.elevation,
  );
  for (const level of levels) {
    const walls = world.house.walls.filter(
      ({ levelId }) => levelId === level.id,
    );
    const byId = new Map(walls.map((wall) => [wall.id, wall]));
    const polygons =
      world.rooms.get(level.id)?.map(({ polygon }) => polygon) ??
      detectRooms(walls);
    for (const door of world.house.openings) {
      const wall = byId.get(door.wallId);
      if (!wall || door.type !== 'door') continue;
      const length = wallLength(wall);
      if (length <= GEOMETRY_TOLERANCE) continue;
      const middle = pointOnWall(wall, door.offset);
      const normal: Point2D = [
        (wall.start[1] - wall.end[1]) / length,
        (wall.end[0] - wall.start[0]) / length,
      ];
      const clearance = wall.thickness / 2 + PLAYER_RADIUS + 0.15;
      const side = (sign: number): Point2D => [
        middle[0] + sign * normal[0] * clearance,
        middle[1] + sign * normal[1] * clearance,
      ];
      const inside = (point: Point2D) =>
        polygons.some((polygon) => containsPoint(polygon, point));
      const positive = inside(side(1));
      if (positive === inside(side(-1))) continue;
      const sign = positive ? 1 : -1;
      const position = fromFloor(level, side(sign));
      if (isSafePosition(world, position))
        return {
          position,
          yaw: Math.atan2(-normal[0] * sign, -normal[1] * sign),
        };
    }
    for (const polygon of polygons) {
      const position = positionInPolygon(world, level, polygon);
      if (position) return { position, yaw: Math.PI };
    }
    if (walls.length) {
      const { left, right, front } = footprintBounds(
        walls.flatMap(({ start, end }) => [start, end]),
      );
      const clearance =
        Math.max(...walls.map(({ thickness }) => thickness)) / 2 +
        PLAYER_RADIUS +
        0.15;
      return {
        position: fromFloor(level, [left / 2 + right / 2, front - clearance]),
        yaw: Math.PI,
      };
    }
    const entry = world.stairs.find(
      ({ start, end }) => level.id === start.id || level.id === end.id,
    );
    if (entry) {
      const direction = level.id === entry.start.id ? 1 : -1;
      const clearance = direction * (entry.stair.length / 2 + PLAYER_RADIUS);
      const point: Point2D = [
        entry.stair.position[0] + entry.sin * clearance,
        entry.stair.position[1] - entry.cos * clearance,
      ];
      return {
        position: fromFloor(level, point),
        yaw: Math.atan2(entry.sin * direction, -entry.cos * direction),
      };
    }
  }
}
