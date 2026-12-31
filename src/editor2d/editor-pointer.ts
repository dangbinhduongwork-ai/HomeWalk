import { wallLength } from '../schema/geometry';
import type { HouseFile, Point2D, Stair, Wall } from '../schema/house-file';
import type { Tool } from './editor-ui';
import { selectedIds, type Selection } from './edits';
import { formatMeters, type levelPlan } from './floor-plan';
import { roundToGrid } from './geometry';
import type { HouseStore } from './house-store';
import {
  planDraft,
  targetAt,
  wallAt,
  type PlanDrag,
} from './plan-interactions';
import {
  boxSelection,
  inside,
  movePlan,
  regionBetween,
  type MoveScope,
} from './plan-move';
import {
  draggedAngle,
  rotateStair,
  stairPivotPoint,
  type StairPivot,
} from './stair-rotation';
import { bindPinch, pinchView } from './touch-zoom';

export type BoxDrag = {
  kind: 'marquee' | 'move';
  pointerId: number;
  startWorld: Point2D;
  startScreen: Point2D;
  end?: Point2D;
  offset?: Point2D;
};

export type PanState = {
  pointerId: number;
  at: Point2D;
  origin: Point2D;
};

export type EditorPointerContext = {
  surface: HTMLElement;
  hint: HTMLElement;
  store: HouseStore;
  isMobile: () => boolean;
  getLevelId: () => string;
  getPlan: () => ReturnType<typeof levelPlan>;
  getPlanFrame: () =>
    | { left: number; top: number; width: number; height: number }
    | undefined;
  getTool: () => Tool;
  getSelection: () => Selection | undefined;
  setSelection: (next: Selection | undefined) => void;
  getMoveScope: () => MoveScope | undefined;
  setMoveScope: (next: MoveScope | undefined) => void;
  getStairPivot: () => StairPivot;
  getMulti: () => boolean;
  setMulti: (next: boolean) => void;
  getSpace: () => boolean;
  getOrthoLock: () => boolean;
  getShiftDown: () => boolean;
  getGridStep: () => number;
  getScale: () => number;
  getOrigin: () => Point2D;
  setView: (scale: number, origin: Point2D) => void;
  setFitted: (fitted: boolean) => void;
  setPointer: (next: Point2D | undefined) => void;
  setMessage: (text: string) => void;
  localPoint: (event: MouseEvent) => Point2D;
  toWorld: (point: Point2D) => Point2D;
  snapWalls: () => Wall[];
  selectedStair: () => Stair | undefined;
  rotationHit: (point: Point2D, touch?: boolean) => Stair | undefined;
  highlightWall: (id: string | undefined) => void;
  updateTransform: () => void;
  previewShift: () => void;
  drawScene: (houseOverride?: HouseFile) => void;
  drawOverlay: () => void;
  updateHint: () => void;
  updateCursor: () => void;
  render: () => void;
  notify: (text: string) => void;
  clickPlan: (point: Point2D) => void;
  edit: (candidate: HouseFile, nextSelection?: Selection) => boolean;
  selectModel: (scope?: MoveScope) => void;
  toggleFurniture: (id: string) => void;
  zoom: (factor: number, at: Point2D) => void;
};

export type EditorPointerController = {
  getPan: () => PanState | undefined;
  getBoxDrag: () => BoxDrag | undefined;
  getDrag: () => PlanDrag | undefined;
  isDragging: () => boolean;
  isBoxOrPan: () => boolean;
  hasPendingTouch: () => boolean;
  cancelDrag: () => void;
  reset: () => void;
  dispose: () => void;
};

export function bindEditorPointer(
  ctx: EditorPointerContext,
): EditorPointerController {
  const { surface, hint, store } = ctx;
  const controller = new AbortController();
  const { signal } = controller;

  let pendingTouch: number | undefined;
  let pan: PanState | undefined;
  let boxDrag: BoxDrag | undefined;
  let drag: PlanDrag | undefined;
  let pinchFrame = 0;
  let draftFrame = 0;
  type Motion = { worldPoint: Point2D; free: boolean; shiftKey: boolean };
  let motion: Motion | undefined;

  function clearDraft() {
    cancelAnimationFrame(draftFrame);
    draftFrame = 0;
    motion = undefined;
  }

  function applyMotion({ worldPoint, free, shiftKey }: Motion) {
    if (!drag) return;
    const next = planDraft({
      house: store.house,
      plan: ctx.getPlan(),
      drag,
      selection: ctx.getSelection(),
      worldPoint,
      free,
      scale: ctx.getScale(),
      gridStep: ctx.getGridStep(),
      lock: ctx.getOrthoLock() || ctx.getShiftDown() || shiftKey,
      snapWalls: ctx.snapWalls,
    });
    drag.draft = next.draft;
    hint.textContent = next.hint;
  }

  function queueDraft(next?: Motion) {
    motion = next;
    if (draftFrame) return;
    draftFrame = requestAnimationFrame(() => {
      draftFrame = 0;
      if (motion) applyMotion(motion);
      if (drag?.draft) ctx.drawScene(drag.draft);
    });
  }

  function turnStair(event: PointerEvent) {
    const stair = ctx.selectedStair();
    if (!stair || drag?.kind !== 'stair-turn') return;
    const at = ctx.localPoint(event);
    if (
      !drag.active &&
      Math.hypot(at[0] - drag.startScreen[0], at[1] - drag.startScreen[1]) < 3
    )
      return;
    drag.active = true;
    const pointer = ctx.toWorld(at);
    ctx.setPointer(pointer);
    const angle = draggedAngle(
      stair.rotationDeg,
      drag.originPos,
      drag.startWorld,
      pointer,
      event.shiftKey ? 15 : ctx.getOrthoLock() ? 45 : 0.1,
    );
    const rotated = rotateStair(stair, angle, drag.originPos);
    drag.draft = {
      ...store.house,
      stairs: store.house.stairs.map((s) => (s.id === stair.id ? rotated : s)),
    };
    hint.textContent =
      'Góc xoay ' +
      angle.toLocaleString('vi-VN') +
      (ctx.isMobile() ? '°' : '° · Giữ Shift để xoay từng 15° · Esc hủy');
    queueDraft();
  }

  function updateBoxDrag(at: Point2D, free: boolean) {
    if (!boxDrag) return;
    const { startScreen, startWorld, kind } = boxDrag;
    if (
      !boxDrag.end &&
      Math.hypot(at[0] - startScreen[0], at[1] - startScreen[1]) < 4
    )
      return;
    const end = ctx.toWorld(at);
    ctx.setPointer((boxDrag.end = end));
    ctx.updateCursor();
    if (kind === 'marquee') {
      const area = regionBetween(startWorld, end);
      hint.textContent =
        'Khoanh chọn · ' +
        formatMeters(area.width) +
        ' × ' +
        formatMeters(area.height);
      ctx.drawOverlay();
    } else {
      const moveScope = ctx.getMoveScope();
      if (!moveScope) return;
      const step = free ? 0.001 : ctx.getGridStep();
      const dx = roundToGrid(end[0] - startWorld[0], step),
        dy = roundToGrid(end[1] - startWorld[1], step);
      if (boxDrag.offset?.[0] === dx && boxDrag.offset[1] === dy) return;
      boxDrag.offset = [dx, dy];
      hint.textContent =
        (moveScope === 'house' ? 'Dịch cả nhà' : 'Dịch tầng') +
        ' · ΔX ' +
        formatMeters(dx) +
        ' · ΔY ' +
        formatMeters(dy);
      ctx.previewShift();
      ctx.drawOverlay();
    }
  }

  function finishBoxDrag(event: PointerEvent) {
    if (boxDrag?.pointerId !== event.pointerId) return;
    updateBoxDrag(ctx.localPoint(event), event.altKey);
    const { kind, startWorld, end, offset } = boxDrag;
    boxDrag = undefined;
    ctx.setMessage('');
    const moveScope = ctx.getMoveScope();
    if (kind === 'move') {
      if (moveScope && offset)
        ctx.edit(movePlan(store.house, ctx.getLevelId(), moveScope, offset));
      else ctx.render();
      return;
    }
    ctx.setMoveScope(undefined);
    if (!end) {
      ctx.clickPlan(startWorld);
      return;
    }
    const result = boxSelection(
      store.house,
      ctx.getLevelId(),
      regionBetween(startWorld, end),
      2 / ctx.getScale(),
    );
    if (result === 'house') ctx.selectModel('house');
    else {
      ctx.setSelection(result);
      ctx.render();
      if (!result)
        ctx.notify('Kéo khung bao trọn mặt bằng hoặc bấm Chọn cả nhà.');
    }
  }

  function finishDrag(pointerId: number): void {
    if (drag?.pointerId !== pointerId) return;
    clearDraft();
    const finished = drag;
    drag = undefined;
    ctx.updateCursor();
    if (finished.active && finished.draft) {
      ctx.edit(finished.draft, ctx.getSelection());
    } else {
      ctx.updateHint();
      ctx.drawScene();
    }
  }

  function cancelDrag() {
    clearDraft();
    pendingTouch = undefined;
    const id = drag?.pointerId ?? boxDrag?.pointerId ?? pan?.pointerId;
    drag = boxDrag = pan = undefined;
    if (id !== undefined && surface.hasPointerCapture(id))
      surface.releasePointerCapture(id);
    ctx.updateCursor();
    ctx.updateHint();
    ctx.drawScene();
  }

  bindPinch(
    surface,
    ctx.localPoint,
    () => {
      pendingTouch = undefined;
      boxDrag = undefined;
      drag = undefined;
      pan = undefined;
      ctx.setPointer(undefined);
      ctx.updateHint();
      ctx.updateCursor();
      ctx.drawScene();
    },
    (previous, next) => {
      ctx.setFitted(false);
      const updated = pinchView(
        { scale: ctx.getScale(), origin: ctx.getOrigin() },
        previous,
        next,
      );
      ctx.setView(updated.scale, updated.origin);
      // Move the SVG immediately. Refresh dimension text and line widths once per frame.
      ctx.updateTransform();
      if (!pinchFrame)
        pinchFrame = requestAnimationFrame(() => {
          pinchFrame = 0;
          ctx.drawScene();
        });
    },
    signal,
  );

  surface.addEventListener('contextmenu', (event) => event.preventDefault(), {
    signal,
  });

  surface.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType === 'touch' && !event.isPrimary) return;
      if (event.button > 2 || pan || drag || boxDrag) return;
      event.preventDefault();
      surface.focus({ preventScroll: true });
      const at = ctx.localPoint(event);
      if (event.button !== 0 || ctx.getSpace()) {
        surface.setPointerCapture(event.pointerId);
        pan = { pointerId: event.pointerId, at, origin: ctx.getOrigin() };
        ctx.setPointer(undefined);
        ctx.updateCursor();
        ctx.drawScene();
        return;
      }
      const pointer = ctx.toWorld(at);
      ctx.setPointer(pointer);
      const tool = ctx.getTool();
      // A second finger may turn a tap into a pinch. Never edit the house before release.
      if (event.pointerType === 'touch' && tool !== 'select') {
        pendingTouch = event.pointerId;
        ctx.drawOverlay();
        return;
      }
      const levelId = ctx.getLevelId();
      if (tool === 'select' && levelId) {
        const scale = ctx.getScale();
        const plan = ctx.getPlan();
        const planFrame = ctx.getPlanFrame();
        const moveScope = ctx.getMoveScope();
        const area = moveScope && planFrame;
        if (area && inside(area, pointer, 6 / scale)) {
          surface.setPointerCapture(event.pointerId);
          boxDrag = {
            kind: 'move',
            pointerId: event.pointerId,
            startWorld: pointer,
            startScreen: at,
          };
          ctx.updateCursor();
          return;
        }
        const rotating = ctx.rotationHit(
          pointer,
          event.pointerType === 'touch',
        );
        if (rotating) {
          surface.setPointerCapture(event.pointerId);
          ctx.setMessage('');
          drag = {
            kind: 'stair-turn',
            pointerId: event.pointerId,
            active: false,
            id: rotating.id,
            startScreen: at,
            startWorld: pointer,
            originPos: stairPivotPoint(
              rotating,
              ctx.getStairPivot(),
              plan.levels,
            ),
          };
          ctx.updateCursor();
          ctx.drawOverlay();
          return;
        }
        const selection = ctx.getSelection();
        if (selection?.kind === 'walls') {
          const wall = plan.walls.find(({ id }) => id === selection.id);
          if (wall) {
            const hitRadius = 10 / scale;
            const which =
              wallLength({ start: pointer, end: wall.start }) <= hitRadius
                ? 'start'
                : wallLength({ start: pointer, end: wall.end }) <= hitRadius
                  ? 'end'
                  : undefined;
            if (which) {
              surface.setPointerCapture(event.pointerId);
              drag = {
                pointerId: event.pointerId,
                startScreen: at,
                active: false,
                kind: 'wall-end',
                id: wall.id,
                which,
                startWorld: pointer,
                originPos: [...wall[which]],
              };
              return;
            }
          }
        }
        const target = targetAt(plan, pointer, scale);
        if (target?.kind !== 'furniture') ctx.setMulti(false);
        if (
          (!target || target.kind === 'rooms') &&
          event.pointerType !== 'touch'
        ) {
          surface.setPointerCapture(event.pointerId);
          boxDrag = {
            kind: 'marquee',
            pointerId: event.pointerId,
            startWorld: pointer,
            startScreen: at,
          };
          return;
        }
        const hadMoveScope = Boolean(moveScope);
        ctx.setMoveScope(undefined);
        if (!target && event.pointerType === 'touch') {
          if (hadMoveScope) ctx.render();
          surface.setPointerCapture(event.pointerId);
          pan = { pointerId: event.pointerId, at, origin: ctx.getOrigin() };
          return;
        }
        const ids = selectedIds(selection);
        if (
          target?.kind === 'furniture' &&
          (event.shiftKey || ctx.getMulti())
        ) {
          ctx.toggleFurniture(target.id);
          return;
        }
        if (
          target &&
          (target.kind === 'walls' ||
            target.kind === 'site' ||
            target.kind === 'furniture' ||
            target.kind === 'stairs' ||
            target.kind === 'openings')
        ) {
          if (target.kind !== 'furniture' || !ids.includes(target.id))
            ctx.setSelection(target);
          ctx.setMessage('');
          ctx.render();
          const originPos: Point2D =
            target.kind === 'furniture'
              ? [
                  ...(plan.furniture.find(({ id }) => id === target.id)
                    ?.position ?? [0, 0]),
                ]
              : target.kind === 'stairs'
                ? [
                    ...(plan.stairs.find(({ id }) => id === target.id)
                      ?.position ?? [0, 0]),
                  ]
                : [
                    plan.openings.find(({ id }) => id === target.id)?.offset ??
                      0,
                    0,
                  ];
          surface.setPointerCapture(event.pointerId);
          drag = {
            pointerId: event.pointerId,
            startScreen: at,
            active: false,
            kind: target.kind,
            id: target.id,
            startWorld: pointer,
            originPos,
          };
          return;
        }
      }
      ctx.clickPlan(pointer);
    },
    { signal },
  );

  surface.addEventListener(
    'pointermove',
    (event) => {
      const at = ctx.localPoint(event);
      if (pan?.pointerId === event.pointerId) {
        ctx.setFitted(false);
        ctx.setView(ctx.getScale(), [
          pan.origin[0] + at[0] - pan.at[0],
          pan.origin[1] + at[1] - pan.at[1],
        ]);
        ctx.updateTransform();
        return;
      }
      if (boxDrag?.pointerId === event.pointerId) {
        updateBoxDrag(at, event.altKey);
        return;
      }
      if (drag?.pointerId === event.pointerId) {
        if (drag.kind === 'stair-turn') {
          turnStair(event);
          return;
        }
        if (
          !drag.active &&
          Math.hypot(at[0] - drag.startScreen[0], at[1] - drag.startScreen[1]) <
            4
        ) {
          return;
        }
        drag.active = true;
        ctx.updateCursor();
        const worldPoint = ctx.toWorld(at);
        queueDraft({
          worldPoint,
          free: event.altKey,
          shiftKey: event.shiftKey,
        });
        return;
      }
      const pointer = ctx.toWorld(at);
      ctx.setPointer(pointer);
      if (ctx.getMoveScope() || ctx.selectedStair()) {
        ctx.updateCursor();
        return;
      }
      const tool = ctx.getTool();
      if (tool === 'door' || tool === 'window')
        ctx.highlightWall(
          wallAt(ctx.getPlan().walls, pointer, 1 / ctx.getScale())?.wall.id,
        );
      ctx.drawOverlay();
    },
    { signal },
  );

  surface.addEventListener('pointercancel', cancelDrag, { signal });

  surface.addEventListener(
    'pointerup',
    (event) => {
      if (pendingTouch === event.pointerId) {
        pendingTouch = undefined;
        ctx.clickPlan(ctx.toWorld(ctx.localPoint(event)));
        return;
      }
      finishBoxDrag(event);
      if (drag?.pointerId === event.pointerId && drag.kind === 'stair-turn')
        turnStair(event);
      else if (drag?.pointerId === event.pointerId && drag.active)
        applyMotion({
          worldPoint: ctx.toWorld(ctx.localPoint(event)),
          free: event.altKey,
          shiftKey: event.shiftKey,
        });
      finishDrag(event.pointerId);
    },
    { signal },
  );

  surface.addEventListener(
    'lostpointercapture',
    (event) => {
      if (pendingTouch === event.pointerId) pendingTouch = undefined;
      if (
        boxDrag?.pointerId === event.pointerId ||
        drag?.pointerId === event.pointerId
      )
        cancelDrag();
      if (pan?.pointerId === event.pointerId) {
        pan = undefined;
        ctx.drawOverlay();
      }
      ctx.updateCursor();
    },
    { signal },
  );

  surface.addEventListener(
    'pointerleave',
    () => {
      if (drag || boxDrag || pan) return;
      ctx.setPointer(undefined);
      ctx.drawScene();
    },
    { signal },
  );

  surface.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      if (drag || boxDrag || pan) return;
      const at = ctx.localPoint(event);
      ctx.setPointer(ctx.toWorld(at));
      const delta = event.deltaY * (event.deltaMode === 0 ? 1 : 16);
      ctx.zoom(Math.exp(Math.max(-0.7, Math.min(0.7, -delta * 0.002))), at);
    },
    { passive: false, signal },
  );

  return {
    getPan: () => pan,
    getBoxDrag: () => boxDrag,
    getDrag: () => drag,
    isDragging: () => Boolean(drag || boxDrag || pan),
    isBoxOrPan: () => Boolean(boxDrag || pan),
    hasPendingTouch: () => pendingTouch !== undefined,
    cancelDrag,
    reset() {
      boxDrag = pan = undefined;
      drag = undefined;
    },
    dispose() {
      clearDraft();
      if (pinchFrame) {
        cancelAnimationFrame(pinchFrame);
        pinchFrame = 0;
      }
      controller.abort();
    },
  };
}
