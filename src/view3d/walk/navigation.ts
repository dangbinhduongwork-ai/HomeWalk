import {
  containsPoint,
  detectRooms,
  roomLabelLayout,
  smallestRoomAt,
} from '../../schema/plan-geometry';
import {
  GEOMETRY_TOLERANCE,
  pointOnWall,
  stairStart,
  wallLength,
} from '../../schema/geometry';
import type {
  HouseFile,
  Level,
  Point2D,
  Room,
  Stair,
} from '../../schema/house-file';
import { gardenSite, gardenTrees } from '../garden-layout';
import { stairTravel } from '../../schema/stair-layout';
import { siteAt } from '../../schema/site';
import { streetEntry } from '../../schema/street-entry';
import { footprintBounds, wallFootprint } from '../../schema/model-geometry';
import {
  isBlocked,
  barrierIndex,
  BODY_HEIGHT,
  PLAYER_RADIUS,
  slideAgainstWalls,
  furnitureBarriers,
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
  travel: ReturnType<typeof stairTravel>;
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
    const from = levels.get(stair.levelId);
    const end = levels.get(stair.toLevelId);
    if (!from || !end) return [];
    const start = stairStart(stair, from);
    const travel = stairTravel(stair, end.elevation - start.elevation);
    return travel.heights.length ? [{ stair, start, end, travel }] : [];
  });
  const supports = new Map<string, Point2D[][]>();
  const strips = new Map<string, NonNullable<HouseFile['site']>>();
  for (const level of house.levels) {
    const id = level.id;
    strips.set(id, house.site?.filter((s) => s.levelId === id) ?? []);
    if (level.elevation <= GEOMETRY_TOLERANCE) continue;
    const walls = house.walls.filter((w) => w.levelId === id);
    const floors = rooms.get(id)?.map((r) => r.polygon) ?? detectRooms(walls);
    // Preserve the free navigation of unfinished models without a floor.
    if (!floors.length) continue;
    supports.set(id, [
      ...floors,
      ...walls.map((w) =>
        wallFootprint(
          w,
          Math.atan2(w.end[1] - w.start[1], w.end[0] - w.start[0]),
        ),
      ),
    ]);
  }
  const barriers = [...wallBarriers(house), ...furnitureBarriers(house)];
  const garden = gardenSite(house);
  if (garden) {
    for (const strip of garden.extensions)
      strips.get(strip.levelId)?.push(strip);
    const grade = house.levels.some((l) => l.elevation === 0)
      ? 0
      : Math.min(...house.levels.map((l) => l.elevation));
    for (const tree of gardenTrees(garden.layout)) {
      const trunk: Point2D = [garden.x + tree.x, garden.z + tree.z];
      barriers.push({
        start: trunk,
        end: trunk,
        halfThickness: tree.size * 0.031,
        bottom: grade,
        top: grade + tree.height,
      });
    }
  }
  const lookup = barrierIndex(barriers);
  return {
    house,
    levels,
    rooms,
    strips,
    supports,
    nearby(this: { barriers: typeof barriers }, point: Point2D) {
      return this.barriers === barriers ? lookup(point) : this.barriers;
    },
    stairs,
    entry: streetEntry(house),
    barriers,
  };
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

// Keep a walker in the same place within a translated room, including undo.
// A resized or reshaped room still uses the usual collision/spawn checks.
export function followRoomMove(
  world: WalkWorld,
  next: HouseFile,
  position: WalkPosition,
): WalkPosition {
  const room = currentRoom(world, position);
  if (!room || position.stairId) return position;
  const moved = next.rooms.find(
    (r) => r.id === room.id && r.levelId === room.levelId,
  );
  if (!moved || moved.polygon.length !== room.polygon.length) return position;
  const dx = moved.polygon[0]![0] - room.polygon[0]![0];
  const dy = moved.polygon[0]![1] - room.polygon[0]![1];
  if (!dx && !dy) return position;
  if (
    !room.polygon.every(
      ([x, y], i) =>
        Math.hypot(
          moved.polygon[i]![0] - x - dx,
          moved.polygon[i]![1] - y - dy,
        ) < 1e-8,
    )
  )
    return position;
  return {
    ...position,
    point: [position.point[0] + dx, position.point[1] + dy],
  };
}

function fromFloor(level: Level, point: Point2D): WalkPosition {
  return { point, levelId: level.id, feet: level.elevation };
}

function canWalkUnder(
  flight: WalkStair,
  position: WalkPosition,
  point: Point2D,
  height: number,
) {
  const { start, end, travel } = flight;
  const lower = start.elevation < end.elevation ? start : end;
  return (
    position.levelId === lower.id &&
    travel.clearsBelow(
      travel.local(point),
      position.feet + height - lower.elevation,
      PLAYER_RADIUS,
    )
  );
}

function floorAt(
  world: WalkWorld,
  position: WalkPosition,
  point: Point2D,
  height: number,
): WalkPosition | undefined {
  let blockedByStair = false;
  for (const flight of world.stairs) {
    const { stair, start, end, travel } = flight;
    const active = position.stairId === stair.id;
    if (position.stairId && !active) continue;
    if (
      !active &&
      stair.treadThickness &&
      travel.inside(travel.local(point)) &&
      canWalkUnder(
        flight,
        outdoorFloor(world, position.levelId, point),
        point,
        height,
      )
    )
      continue;
    const bottom = Math.min(start.elevation, end.elevation);
    if (
      !active &&
      stair.startHeight &&
      position.levelId === start.id &&
      position.feet < bottom - GEOMETRY_TOLERANCE &&
      travel.inside(travel.local(point))
    ) {
      blockedByStair = true;
      continue;
    }
    if (
      !active &&
      (position.feet < bottom - GEOMETRY_TOLERANCE ||
        position.feet >
          Math.max(start.elevation, end.elevation) + GEOMETRY_TOLERANCE)
    )
      continue;
    const next = travel.local(point);
    const last = travel.heights.length - 1;
    if (!travel.inside(next)) {
      if (!active) continue;
      const previousIndex = travel.indexAt(travel.local(position.point));
      if (previousIndex === 0 && travel.atGate(next, true)) {
        if (!stair.startHeight) return fromFloor(start, point);
        const exit = outdoorFloor(world, start.id, point);
        return Math.abs(exit.feet - start.elevation) <= 0.25 ? exit : undefined;
      }
      if (previousIndex === last && travel.atGate(next, false)) {
        const exit = outdoorFloor(world, end.id, point);
        return Math.abs(exit.feet - end.elevation) <= 0.25 ? exit : undefined;
      }
      return;
    }
    const index = travel.indexAt(next);
    if (index < 0) {
      if (active) return;
      blockedByStair = true;
      continue;
    }
    const previous = travel.local(position.point);
    if (active) {
      if (Math.abs(index - travel.indexAt(previous)) > 1) return;
    } else {
      const enterStart =
        position.levelId === start.id &&
        Math.abs(position.feet - start.elevation) <= 0.25 &&
        index === 0 &&
        travel.atGate(previous, true);
      const enterEnd =
        position.levelId === end.id &&
        Math.abs(position.feet - end.elevation) <= 0.25 &&
        index === last &&
        travel.atGate(previous, false);
      if (!enterStart && !enterEnd) {
        blockedByStair = true;
        continue;
      }
    }
    return {
      point,
      levelId: position.levelId,
      feet: bottom + travel.heights[index]!,
      stairId: stair.id,
    };
  }
  if (blockedByStair) return;
  const next = outdoorFloor(world, position.levelId, point);
  // A ramp can be traversed in either direction. Avoid teleporting over a
  // large vertical edge when approaching a raised road from the side.
  if (Math.abs(next.feet - position.feet) > 0.25) return;
  return next;
}

export function outdoorFloor(
  world: WalkWorld,
  levelId: string,
  point: Point2D,
): WalkPosition {
  const level = world.levels.get(levelId)!;
  const surface = siteAt(world.strips.get(levelId) ?? [], point);
  return { levelId, point, feet: level.elevation + (surface?.height ?? 0) };
}

function supported(world: WalkWorld, position: WalkPosition) {
  const { levelId, point, stairId } = position;
  const surfaces = world.supports.get(levelId);
  return (
    !!stairId ||
    !surfaces ||
    !!siteAt(world.strips.get(levelId) ?? [], point) ||
    surfaces.some((polygon) => containsPoint(polygon, point))
  );
}

export function movePlayer(
  world: WalkWorld,
  from: WalkPosition,
  delta: Point2D,
  height = BODY_HEIGHT,
): WalkPosition {
  const distance = Math.hypot(...delta);
  if (distance <= GEOMETRY_TOLERANCE) return from;
  const count = Math.ceil(distance / (PLAYER_RADIUS / 4));
  const dx = delta[0] / count;
  const dz = delta[1] / count;
  let position = from;
  for (let step = 0; step < count; step++) {
    const target: Point2D = [position.point[0] + dx, position.point[1] + dz];
    const proposed = floorAt(world, position, target, height);
    if (!proposed) continue;
    const point = slideAgainstWalls(
      position.point,
      target,
      proposed.feet,
      world.nearby(target),
      height,
    );
    if (point === position.point) continue;
    const next =
      point === target ? proposed : floorAt(world, position, point, height);
    if (
      next &&
      supported(world, next) &&
      !isBlocked(next.point, next.feet, world.nearby(next.point), height)
    )
      position = next;
  }
  return position;
}

export function isSafePosition(
  world: WalkWorld,
  position: WalkPosition,
  height = BODY_HEIGHT,
): boolean {
  const { point, feet } = position;
  if (
    !supported(world, position) ||
    isBlocked(point, feet, world.nearby(point), height)
  )
    return false;
  return !world.stairs.some((flight) => {
    const { start, end, travel } = flight;
    return (
      position.stairId !== flight.stair.id &&
      feet >=
        Math.min(world.levels.get(start.id)!.elevation, end.elevation) -
          GEOMETRY_TOLERANCE &&
      feet <= Math.max(start.elevation, end.elevation) + GEOMETRY_TOLERANCE &&
      travel.inside(travel.local(point)) &&
      !canWalkUnder(flight, position, point, height)
    );
  });
}

// Look straight along the first or last run, even after the stair is
// rotated or mirrored. Skip viewpoints that would land inside a wall or
// behind a guardrail, and leave the street entrance to its own presets.
export function stairApproach(
  world: WalkWorld,
  flight: WalkStair,
  first: boolean,
) {
  const { stair, start, end, travel } = flight;
  if (stair.style === 'spiral' || world.entry?.stair.id === stair.id) return;
  const level = first ? start : end;
  const ascending = level.elevation < (first ? end : start).elevation;
  const edge = travel.landing(first, 0);
  for (const clearance of [0.96, 0.65, 0.35]) {
    const point = travel.landing(first, clearance);
    const position = outdoorFloor(world, level.id, point);
    if (
      Math.abs(position.feet - level.elevation) > GEOMETRY_TOLERANCE ||
      !isSafePosition(world, position)
    )
      continue;
    const dx = point[0] - edge[0],
      dz = point[1] - edge[1];
    const reach = (clearance + 0.02) / clearance;
    if (
      movePlayer(world, position, [-dx * reach, -dz * reach]).stairId !==
      stair.id
    )
      continue;
    return {
      position,
      yaw: Math.atan2(dx, dz),
      pitch: ascending ? -0.38 : -0.88,
      ascending,
      level,
    };
  }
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

// Start just inside a utility room and look toward its fittings. This
// leaves the washer, drying rack or shower in view instead of behind us.
export function utilityView(
  world: WalkWorld,
  room: Room,
  center: WalkPosition,
) {
  const equipment = world.house.furniture.filter(
    (f) =>
      f.levelId === room.levelId &&
      ['washer', 'shower'].includes(f.kind) &&
      containsPoint(room.polygon, f.position),
  );
  if (!equipment.length) return;
  for (const door of world.house.openings) {
    if (door.type !== 'door') continue;
    const wall = world.house.walls.find(
      (w) => w.id === door.wallId && w.levelId === room.levelId,
    );
    if (!wall) continue;
    const [x, z] = pointOnWall(wall, door.offset);
    const dx = x - center.point[0],
      dz = z - center.point[1];
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.85) continue;
    const at = (t: number): Point2D => [
      x - (t * dx) / dist,
      z - (t * dz) / dist,
    ];
    if (!containsPoint(room.polygon, at(wall.thickness / 2 + 0.08))) continue;
    const position = outdoorFloor(world, room.levelId, at(0.85));
    if (
      !containsPoint(room.polygon, position.point) ||
      !isSafePosition(world, position)
    )
      continue;
    // For an off-centre slider, also offer a view back at the whole
    // partition from the room's verified clear standing point.
    const middle = pointOnWall(wall, wallLength(wall) / 2);
    const partition =
      door.doorStyle === 'sliding'
        ? {
            yaw: Math.atan2(
              center.point[0] - middle[0],
              center.point[1] - middle[1],
            ),
            pitch: -0.08,
          }
        : undefined;
    return { position, yaw: Math.atan2(dx, dz), pitch: -0.11, partition };
  }
}

export function entranceSpawn(
  world: WalkWorld,
): { position: WalkPosition; yaw: number } | undefined {
  if (world.entry) {
    const { road, point, yaw } = world.entry;
    const position = outdoorFloor(world, road.levelId, point);
    if (isSafePosition(world, position)) return { position, yaw };
  }
  const levels = [...world.levels.values()].sort(
    // Prefer the street entrance over a basement's interior fallback.
    (a, b) =>
      Number(b.elevation === 0) - Number(a.elevation === 0) ||
      a.elevation - b.elevation,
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
      const point = entry.travel.landing(
        level.id === entry.start.id,
        PLAYER_RADIUS,
      );
      return {
        position: fromFloor(level, point),
        yaw: Math.atan2(
          point[0] - entry.stair.position[0],
          point[1] - entry.stair.position[1],
        ),
      };
    }
  }
}

export function landingView(world: WalkWorld, flight: WalkStair) {
  const { travel, start, end, stair } = flight;
  const landing = travel.midLanding();
  if (!landing) return;
  const position: WalkPosition = {
    point: landing.point,
    levelId: start.id,
    feet: Math.min(start.elevation, end.elevation) + landing.height,
    stairId: stair.id,
  };
  if (!isSafePosition(world, position)) return;
  const target = travel.landing(start.elevation > end.elevation, 0);
  return {
    position,
    yaw: Math.atan2(
      position.point[0] - target[0],
      position.point[1] - target[1],
    ),
    pitch: -0.14,
  };
}

// Stand inside the doorway opposite a furnished seating area. A moved
// entrance, shelf or blocked landing is resolved from the current plan.
export function livingEntrance(world: WalkWorld, room: Room) {
  const inside = world.house.furniture.filter(
    (f) =>
      f.levelId === room.levelId && containsPoint(room.polygon, f.position),
  );
  const sofa = inside.find((f) => f.kind === 'sofa');
  const shelf = inside.find((f) => f.kind === 'shelf');
  if (!sofa || !shelf) return;
  const level = world.levels.get(room.levelId);
  if (!level) return;
  let best = 0;
  let result:
    | { position: WalkPosition; yaw: number; pitch: number }
    | undefined;
  for (const opening of world.house.openings) {
    if (opening.type !== 'door') continue;
    const wall = world.house.walls.find(
      (w) => w.id === opening.wallId && w.levelId === room.levelId,
    );
    if (!wall) continue;
    const length = wallLength(wall);
    if (length < 0.01) continue;
    const [x, z] = pointOnWall(wall, opening.offset);
    const nx = (wall.start[1] - wall.end[1]) / length,
      nz = (wall.end[0] - wall.start[0]) / length;
    for (const side of [-1, 1]) {
      const at = (d: number): Point2D => [x + side * nx * d, z + side * nz * d];
      const point = at(0.5 + wall.thickness / 2);
      if (
        !containsPoint(room.polygon, point) ||
        !containsPoint(room.polygon, at(wall.thickness / 2 + 0.04))
      )
        continue;
      const position = { levelId: level.id, point, feet: level.elevation };
      if (!isSafePosition(world, position)) continue;
      const [sx, sz] = shelf.position;
      const span = (sx - x) * nx * side + (sz - z) * nz * side;
      if (span < 1.65 || span <= best) continue;
      best = span;
      // Aim across the seating area, slightly towards the shelf. Blend
      // depth and width in the doorway basis so rotating the plan works.
      const dx = sofa.position[0] - sx,
        dz = sofa.position[1] - sz;
      const depth = 0.14 * (nx * dx + nz * dz),
        across = 0.44 * (nz * dx - nx * dz);
      const yaw = Math.atan2(
        point[0] - sx - nx * depth - nz * across,
        point[1] - sz - nz * depth + nx * across,
      );
      result = { position, yaw, pitch: -0.068 };
    }
  }
  return result;
}

export function kitchenEntrance(world: WalkWorld, room: Room) {
  if (
    !world.house.furniture.some(
      (item) =>
        item.levelId === room.levelId &&
        ['cooktop', 'hood'].includes(item.kind) &&
        containsPoint(room.polygon, item.position),
    )
  )
    return;
  const doors = world.house.openings.filter((o) => o.type === 'door');
  for (const door of doors) {
    const wall = world.house.walls.find(
      (w) => w.id === door.wallId && w.levelId === room.levelId,
    );
    if (!wall) continue;
    const length = wallLength(wall);
    if (length <= GEOMETRY_TOLERANCE) continue;
    const [x, z] = pointOnWall(wall, door.offset);
    const nx = (wall.start[1] - wall.end[1]) / length,
      nz = (wall.end[0] - wall.start[0]) / length;
    for (const sign of [-1, 1]) {
      const at = (distance: number): Point2D => [
        x + nx * sign * distance,
        z + nz * sign * distance,
      ];
      const edge = wall.thickness / 2 + 0.04;
      if (
        !containsPoint(room.polygon, at(edge)) ||
        containsPoint(room.polygon, at(-edge))
      )
        continue;
      for (const distance of [0.8, 0.56, 0.35]) {
        const point = at(wall.thickness / 2 + distance);
        if (!containsPoint(room.polygon, point)) continue;
        const position = outdoorFloor(world, room.levelId, point);
        if (isSafePosition(world, position))
          return {
            position,
            yaw: Math.atan2(-nx * sign, -nz * sign),
            pitch: -0.13,
          };
      }
    }
  }
}
