import { furnitureFootprint } from '../schema/furniture';
import { pointsCoincide, wallLength } from '../schema/geometry';
import type {
  FurnitureItem,
  HouseFile,
  Level,
  Point2D,
  Stair,
  Wall,
} from '../schema/house-file';
import { stairFootprint } from '../schema/model-geometry';
import { svgElement } from '../ui/svg';
import type { Tool } from './editor-ui';
import { newStair } from './edits';
import { formatMeters, line, siteSymbol } from './floor-plan';
import { snapPoint } from './geometry';
import type { EditorDefaults } from './inspector';
import type { PlanDrag } from './plan-interactions';
import { regionBetween, type MoveScope } from './plan-move';
import { makeStrip } from './site-layout';
import type { SiteMode } from './site-panel';
import { drawStairHandle } from './stair-handle';
import { stairPivotPoint, type StairPivot } from './stair-rotation';

export type OverlayBoxDrag = {
  kind: 'marquee' | 'move';
  startWorld: Point2D;
  end?: Point2D;
  offset?: Point2D;
};

export type OverlayState = {
  overlay: SVGGElement;
  house: HouseFile;
  levelId: string;
  levels: Level[];
  tool: Tool;
  siteMode: SiteMode;
  scale: number;
  gridStep: number;
  pan: boolean;
  space: boolean;
  pointer?: Point2D;
  start?: Point2D;
  measureEnd?: Point2D;
  moveScope?: MoveScope;
  planFrame?: { left: number; top: number; width: number; height: number };
  boxDrag?: OverlayBoxDrag;
  drag?: PlanDrag;
  stairPivot: StairPivot;
  selectedStair: Stair | undefined;
  defaults: EditorDefaults;
  snapWalls: () => Wall[];
  sitePoint: (point: Point2D) => Point2D;
  wallSnapPoint: (
    point: Point2D,
    anchor?: Point2D,
  ) => { point: Point2D; guides: [Point2D, Point2D][] };
  placement: (point: Point2D) => FurnitureItem[];
};

export function renderEditorOverlay(state: OverlayState): void {
  const {
    overlay,
    house,
    levelId,
    levels,
    tool,
    siteMode,
    scale,
    gridStep,
    pan,
    space,
    pointer,
    start,
    measureEnd,
    moveScope,
    planFrame,
    boxDrag,
    drag,
    stairPivot,
    selectedStair,
    defaults,
    snapWalls,
    sitePoint,
    wallSnapPoint,
    placement,
  } = state;
  overlay.replaceChildren();
  if (boxDrag?.kind === 'marquee' && boxDrag.end) {
    const area = regionBetween(boxDrag.startWorld, boxDrag.end);
    overlay.append(
      svgElement('rect', {
        class: 'plan-marquee',
        x: area.left,
        y: area.top,
        width: area.width,
        height: area.height,
      }),
    );
    return;
  }
  if (moveScope) {
    if (!planFrame) return;
    const [dx, dy] = boxDrag?.offset ?? [0, 0];
    const pad = 6 / scale;
    const x = planFrame.left + dx - pad,
      y = planFrame.top + dy - pad;
    const mid = x + planFrame.width / 2 + pad;
    overlay.append(
      svgElement('rect', {
        class: 'plan-move-frame',
        x,
        y,
        width: planFrame.width + 2 * pad,
        height: planFrame.height + 2 * pad,
        rx: 4 / scale,
      }),
    );
    const title =
      moveScope === 'house'
        ? 'Cả nhà · ' + house.levels.length + ' tầng'
        : 'Tầng này';
    const label = svgElement('text', {
      x: mid,
      y: y - 8 / scale,
      'font-size': 12 / scale,
      class: 'plan-move-label',
    });
    label.textContent = title;
    overlay.append(
      svgElement('rect', {
        x: mid - 57 / scale,
        y: y - 23 / scale,
        width: 114 / scale,
        height: 21 / scale,
        rx: 5 / scale,
        fill: '#087b67',
      }),
      label,
    );
    return;
  }
  if (pan || space || !levelId) return;
  if (!drag || drag.kind === 'stair-turn' || drag.kind === 'stairs') {
    if (selectedStair) {
      const current =
        drag?.draft?.stairs.find((s) => s.id === selectedStair.id) ??
        selectedStair;
      const rotating = drag?.kind === 'stair-turn';
      drawStairHandle(
        overlay,
        current,
        drag?.kind === 'stair-turn'
          ? drag.originPos
          : stairPivotPoint(current, stairPivot, levels),
        scale,
        rotating,
      );
      return;
    }
  }
  if (drag?.active) return;

  if (tool === 'site' && siteMode !== 'front' && pointer) {
    const point = sitePoint(pointer);
    if (start && !pointsCoincide(start, point)) {
      const strip = siteSymbol(
        makeStrip(house, levelId, siteMode, start, point),
        1 / scale,
        true,
      );
      strip.setAttribute('opacity', '0.74');
      overlay.append(strip);
    } else
      overlay.append(
        svgElement('circle', {
          cx: point[0],
          cy: point[1],
          r: 5 / scale,
          fill: '#128271',
        }),
      );
    return;
  }
  if (tool === 'measure') {
    const target =
      measureEnd ??
      (pointer
        ? snapPoint(pointer, snapWalls(), 11 / scale, gridStep)
        : undefined);
    if (pointer && !measureEnd && target) {
      overlay.append(
        svgElement('circle', {
          cx: target[0],
          cy: target[1],
          r: 4.5 / scale,
          'stroke-width': 1.5 / scale,
          class: 'editor-snap-point',
        }),
      );
    }
    if (start && target && !pointsCoincide(start, target)) {
      overlay.append(
        line(start, target, 'editor-measure-line', 2 / scale),
        svgElement('circle', {
          cx: start[0],
          cy: start[1],
          r: 4 / scale,
          class: 'plan-wall-end',
        }),
        svgElement('circle', {
          cx: target[0],
          cy: target[1],
          r: 4 / scale,
          class: 'plan-wall-end',
        }),
      );
      const dist = wallLength({ start, end: target });
      const text = svgElement('text', {
        x: (start[0] + target[0]) / 2,
        y: (start[1] + target[1]) / 2 - 12 / scale,
        class: 'editor-live-length',
        'font-size': 13 / scale,
        'stroke-width': 5 / scale,
      });
      text.textContent = formatMeters(dist);
      overlay.append(text);
    }
    return;
  }

  if (!pointer) return;
  const walls = snapWalls();
  if (tool === 'box') {
    const point = snapPoint(pointer, walls, 11 / scale, gridStep);
    overlay.append(
      svgElement('circle', {
        cx: point[0],
        cy: point[1],
        r: 4.5 / scale,
        'stroke-width': 1.5 / scale,
        class: 'editor-snap-point',
      }),
    );
    if (start && !pointsCoincide(start, point)) {
      const left = Math.min(start[0], point[0]);
      const top = Math.min(start[1], point[1]);
      const width = Math.abs(point[0] - start[0]);
      const height = Math.abs(point[1] - start[1]);
      if (width > 0.01 && height > 0.01) {
        overlay.prepend(
          svgElement('rect', {
            x: left,
            y: top,
            width,
            height,
            class: 'editor-box-preview',
            'stroke-width': 2 / scale,
          }),
        );
        const text = svgElement('text', {
          x: left + width / 2,
          y: top + height / 2,
          class: 'editor-live-length',
          'font-size': 13 / scale,
          'stroke-width': 5 / scale,
        });
        text.textContent = `${formatMeters(width)} × ${formatMeters(height)}`;
        overlay.append(text);
      }
    }
    return;
  }

  if (tool === 'stair') {
    const point = snapPoint(pointer, walls, 11 / scale, gridStep);
    const preview = newStair(house, levelId, point, {
      style: defaults.stairStyle,
      ...(defaults.stairColor ? { color: defaults.stairColor } : {}),
    });
    if (preview) {
      overlay.append(
        svgElement('polygon', {
          points: stairFootprint(preview)
            .map((vertex) => vertex.join(','))
            .join(' '),
          class: 'editor-stair-preview',
          'stroke-width': 1.5 / scale,
        }),
      );
    }
    return;
  }
  if (
    tool === 'furniture' ||
    tool === 'person' ||
    tool === 'garden' ||
    tool === 'kitchen'
  ) {
    const point = snapPoint(pointer, walls, 11 / scale, gridStep);
    for (const preview of placement(point))
      overlay.append(
        svgElement('polygon', {
          points: furnitureFootprint(preview)
            .map((vertex) => vertex.join(','))
            .join(' '),
          class: 'editor-stair-preview',
          'stroke-width': 1.5 / scale,
        }),
      );
    return;
  }
  if (tool !== 'wall') return;
  const { point, guides } = wallSnapPoint(pointer, start);
  for (const [a, b] of guides) {
    overlay.append(line(a, b, 'editor-guide-line', 1.2 / scale));
  }
  overlay.append(
    svgElement('circle', {
      cx: point[0],
      cy: point[1],
      r: 4.5 / scale,
      'stroke-width': 1.5 / scale,
      class: 'editor-snap-point',
    }),
  );
  if (!start || pointsCoincide(start, point)) return;
  overlay.prepend(line(start, point, 'editor-wall-preview', 2 / scale));
  const text = svgElement('text', {
    x: (start[0] + point[0]) / 2,
    y: (start[1] + point[1]) / 2 - 12 / scale,
    class: 'editor-live-length',
    'font-size': 13 / scale,
    'stroke-width': 5 / scale,
  });
  text.textContent = formatMeters(wallLength({ start, end: point }));
  overlay.append(text);
}
