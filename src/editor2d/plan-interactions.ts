import type { HouseFile, Wall, Point2D } from '../schema/house-file';
import { wallLength } from '../schema/geometry';
import { siteAt, siteCaption } from '../schema/site';
import { shiftStrip } from './site-layout';
import {
  constrainAngle,
  furnitureAt,
  projectOntoWall,
  smallestRoomAt,
  snapPoint,
  roundToGrid,
  stairAt,
} from './geometry';
import {
  translateFurniture,
  moveOpeningOnWall,
  moveWall,
  moveWallEndpoint,
  type Selection,
} from './edits';
import { formatMeters, type levelPlan } from './floor-plan';

export function wallAt(walls: Wall[], point: Point2D, pixel: number) {
  let hit: { wall: Wall; offset: number; distance: number } | undefined;
  for (const wall of walls) {
    const { offset, distance } = projectOntoWall(point, wall);
    if (
      distance <= wall.thickness / 2 + pixel * 5 &&
      (!hit || distance < hit.distance)
    ) {
      hit = { wall, offset, distance };
    }
  }
  return hit;
}

export function targetAt(
  plan: ReturnType<typeof levelPlan>,
  point: Point2D,
  scale: number,
): Selection | undefined {
  const wallHit = wallAt(plan.walls, point, 1 / scale);
  if (wallHit) {
    const opening = plan.openings.find(
      (opening) =>
        opening.wallId === wallHit.wall.id &&
        Math.abs(opening.offset - wallHit.offset) <= opening.width / 2,
    );
    return opening
      ? { kind: 'openings', id: opening.id }
      : { kind: 'walls', id: wallHit.wall.id };
  }
  const furniture = furnitureAt(plan.furniture, point);
  if (furniture) return { kind: 'furniture', id: furniture.id };
  const stair = stairAt(plan.stairs, point);
  if (stair) return { kind: 'stairs', id: stair.id };
  const room = smallestRoomAt(plan.rooms, point);
  if (room) return { kind: 'rooms', id: room.id };
  const strip = siteAt(plan.site, point)?.strip;
  return strip ? { kind: 'site', id: strip.id } : undefined;
}

export type PlanDrag = {
  pointerId: number;
  startScreen: Point2D;
  active: boolean;
  kind:
    | 'furniture'
    | 'stairs'
    | 'stair-turn'
    | 'openings'
    | 'walls'
    | 'wall-end'
    | 'site';
  id: string;
  which?: 'start' | 'end';
  startWorld: Point2D;
  originPos: Point2D;
  draft?: HouseFile;
};

type DraftOptions = {
  house: HouseFile;
  plan: ReturnType<typeof levelPlan>;
  selection?: Selection;
  drag: PlanDrag;
  worldPoint: Point2D;
  scale: number;
  gridStep: number;
  free: boolean;
  lock: boolean;
  snapWalls: () => Wall[];
};

export function planDraft({
  house,
  plan,
  selection,
  drag,
  worldPoint,
  scale,
  gridStep,
  free,
  lock,
  snapWalls,
}: DraftOptions) {
  let draft: HouseFile | undefined;
  let hint = '';
  if (drag.kind === 'wall-end' && drag.which) {
    const wall = plan.walls.find(({ id }) => id === drag.id);
    const anchor = wall?.[drag.which === 'start' ? 'end' : 'start'];
    const otherWalls = snapWalls().filter(({ id }) => id !== drag.id);
    let snapped = snapPoint(worldPoint, otherWalls, 11 / scale, gridStep);
    if (anchor && lock) {
      snapped = constrainAngle(anchor, snapped, 45, gridStep);
    }
    draft = moveWallEndpoint(house, drag.id, drag.which, snapped, true);
    const moved = draft.walls.find(({ id }) => id === drag.id);
    if (moved) {
      hint = `Đang kéo đầu tường · Dài ${formatMeters(wallLength(moved))}`;
    }
  } else if (drag.kind === 'site') {
    const strip = plan.site.find((s) => s.id === drag.id);
    if (strip) {
      const step = free ? 0.001 : gridStep;
      const delta: Point2D = [
        roundToGrid(worldPoint[0] - drag.startWorld[0], step),
        roundToGrid(worldPoint[1] - drag.startWorld[1], step),
      ];
      draft = shiftStrip(house, strip, delta);
      hint =
        'Dịch ' +
        (strip.frontage ? 'cả bộ đường và nền' : siteCaption(strip)) +
        ' · ' +
        delta.map(formatMeters).join(' / ');
    }
  } else if (drag.kind === 'walls') {
    const dx = roundToGrid(worldPoint[0] - drag.startWorld[0], gridStep);
    const dy = roundToGrid(worldPoint[1] - drag.startWorld[1], gridStep);
    draft = moveWall(house, drag.id, [dx, dy]);
    hint = 'Dịch tường · ΔX ' + formatMeters(dx) + ' · ΔY ' + formatMeters(dy);
  } else if (drag.kind === 'furniture') {
    const dx = worldPoint[0] - drag.startWorld[0];
    const dy = worldPoint[1] - drag.startWorld[1];
    const nx = roundToGrid(drag.originPos[0] + dx, gridStep);
    const ny = roundToGrid(drag.originPos[1] + dy, gridStep);
    if (selection?.kind === 'furniture') {
      draft = translateFurniture(house, selection, [
        nx - drag.originPos[0],
        ny - drag.originPos[1],
      ]);
    }
    hint = `Đang di chuyển tới (${formatMeters(nx)}, ${formatMeters(ny)})`;
  } else if (drag.kind === 'stairs') {
    const dx = worldPoint[0] - drag.startWorld[0];
    const dy = worldPoint[1] - drag.startWorld[1];
    const nx = roundToGrid(drag.originPos[0] + dx, gridStep);
    const ny = roundToGrid(drag.originPos[1] + dy, gridStep);
    draft = {
      ...house,
      stairs: house.stairs.map((item) =>
        item.id === drag.id ? { ...item, position: [nx, ny] } : item,
      ),
    };
    hint = `Đang di chuyển cầu thang tới (${formatMeters(nx)}, ${formatMeters(ny)})`;
  } else if (drag.kind === 'openings') {
    const opening = house.openings.find(({ id }) => id === drag.id);
    const wall = opening
      ? house.walls.find(({ id }) => id === opening.wallId)
      : undefined;
    if (wall) {
      const { offset } = projectOntoWall(worldPoint, wall);
      draft = moveOpeningOnWall(house, drag.id, offset);
      const moved = draft.openings.find(({ id }) => id === drag.id);
      if (moved) {
        hint = `Cách đầu tường ${formatMeters(moved.offset)}`;
      }
    }
  }

  return { draft, hint };
}
