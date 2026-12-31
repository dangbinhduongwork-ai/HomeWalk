import { pointsCoincide, wallLength } from '../schema/geometry';
import type {
  FurnitureItem,
  HouseFile,
  Point2D,
  Wall,
} from '../schema/house-file';
import { siteAt } from '../schema/site';
import type { Tool } from './editor-ui';
import {
  addRoomBox,
  changeWalls,
  newOpening,
  newRoom,
  newStair,
  nextId,
  pasteFurniture,
  removeSelection,
  type Selection,
} from './edits';
import { formatMeters, type levelPlan } from './floor-plan';
import { smallestRoomAt, snapPoint } from './geometry';
import type { HouseStore } from './house-store';
import type { EditorDefaults } from './inspector';
import { targetAt, wallAt } from './plan-interactions';
import { roomFaces, withOutline } from './room-topology';
import { makeStrip } from './site-layout';
import type { SiteMode } from './site-panel';

export type PlanClickContext = {
  store: HouseStore;
  levelId: string;
  tool: Tool;
  siteMode: SiteMode;
  scale: number;
  gridStep: number;
  plan: ReturnType<typeof levelPlan>;
  defaults: EditorDefaults;
  getStart: () => Point2D | undefined;
  setStart: (next: Point2D | undefined) => void;
  getMeasureEnd: () => Point2D | undefined;
  setMeasureEnd: (next: Point2D | undefined) => void;
  setTool: (next: Tool) => void;
  setSelection: (next: Selection | undefined) => void;
  setMessage: (text: string) => void;
  chooseTool: (next: Tool) => void;
  snapWalls: () => Wall[];
  sitePoint: (point: Point2D) => Point2D;
  wallSnapPoint: (
    rawPoint: Point2D,
    anchor?: Point2D,
  ) => { point: Point2D; guides: [Point2D, Point2D][] };
  placement: (point: Point2D) => FurnitureItem[];
  edit: (candidate: HouseFile, nextSelection?: Selection) => boolean;
  fit: () => void;
  render: () => void;
  notify: (text: string) => void;
  updateHint: () => void;
  drawOverlay: () => void;
};

export function handlePlanClick(point: Point2D, ctx: PlanClickContext): void {
  const {
    store,
    levelId,
    tool,
    siteMode,
    scale,
    gridStep,
    plan,
    defaults,
    edit,
    fit,
    render,
    notify,
    updateHint,
    drawOverlay,
  } = ctx;
  const house = store.house;
  if (!levelId) return;
  ctx.setMessage('');
  const start = ctx.getStart();
  if (tool === 'site') {
    if (siteMode === 'front') {
      const hit = siteAt(plan.site, point)?.strip;
      if (hit) {
        ctx.setSelection({ kind: 'site', id: hit.id });
        ctx.chooseTool('select');
      } else
        notify(
          'Nhập thông số trong Thuộc tính hoặc chọn Vẽ đường, Vẽ nền sân, Vẽ dốc.',
        );
      return;
    }
    const snapped = ctx.sitePoint(point);
    if (!start) {
      ctx.setStart(snapped);
      notify('Chọn điểm B để hoàn tất.');
      drawOverlay();
      return;
    }
    if (pointsCoincide(start, snapped)) {
      notify('Chọn hai điểm khác nhau.');
      return;
    }
    const item = makeStrip(house, levelId, siteMode, start, snapped);
    ctx.setStart(undefined);
    ctx.setTool('select');
    edit(
      { ...house, site: [...(house.site ?? []), item] },
      { kind: 'site', id: item.id },
    );
    if (store.house === house) {
      ctx.setTool('site');
      render();
    } else fit();
    return;
  }
  if (tool === 'wall') {
    const { point: pointOnGrid } = ctx.wallSnapPoint(point, start);
    if (!start) {
      ctx.setStart(pointOnGrid);
      updateHint();
      drawOverlay();
      return;
    }
    if (pointsCoincide(start, pointOnGrid)) {
      notify('Chọn điểm cuối khác điểm đầu.');
      return;
    }
    const wall: Wall = {
      id: nextId(house.walls, 'tuong'),
      levelId,
      start,
      end: pointOnGrid,
      thickness: defaults.wallThickness,
      material: defaults.wallMaterial,
      ...(defaults.wallColor ? { color: defaults.wallColor } : {}),
    };
    const next = changeWalls(house, [...house.walls, wall], levelId, defaults);
    if (next.walls.length === house.walls.length) {
      notify('Đoạn tường này đã tồn tại.');
      return;
    }
    ctx.setStart(undefined);
    edit(next, {
      kind: 'walls',
      id: wall.id,
    });
    return;
  }

  if (tool === 'box') {
    const snapped = snapPoint(point, ctx.snapWalls(), 11 / scale, gridStep);
    if (!start) {
      ctx.setStart(snapped);
      updateHint();
      drawOverlay();
      return;
    }
    const created = addRoomBox(house, levelId, start, snapped, defaults);
    if (!created) {
      notify(
        'Khung phòng trùng tường cũ hoặc quá hẹp. Hãy chọn lại góc thứ hai.',
      );
      return;
    }
    ctx.setStart(undefined);
    edit(
      created.house,
      created.roomId ? { kind: 'rooms', id: created.roomId } : undefined,
    );
    return;
  }

  if (tool === 'measure') {
    const snapped = snapPoint(point, ctx.snapWalls(), 11 / scale, gridStep);
    if (!start || ctx.getMeasureEnd()) {
      ctx.setStart(snapped);
      ctx.setMeasureEnd(undefined);
      updateHint();
      drawOverlay();
      return;
    }
    if (pointsCoincide(start, snapped)) {
      notify('Chọn điểm thứ hai khác điểm đầu.');
      return;
    }
    ctx.setMeasureEnd(snapped);
    const dist = wallLength({ start, end: snapped });
    const dx = Math.abs(snapped[0] - start[0]);
    const dy = Math.abs(snapped[1] - start[1]);
    notify(
      `Đo được ${formatMeters(dist)} (ΔX: ${formatMeters(dx)}, ΔY: ${formatMeters(dy)}).`,
    );
    drawOverlay();
    return;
  }

  if (tool === 'door' || tool === 'window') {
    const hit = wallAt(plan.walls, point, 1 / scale);
    if (!hit) {
      notify('Hãy bấm vào một đoạn tường.');
      return;
    }
    const opening = newOpening(house, hit.wall, tool, hit.offset, gridStep);
    if (!opening) {
      notify('Vị trí này không đủ chỗ để đặt ô cửa.');
      return;
    }
    edit(
      { ...house, openings: [...house.openings, opening] },
      { kind: 'openings', id: opening.id },
    );
    return;
  }

  if (tool === 'room') {
    const existing = smallestRoomAt(plan.rooms, point);
    if (existing) {
      ctx.setSelection({ kind: 'rooms', id: existing.id });
      render();
      return;
    }
    const detected = smallestRoomAt(roomFaces(plan.walls), point);
    if (!detected) {
      notify('Điểm này chưa nằm trong một vùng tường khép kín.');
      return;
    }
    const room = withOutline(
      newRoom(house.rooms, levelId, detected.polygon, defaults),
      detected.polygon,
      detected.holes,
    );
    edit(
      { ...house, rooms: [...house.rooms, room] },
      { kind: 'rooms', id: room.id },
    );
    return;
  }

  if (tool === 'stair') {
    if (house.levels.length < 2) {
      notify('Cần ít nhất 2 tầng để đặt cầu thang. Hãy bấm "+ Tầng" trước.');
      return;
    }
    const snapped = snapPoint(point, ctx.snapWalls(), 11 / scale, gridStep);
    const stair = newStair(house, levelId, snapped, {
      style: defaults.stairStyle,
      ...(defaults.stairColor ? { color: defaults.stairColor } : {}),
    });
    if (!stair) {
      notify('Không thể đặt cầu thang trên tầng này.');
      return;
    }
    if (
      edit(
        { ...house, stairs: [...house.stairs, stair] },
        { kind: 'stairs', id: stair.id },
      )
    ) {
      ctx.setTool('select');
      render();
    }
    return;
  }

  if (
    tool === 'furniture' ||
    tool === 'person' ||
    tool === 'garden' ||
    tool === 'kitchen'
  ) {
    const snapped = snapPoint(point, ctx.snapWalls(), 11 / scale, gridStep);
    const result = pasteFurniture(house, levelId, ctx.placement(snapped), 0);
    if (result && edit(result.house, result.selection)) {
      ctx.setTool('select');
      render();
    }
    return;
  }

  const target = targetAt(plan, point, scale);
  if (tool === 'delete' && target) edit(removeSelection(house, target));
  else {
    ctx.setSelection(target);
    render();
  }
}
