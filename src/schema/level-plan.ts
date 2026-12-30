import type { HouseFile } from './house-file';
import { roomMeasurements } from './surfaces';

export function levelPlan(house: HouseFile, levelId: string) {
  const walls = house.walls.filter((wall) => wall.levelId === levelId);
  const wallById = new Map(walls.map((wall) => [wall.id, wall]));
  return {
    walls,
    wallById,
    stairWalls: house.walls,
    site: (house.site ?? []).filter((s) => s.levelId === levelId),
    measurements: roomMeasurements(house),
    rooms: house.rooms.filter((room) => room.levelId === levelId),
    openings: house.openings.filter((opening) => wallById.has(opening.wallId)),
    stairs: house.stairs.filter(
      (stair) => stair.levelId === levelId || stair.toLevelId === levelId,
    ),
    furniture: house.furniture.filter((item) => item.levelId === levelId),
    levels: house.levels,
  };
}

export type LevelPlan = ReturnType<typeof levelPlan>;
