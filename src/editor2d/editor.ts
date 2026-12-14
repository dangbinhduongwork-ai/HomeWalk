import {
  boxSelection,
  inside,
  movePlan,
  regionBetween,
  type MoveScope,
} from './plan-move';
import { showMovePanel } from './move-panel';
import { drawStairHandle } from './stair-handle';
import {
  draggedAngle,
  rotateStair,
  rotationHandle,
  stairPivotPoint,
  type StairPivot,
} from './stair-rotation';
import { sitePanel, type SiteMode } from './site-panel';
import { makeStrip, shiftStrip } from './site-layout';
import { siteAt, siteCaption } from '../schema/site';
import { createActionButton } from './property-form';
import { bindPinch, pinchView } from './touch-zoom';
import { kitchenForm } from './design-fields';
import { defaultKitchen, kitchenLayout, kitchenSets } from './kitchen';
import {
  FURNITURE_PRESETS,
  furnitureFootprint,
  furniturePreset,
} from '../schema/furniture';
import { pointsCoincide, wallLength } from '../schema/geometry';
import type {
  FurnitureItem,
  HouseFile,
  Point2D,
  Wall,
} from '../schema/house-file';
import { stairFootprint } from '../view3d/geometry';
import { mountEditorUI, tools } from './editor-ui';
import type { Tool } from './editor-ui';
import {
  addLevel,
  addRoomBox,
  attachFurniture,
  changeWalls,
  duplicateLevel,
  duplicateSelection,
  selectedIds,
  furnitureSelection,
  translateFurniture,
  pasteFurniture,
  moveOpeningOnWall,
  moveWall,
  moveWallEndpoint,
  newFurniture,
  newOpening,
  newRoom,
  newStair,
  nextId,
  removeLevel,
  removeSelection,
  splitWall,
} from './edits';
import type { Selection } from './edits';
import {
  drawPlan,
  siteSymbol,
  formatMeters,
  levelPlan,
  line,
  svgElement,
} from './floor-plan';
import { mountTraceImage } from './trace-image';
import type { DrawPlanOptions } from './floor-plan';
import {
  alignmentGuides,
  constrainAngle,
  furnitureAt,
  planBounds,
  projectOntoWall,
  smallestRoomAt,
  snapPoint,
  roundToGrid,
  stairAt,
} from './geometry';
import { roomFaces } from './room-topology';
import { mountProjects, downloadJson } from './projects';
import { mountSamples } from './samples';
import { encodeHouse, HouseStore } from './house-store';
import { renderInspector, STAIR_STYLES } from './inspector';
import type { EditorDefaults } from './inspector';
import './editor.css';

const BASE_SCALE = 56;

function wallAt(walls: Wall[], point: Point2D, pixel: number) {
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

export function mountEditor(
  root: HTMLElement,
  store: HouseStore,
  onLevelChange: (levelId: string) => void,
  onOpen3D?: () => void,
  onInspect?: (keys: string[], rotation: number) => void,
) {
  const mobile = mountEditorUI(root);
  function get<T extends HTMLElement = HTMLElement>(id: string): T {
    const element = root.querySelector<T>(`#editor-${id}`);
    if (!element) throw new Error(`Missing editor control: ${id}`);
    return element;
  }

  const surface = get('surface');
  const clipboardBar = get('clipboard');
  const selectAllButton = get<HTMLButtonElement>('select-all');
  const multiButton = get<HTMLButtonElement>('multi');
  const copyButton = get<HTMLButtonElement>('copy');
  const pasteButton = get<HTMLButtonElement>('paste');
  let multi = false;
  const gridPicker = get<HTMLSelectElement>('grid');
  let gridStep = Number(gridPicker.value);
  gridPicker.addEventListener('change', () => {
    gridStep = Number(gridPicker.value);
    drawScene();
  });
  const levelPicker = get<HTMLSelectElement>('level');
  const levelMeta = get('level-meta');
  const addLevelButton = get<HTMLButtonElement>('add-level');
  const copyLevelButton = get<HTMLButtonElement>('copy-level');
  const dimsButton = get<HTMLButtonElement>('dims');
  const orthoButton = get<HTMLButtonElement>('ortho');
  const underlayButton = get<HTMLButtonElement>('underlay');
  const traceButton = get<HTMLButtonElement>('trace-btn');
  const traceFile = get<HTMLInputElement>('trace-file');
  const traceBar = get('trace-bar');
  const open3DButton = get<HTMLButtonElement>('open-3d');
  const settingsButton = get<HTMLButtonElement>('settings');
  const toolOptions = get('tool-options');
  const undoButton = get<HTMLButtonElement>('undo');
  const redoButton = get<HTMLButtonElement>('redo');
  const save = get('save');
  const hint = get('hint');
  const inspector = get('inspector');
  const objects = get<HTMLSelectElement>('objects');
  const isolate = get<HTMLButtonElement>('isolate');
  isolate.addEventListener('click', () => {
    if (selection?.kind === 'stairs') {
      const stair = plan.stairs.find((s) => s.id === selection?.id);
      if (stair) onInspect?.(['stair:' + stair.id], stair.rotationDeg + 180);
    } else if (selection?.kind === 'furniture') {
      const ids = selectedIds(selection);
      const first = plan.furniture.find((i) => i.id === selection?.id);
      onInspect?.(
        ids.map((id) => 'furniture:' + id),
        first?.rotationDeg ?? 0,
      );
    }
  });
  let kitchenDimensions = defaultKitchen;
  let kitchenKind = 'set-i',
    gardenKind = 'tree';
  let inspectorKey = '';
  const count = get('count');
  const guide = get('guide');
  const scaleBar = get('scale');
  const zoomLabel = get('zoom');
  const file = get<HTMLInputElement>('file');
  const toolButtons = [
    ...root.querySelectorAll<HTMLButtonElement>('[data-tool]'),
  ];
  const toolEntries = Object.entries(tools) as [Tool, (typeof tools)[Tool]][];
  const svg = svgElement('svg', { class: 'editor-svg', 'aria-hidden': 'true' });
  const world = svgElement('g');
  const shapes = svgElement('g');
  const overlay = svgElement('g');
  world.append(shapes, overlay);
  svg.append(world);
  surface.append(svg);

  let levelId = store.house.levels[0]?.id ?? '';
  let plan = levelPlan(store.house, levelId);
  let planFrame = planBounds(store.house, levelId, true);
  let layers: ReturnType<typeof drawPlan>;
  let selection: Selection | undefined;
  let clipboard: FurnitureItem[] = [];
  let cut = false;
  const pasteCounts = new Map<string, number>();
  let tool: Tool = 'select';
  let siteMode: SiteMode = 'front';
  let stairPivot: StairPivot = 'center';
  let start: Point2D | undefined;
  let pointer: Point2D | undefined;
  let message = '';
  let scale = BASE_SCALE;
  let origin: Point2D = [0, 0];
  let size: Point2D = [0, 0];
  let needsFit = true;
  let fitted = true;
  let pendingTouch: number | undefined;
  let space = false;
  let shiftDown = false;
  let showDimensions = true;
  let orthoLock = false;
  let showUnderlay = false;
  let measureEnd: Point2D | undefined;
  const trace = mountTraceImage(
    traceButton,
    traceFile,
    traceBar,
    () => planBounds(store.house, levelId, true),
    drawScene,
    notify,
  );
  let pan: { pointerId: number; at: Point2D; origin: Point2D } | undefined;
  let moveScope: MoveScope | undefined;
  let boxDrag:
    | {
        kind: 'marquee' | 'move';
        pointerId: number;
        startWorld: Point2D;
        startScreen: Point2D;
        end?: Point2D;
        offset?: Point2D;
      }
    | undefined;
  let drag:
    | {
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
      }
    | undefined;
  let defaults: EditorDefaults = {
    wallThickness: 0.2,
    wallMaterial: 'gach',
    floorMaterial: 'gach',
    stairStyle: 'straight',
    furnitureKind: 'sofa',
  };

  const toWorld = ([x, y]: Point2D): Point2D => [
    (x - origin[0]) / scale,
    (y - origin[1]) / scale,
  ];

  function localPoint(event: MouseEvent): Point2D {
    const rect = surface.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }

  function chooseTool(next: Tool): void {
    moveScope = undefined;
    multi = false;
    tool = next;
    pendingTouch = undefined;
    toolOptions.scrollLeft = 0;
    if (next === 'site') siteMode = 'front';
    if (
      next === 'garden' ||
      next === 'kitchen' ||
      next === 'site' ||
      (selection?.kind === 'site' && next !== 'select')
    )
      selection = undefined;
    start = undefined;
    measureEnd = undefined;
    pointer = undefined;
    message = '';
    render();
  }

  function underlayPlan(): ReturnType<typeof levelPlan> | undefined {
    if (!showUnderlay || !levelId) return undefined;
    const active = store.house.levels.find(({ id }) => id === levelId);
    if (!active) return undefined;
    const lower = [...store.house.levels]
      .filter((level) => level.elevation < active.elevation)
      .sort((a, b) => b.elevation - a.elevation)[0];
    return lower ? levelPlan(store.house, lower.id) : undefined;
  }

  function snapWallCandidates(): Wall[] {
    const lower = underlayPlan();
    return lower ? [...plan.walls, ...lower.walls] : plan.walls;
  }

  function planDrawOptions(): DrawPlanOptions {
    const underlay = underlayPlan();
    return {
      showDimensions,
      compact: mobile.layout.matches,
      ...(underlay ? { underlay } : {}),
      traceImage: trace.image,
    };
  }

  function wallSnapPoint(rawPoint: Point2D, anchor?: Point2D) {
    const walls = snapWallCandidates();
    let point = snapPoint(rawPoint, walls, 11 / scale, gridStep);
    if (anchor && (orthoLock || shiftDown)) {
      point = constrainAngle(anchor, point, 45, gridStep);
    }
    const { snapped, guides } = alignmentGuides(point, walls, 7 / scale);
    return { point: snapped, guides };
  }

  function placementKind() {
    return tool === 'kitchen'
      ? kitchenKind
      : tool === 'garden'
        ? gardenKind
        : tool === 'person'
          ? 'person'
          : defaults.furnitureKind;
  }
  function placement(point: Point2D) {
    const kind = placementKind();
    return kitchenSets.some((set) => set.kind === kind)
      ? kitchenLayout(store.house, levelId, kind, point, kitchenDimensions)
      : [newFurniture(store.house, levelId, kind, point)];
  }
  function sitePoint(point: Point2D): Point2D {
    const snapped: Point2D = [
      roundToGrid(point[0], gridStep),
      roundToGrid(point[1], gridStep),
    ];
    return start && (shiftDown || orthoLock)
      ? constrainAngle(start, snapped, 45, gridStep)
      : snapped;
  }
  function renderToolOptions(): void {
    if (tool === 'site' && levelId) {
      toolOptions.hidden = false;
      const modes = [
        ['front', 'Đường trước nhà'],
        ['road', 'Vẽ đường'],
        ['yard', 'Vẽ nền sân'],
        ['ramp', 'Vẽ dốc'],
      ] as const;
      toolOptions.replaceChildren(
        ...modes.map(([mode, title]) => {
          const button = createActionButton(title, 'editor-pill', () => {
            siteMode = mode;
            selection = start = pointer = undefined;
            message = '';
            render();
            surface.focus({ preventScroll: true });
          });
          button.setAttribute('aria-pressed', String(mode === siteMode));
          return button;
        }),
      );
      const help = document.createElement('span');
      help.className = 'editor-subbar-label';
      help.textContent =
        siteMode === 'front'
          ? 'Chỉnh cao độ tại Thuộc tính'
          : 'Bấm hai điểm trên đường tim · Shift gióng góc';
      toolOptions.append(help);
      return;
    }
    if (
      !levelId ||
      !['stair', 'furniture', 'kitchen', 'garden'].includes(tool)
    ) {
      toolOptions.hidden = true;
      toolOptions.replaceChildren();
      return;
    }
    toolOptions.hidden = false;
    const label = document.createElement('span');
    label.className = 'editor-subbar-label';
    const pills: HTMLElement[] = [label];
    if (tool === 'stair') {
      label.textContent = 'Kiểu cầu thang:';
      for (const { value, label: text } of STAIR_STYLES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'editor-pill';
        btn.textContent = text;
        btn.setAttribute('aria-pressed', String(defaults.stairStyle === value));
        btn.addEventListener('click', () => {
          defaults = { ...defaults, stairStyle: value };
          renderToolOptions();
          drawOverlay();
        });
        pills.push(btn);
      }
    } else {
      label.textContent =
        tool === 'kitchen'
          ? 'Nhà bếp'
          : tool === 'garden'
            ? 'Sân vườn'
            : 'Đồ nội thất';
      const category =
        tool === 'kitchen' || tool === 'garden' ? tool : undefined;
      const catalogue = FURNITURE_PRESETS.filter(
        (p) => p.kind !== 'person' && p.category === category,
      );
      for (const { kind, label: text } of tool === 'kitchen'
        ? [...kitchenSets, ...catalogue]
        : catalogue) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'editor-pill';
        btn.textContent = text;
        btn.setAttribute('aria-pressed', String(placementKind() === kind));
        btn.addEventListener('click', () => {
          if (tool === 'kitchen') kitchenKind = kind;
          else if (tool === 'garden') gardenKind = kind;
          else defaults = { ...defaults, furnitureKind: kind };
          if (tool === 'kitchen') {
            render();
            return;
          }
          renderToolOptions();
          drawOverlay();
        });
        pills.push(btn);
      }
    }
    toolOptions.replaceChildren(...pills);
  }

  // Move the existing SVG layers while dragging. Rebuild geometry and store
  // a single history entry on release. A trace image stays fixed for alignment.
  function previewShift() {
    if (!boxDrag?.offset) return;
    const transform = 'translate(' + boxDrag.offset.join(' ') + ')';
    layers.content.setAttribute('transform', transform);
    if (moveScope === 'house')
      layers.underlayLayer.setAttribute('transform', transform);
  }

  function selectedStair() {
    if (tool !== 'select' || selection?.kind !== 'stairs') return;
    return plan.stairs.find((s) => s.id === selection?.id);
  }
  function rotationHit(point: Point2D, touch = false) {
    const stair = selectedStair();
    if (!stair) return;
    const [x, y] = rotationHandle(stair, scale);
    if (Math.hypot(point[0] - x, point[1] - y) * scale <= (touch ? 22 : 16))
      return stair;
  }
  function drawOverlay(): void {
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
      const area = planFrame;
      if (!area) return;
      const [dx, dy] = boxDrag?.offset ?? [0, 0];
      const pad = 6 / scale;
      const x = area.left + dx - pad,
        y = area.top + dy - pad;
      const mid = x + area.width / 2 + pad;
      overlay.append(
        svgElement('rect', {
          class: 'plan-move-frame',
          x,
          y,
          width: area.width + 2 * pad,
          height: area.height + 2 * pad,
          rx: 4 / scale,
        }),
      );
      const title =
        moveScope === 'house'
          ? 'Cả nhà · ' + store.house.levels.length + ' tầng'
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
      const stair = selectedStair();
      if (stair) {
        const current =
          drag?.draft?.stairs.find((s) => s.id === stair.id) ?? stair;
        const rotating = drag?.kind === 'stair-turn';
        drawStairHandle(
          overlay,
          current,
          drag?.kind === 'stair-turn'
            ? drag.originPos
            : stairPivotPoint(current, stairPivot, plan.levels),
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
          makeStrip(store.house, levelId, siteMode, start, point),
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
          ? snapPoint(pointer, snapWallCandidates(), 11 / scale, gridStep)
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
    const snapWalls = snapWallCandidates();
    if (tool === 'box') {
      const point = snapPoint(pointer, snapWalls, 11 / scale, gridStep);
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
      const point = snapPoint(pointer, snapWalls, 11 / scale, gridStep);
      const preview = newStair(store.house, levelId, point, {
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
      const point = snapPoint(pointer, snapWalls, 11 / scale, gridStep);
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

  function updateTransform(): void {
    const grid = scale * (scale < 8 ? 10 : 1);
    surface.style.setProperty('--grid-size', `${grid}px`);
    surface.style.setProperty(
      '--fine-grid-size',
      `${scale * gridStep >= 4 ? scale * gridStep : grid / (scale >= 50 ? 10 : 2)}px`,
    );
    surface.style.setProperty('--grid-x', `${origin[0]}px`);
    surface.style.setProperty('--grid-y', `${origin[1]}px`);
    world.setAttribute(
      'transform',
      `translate(${origin.join(' ')}) scale(${scale})`,
    );
  }

  function drawScene(houseOverride?: HouseFile): void {
    updateTransform();
    const activePlan = houseOverride ? levelPlan(houseOverride, levelId) : plan;
    const wallHint =
      pointer && (tool === 'door' || tool === 'window')
        ? wallAt(activePlan.walls, pointer, 1 / scale)?.wall.id
        : undefined;
    layers = drawPlan(
      shapes,
      activePlan,
      1 / scale,
      selection,
      wallHint,
      planDrawOptions(),
    );
    previewShift();
    drawOverlay();
    const ruler =
      [1000, 100, 10, 5, 2, 1, 0.5, 0.2, 0.1].find(
        (value) => value * scale <= 85,
      ) ?? 0.1;
    scaleBar.style.width = `${ruler * scale}px`;
    scaleBar.textContent = formatMeters(ruler);
    zoomLabel.textContent = `${Math.round((scale / BASE_SCALE) * 100) || '‹1'}%`;
  }

  function updateHint(): void {
    if (mobile.layout.matches && levelId && !message) {
      if (moveScope)
        hint.textContent = 'Kéo trong khung để di chuyển mặt bằng.';
      else if (selectedStair())
        hint.textContent = 'Kéo nút ↻ để xoay cầu thang.';
      else if (tool === 'select')
        hint.textContent = selection
          ? 'Chọn Thuộc tính để chỉnh chi tiết.'
          : 'Kéo vùng trống để dịch · Chụm để thu phóng';
      else if (tool === 'kitchen')
        hint.textContent = 'Chọn mẫu, chỉnh Thuộc tính rồi chạm để đặt bếp.';
      else if (tool === 'site')
        hint.textContent =
          siteMode === 'front'
            ? 'Mở Thuộc tính để thiết kế đường và sân.'
            : 'Chạm hai điểm để vẽ đường tim.';
      else if (tool === 'wall')
        hint.textContent = start
          ? 'Chạm điểm cuối của tường.'
          : 'Chạm điểm đầu của tường · Tùy chọn để gióng góc';
      else if (tool === 'box' && start)
        hint.textContent = 'Chạm góc đối diện để tạo phòng.';
      else if (tool === 'measure' && start && !measureEnd)
        hint.textContent = 'Chạm điểm thứ hai để đo.';
      else hint.textContent = tools[tool].hint;
      return;
    }
    hint.textContent =
      message ||
      (moveScope
        ? 'Kéo trong khung để di chuyển · Alt bỏ bắt lưới · Esc bỏ chọn · Ctrl+Z hoàn tác'
        : '') ||
      (selectedStair()
        ? 'Kéo nút ↻ để xoay · Shift theo nấc 15° · Esc hủy · Ctrl+Z hoàn tác'
        : '') ||
      (!levelId
        ? 'Tệp này không có tầng. Hãy tải nhà mẫu hoặc nhập tệp có tầng.'
        : start && tool === 'wall'
          ? 'Bấm để đặt điểm cuối (giữ Shift khóa góc 45°/90°). Nhấn Esc để hủy.'
          : start && tool === 'box'
            ? 'Bấm góc đối diện để tạo phòng. Nhấn Esc để hủy.'
            : start && tool === 'measure' && !measureEnd
              ? 'Bấm điểm thứ hai để ghim thước đo. Nhấn Esc để hủy.'
              : tools[tool].hint);
  }

  function updateCursor(): void {
    const area = moveScope && planFrame;
    if (
      drag?.kind === 'stair-turn' ||
      (!space && !pan && !drag && pointer && rotationHit(pointer))
    ) {
      surface.dataset.cursor = drag ? 'grabbing' : 'grab';
      return;
    }
    surface.dataset.cursor = pan
      ? 'grabbing'
      : boxDrag?.kind === 'marquee' && boxDrag.end
        ? 'marquee'
        : !space &&
            (drag?.active ||
              boxDrag?.kind === 'move' ||
              (area && pointer && inside(area, pointer, 6 / scale)))
          ? 'move'
          : space
            ? 'grab'
            : tool;
  }

  function selectModel(scope?: MoveScope) {
    moveScope = scope;
    selection = undefined;
    start = measureEnd = pointer = undefined;
    multi = false;
    tool = 'select';
    message = '';
    render();
    surface.focus({ preventScroll: true });
  }
  function render(): void {
    const frame = planFrame;
    if (selection || tool !== 'select' || !frame) moveScope = undefined;
    mobile.update(tool, Boolean(selection || moveScope || multi));
    selectAllButton.disabled = !frame;
    selectAllButton.setAttribute('aria-pressed', String(moveScope === 'house'));
    for (const button of toolButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
      button.disabled = !levelId;
    }
    undoButton.disabled = !store.canUndo;
    redoButton.disabled = !store.canRedo;
    save.dataset.state = store.saveStatus;
    save.textContent = {
      idle: 'Tự động lưu trên trình duyệt',
      saved: 'Đã lưu trên trình duyệt',
      failed: 'Không thể tự lưu · Hãy xuất JSON',
      conflict: 'Tab khác đã lưu · Hãy lưu bản riêng trong Dự án',
    }[store.saveStatus];
    dimsButton.setAttribute('aria-pressed', String(showDimensions));
    orthoButton.setAttribute('aria-pressed', String(orthoLock || shiftDown));
    underlayButton.setAttribute('aria-pressed', String(showUnderlay));
    copyLevelButton.disabled = !levelId;
    const activeLevel = store.house.levels.find(({ id }) => id === levelId);
    levelMeta.textContent = activeLevel
      ? `Cao ${formatMeters(activeLevel.height)} · Sàn ${formatMeters(activeLevel.elevation)}`
      : '';
    const groundColor = store.house.meta.groundColor;
    if (groundColor) {
      surface.style.setProperty(
        '--editor-surface',
        `color-mix(in srgb, ${groundColor} 14%, #fcfdfa)`,
      );
    } else {
      surface.style.removeProperty('--editor-surface');
    }
    guide.hidden =
      !levelId ||
      tool !== 'select' ||
      Boolean(
        plan.walls.length ||
        plan.site.length ||
        plan.rooms.length ||
        plan.stairs.length ||
        plan.furniture.length,
      );
    count.textContent = `${plan.walls.length} tường · ${plan.openings.length} ô cửa · ${plan.rooms.length} phòng · ${plan.stairs.length} cầu thang · ${plan.furniture.length} nội thất`;
    renderClipboard();
    renderToolOptions();
    const key = JSON.stringify([
      tool,
      siteMode,
      kitchenKind,
      moveScope,
      selection?.kind,
      selection?.id,
      levelId,
    ]);
    if (key !== inspectorKey) {
      inspectorKey = key;
      mobile.properties.body.scrollTop = 0;
      if (inspector.parentElement) inspector.parentElement.scrollTop = 0;
    }
    const options = [
      new Option(
        multi
          ? 'Thêm / bỏ món (' + selectedIds(selection).length + ' đã chọn)'
          : 'Đồ vật & cầu thang (' +
              (plan.furniture.length + plan.stairs.length) +
              ')',
        '',
      ),
    ];
    for (const stair of plan.stairs)
      options.push(new Option('Cầu thang · ' + stair.id, 'stairs:' + stair.id));
    const chosen = new Set(selectedIds(selection));
    for (const [i, item] of plan.furniture.entries())
      options.push(
        new Option(
          (multi && chosen.has(item.id) ? '✓ ' : '') +
            (i + 1) +
            '. ' +
            (item.name ?? furniturePreset(item.kind).label) +
            ' · ' +
            (item.elevation ?? 0) +
            ' m',
          'furniture:' + item.id,
        ),
      );
    for (const item of plan.site)
      options.push(new Option(siteCaption(item), 'site:' + item.id));
    objects.replaceChildren(...options);
    objects.hidden = options.length === 1 || tool === 'site';
    isolate.hidden =
      selection?.kind !== 'stairs' && selection?.kind !== 'furniture';
    if (
      selection?.kind === 'stairs' ||
      (!multi && selection?.kind === 'furniture' && !selection.others?.length)
    )
      objects.value = selection.kind + ':' + selection.id;
    if (selection?.kind === 'site') objects.value = 'site:' + selection.id;
    if (activeLevel && (tool === 'site' || selection?.kind === 'site')) {
      const selected =
        selection?.kind === 'site'
          ? plan.site.find((s) => s.id === selection?.id)
          : undefined;
      sitePanel(
        inspector,
        store.house,
        activeLevel,
        siteMode,
        selected,
        (next, id, refit) => {
          const previous = selection;
          const oldTool = tool;
          selection = id ? { kind: 'site', id } : undefined;
          tool = 'select';
          const before = store.house;
          if (!store.commit(next)) {
            selection = previous;
            tool = oldTool;
            notify(store.lastError || 'Không thể cập nhật đường và nền.');
            return false;
          }
          if (before === store.house) refreshPlan();
          if (refit) fit();
          notify(
            id
              ? 'Đã cập nhật đường và nền. Chọn Xem 3D để kiểm tra độ chênh.'
              : 'Đã xóa. Ctrl+Z để hoàn tác.',
          );
          return true;
        },
      );
    } else if (moveScope && activeLevel && frame) {
      const scope = moveScope;
      showMovePanel(
        inspector,
        scope,
        activeLevel.name,
        store.house.levels.length,
        frame,
        selectModel,
        (offset) => store.commit(movePlan(store.house, levelId, scope, offset)),
      );
    } else
      renderInspector(
        inspector,
        store.house,
        selection,
        (house) => store.commit(house),
        {
          levelId,
          defaults,
          stairPivot,
          setStairPivot: (next) => {
            stairPivot = next;
            drawOverlay();
          },
          garden: tool === 'garden',
          kitchen:
            tool === 'kitchen'
              ? kitchenForm(kitchenKind, kitchenDimensions, (dims) => {
                  kitchenDimensions = dims;
                  drawOverlay();
                  notify(
                    'Mẫu ' + dims.width + ' m · Bấm trên mặt bằng để đặt bếp.',
                  );
                })
              : undefined,
          selectGroup: (ids) => {
            selection = furnitureSelection(ids);
            chooseTool('select');
            surface.focus({ preventScroll: true });
          },
          onAttach: (where) => {
            if (selection?.kind !== 'furniture') return;
            const item = plan.furniture.find((i) => i.id === selection?.id);
            if (!item) return;
            const result = attachFurniture(store.house, item, where);
            if (result) edit(result.house, result.selection);
          },
          onChangeDefaults: (next) => {
            defaults = next;
            render();
          },
          onDeleteSelection: () => {
            if (selection) edit(removeSelection(store.house, selection));
          },
          onDuplicateSelection: () => {
            if (!selection) return;
            const dup = duplicateSelection(store.house, selection);
            if (dup) edit(dup.house, dup.selection);
            else notify('Không đủ chỗ để nhân bản đối tượng này.');
          },
          onSplitWall: (wallId) => {
            const res = splitWall(store.house, wallId);
            if (res) {
              edit(res.house, { kind: 'walls', id: res.wallIds[0] });
              notify('Đã chia đôi đoạn tường.');
            } else {
              notify('Không thể chia đôi tường tại vị trí các ô cửa.');
            }
          },
          onRemoveLevel: (targetId) => {
            if (store.house.levels.length <= 1) return;
            selection = undefined;
            edit(removeLevel(store.house, targetId));
          },
          onDuplicateLevel: (sourceId) => {
            const res = duplicateLevel(store.house, sourceId);
            if (!res) return;
            const prevLevel = levelId;
            const prevSel = selection;
            levelId = res.level.id;
            selection = undefined;
            if (store.commit(res.house)) {
              fit();
              notify(`Đã nhân bản thành ${res.level.name}.`);
            } else {
              levelId = prevLevel;
              selection = prevSel;
              notify('Không thể nhân bản tầng.');
            }
          },
        },
      );
    updateHint();
    updateCursor();
    drawScene();
  }

  function fit(): void {
    const [width, height] = size;
    if (!width || !height) {
      needsFit = true;
      return;
    }
    needsFit = false;
    fitted = true;
    const margin = mobile.layout.matches ? 0.89 : 0.78;
    const bounds = planBounds(store.house, levelId, true);
    if (bounds) {
      scale = Math.max(
        Number.MIN_VALUE,
        Math.min(
          (width * margin) / Math.max(bounds.width, 0.1),
          (height * margin) / Math.max(bounds.height, 0.1),
          BASE_SCALE * 2,
        ),
      );
      origin = [
        width / 2 - (bounds.left + bounds.width / 2) * scale,
        height / 2 - (bounds.top + bounds.height / 2) * scale,
      ];
    } else {
      scale = BASE_SCALE;
      origin = [
        Math.round((width * 0.2) / scale) * scale,
        Math.round((height * 0.25) / scale) * scale,
      ];
    }
    pointer = undefined;
    drawScene();
  }

  function zoom(
    factor: number,
    at: Point2D = [size[0] / 2, size[1] / 2],
  ): void {
    const [x, y] = toWorld(at);
    const next = Math.max(Math.min(0.02, scale), Math.min(900, scale * factor));
    if (next === scale) return;
    fitted = false;
    scale = next;
    origin = [at[0] - x * scale, at[1] - y * scale];
    drawScene();
  }

  function readStore(refit = false): void {
    const active = store.house.levels.find(({ id }) => id === levelId);
    if (refit || !active) {
      moveScope = undefined;
      levelId = store.house.levels[0]?.id ?? '';
      selection = undefined;
      refit = true;
    }
    const options = store.house.levels.map(
      ({ id, name }) => new Option(name, id),
    );
    levelPicker.replaceChildren(
      ...(options.length ? options : [new Option('Không có tầng', '')]),
    );
    levelPicker.value = levelId;
    levelPicker.disabled = options.length === 0;
    refreshPlan();
    if (refit) fit();
    onLevelChange(levelId);
  }

  function refreshPlan(): void {
    plan = levelPlan(store.house, levelId);
    planFrame = planBounds(store.house, levelId, true);
    if (selection?.kind === 'furniture') {
      const active = new Set(plan.furniture.map((item) => item.id));
      selection = furnitureSelection(
        selectedIds(selection).filter((id) => active.has(id)),
      );
    }
    if (
      selection &&
      !plan[selection.kind].some(({ id }) => id === selection?.id)
    ) {
      selection = undefined;
    }
    render();
  }

  function targetAt(point: Point2D): Selection | undefined {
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

  function notify(text: string): void {
    message = text;
    updateHint();
  }

  function edit(candidate: HouseFile, nextSelection?: Selection): void {
    const previous = selection;
    const before = store.house;
    selection = nextSelection;
    if (!store.commit(candidate)) {
      selection = previous;
      drawScene();
      notify(
        store.lastError ||
          'Thao tác tạo ra kích thước hoặc hình học không hợp lệ.',
      );
    } else if (store.house === before) {
      refreshPlan();
    }
  }

  function clickPlan(point: Point2D): void {
    const house = store.house;
    if (!levelId) return;
    message = '';
    if (tool === 'site') {
      if (siteMode === 'front') {
        const hit = siteAt(plan.site, point)?.strip;
        if (hit) {
          selection = { kind: 'site', id: hit.id };
          chooseTool('select');
        } else
          notify(
            'Nhập thông số trong Thuộc tính hoặc chọn Vẽ đường, Vẽ nền sân, Vẽ dốc.',
          );
        return;
      }
      const snapped = sitePoint(point);
      if (!start) {
        start = snapped;
        notify('Chọn điểm B để hoàn tất.');
        drawOverlay();
        return;
      }
      if (pointsCoincide(start, snapped)) {
        notify('Chọn hai điểm khác nhau.');
        return;
      }
      const item = makeStrip(house, levelId, siteMode, start, snapped);
      start = undefined;
      tool = 'select';
      edit(
        { ...house, site: [...(house.site ?? []), item] },
        { kind: 'site', id: item.id },
      );
      if (store.house === house) {
        tool = 'site';
        render();
      } else fit();
      return;
    }
    if (tool === 'wall') {
      const { point: pointOnGrid } = wallSnapPoint(point, start);
      if (!start) {
        start = pointOnGrid;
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
      const next = changeWalls(
        house,
        [...house.walls, wall],
        levelId,
        defaults,
      );
      if (next.walls.length === house.walls.length) {
        notify('Đoạn tường này đã tồn tại.');
        return;
      }
      start = undefined;
      edit(next, {
        kind: 'walls',
        id: wall.id,
      });
      return;
    }

    if (tool === 'box') {
      const snapped = snapPoint(
        point,
        snapWallCandidates(),
        11 / scale,
        gridStep,
      );
      if (!start) {
        start = snapped;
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
      start = undefined;
      edit(
        created.house,
        created.roomId ? { kind: 'rooms', id: created.roomId } : undefined,
      );
      return;
    }

    if (tool === 'measure') {
      const snapped = snapPoint(
        point,
        snapWallCandidates(),
        11 / scale,
        gridStep,
      );
      if (!start || measureEnd) {
        start = snapped;
        measureEnd = undefined;
        updateHint();
        drawOverlay();
        return;
      }
      if (pointsCoincide(start, snapped)) {
        notify('Chọn điểm thứ hai khác điểm đầu.');
        return;
      }
      measureEnd = snapped;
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
      const opening = newOpening(house, hit.wall, tool, hit.offset);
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
        selection = { kind: 'rooms', id: existing.id };
        render();
        return;
      }
      const detected = smallestRoomAt(roomFaces(plan.walls), point);
      if (!detected) {
        notify('Điểm này chưa nằm trong một vùng tường khép kín.');
        return;
      }
      const room = newRoom(house.rooms, levelId, detected.polygon, defaults);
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
      const snapped = snapPoint(
        point,
        snapWallCandidates(),
        11 / scale,
        gridStep,
      );
      const stair = newStair(house, levelId, snapped, {
        style: defaults.stairStyle,
        ...(defaults.stairColor ? { color: defaults.stairColor } : {}),
      });
      if (!stair) {
        notify('Không thể đặt cầu thang trên tầng này.');
        return;
      }
      tool = 'select';
      edit(
        { ...house, stairs: [...house.stairs, stair] },
        { kind: 'stairs', id: stair.id },
      );
      return;
    }

    if (
      tool === 'furniture' ||
      tool === 'person' ||
      tool === 'garden' ||
      tool === 'kitchen'
    ) {
      const snapped = snapPoint(
        point,
        snapWallCandidates(),
        11 / scale,
        gridStep,
      );
      const result = pasteFurniture(house, levelId, placement(snapped), 0);
      if (result) {
        tool = 'select';
        edit(result.house, result.selection);
      }
      return;
    }

    const target = targetAt(point);
    if (tool === 'delete' && target) edit(removeSelection(house, target));
    else {
      selection = target;
      render();
    }
  }

  let pinchFrame = 0;
  bindPinch(
    surface,
    localPoint,
    () => {
      pendingTouch = undefined;
      boxDrag = undefined;
      drag = undefined;
      pan = undefined;
      pointer = undefined;
      updateHint();
      updateCursor();
      drawScene();
    },
    (previous, next) => {
      fitted = false;
      ({ scale, origin } = pinchView({ scale, origin }, previous, next));
      // Move the SVG immediately. Refresh dimension text and line widths once per frame.
      updateTransform();
      if (!pinchFrame)
        pinchFrame = requestAnimationFrame(() => {
          pinchFrame = 0;
          drawScene();
        });
    },
  );
  surface.addEventListener('contextmenu', (event) => event.preventDefault());
  surface.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' && !event.isPrimary) return;
    if (event.button > 2 || pan || drag || boxDrag) return;
    event.preventDefault();
    surface.focus({ preventScroll: true });
    const at = localPoint(event);
    if (event.button !== 0 || space) {
      surface.setPointerCapture(event.pointerId);
      pan = { pointerId: event.pointerId, at, origin };
      pointer = undefined;
      updateCursor();
      drawScene();
      return;
    }
    pointer = toWorld(at);
    // A second finger may turn a tap into a pinch. Never edit the house before release.
    if (event.pointerType === 'touch' && tool !== 'select') {
      pendingTouch = event.pointerId;
      drawOverlay();
      return;
    }
    if (tool === 'select' && levelId) {
      const area = moveScope && planFrame;
      if (area && inside(area, pointer, 6 / scale)) {
        surface.setPointerCapture(event.pointerId);
        boxDrag = {
          kind: 'move',
          pointerId: event.pointerId,
          startWorld: pointer,
          startScreen: at,
        };
        updateCursor();
        return;
      }
      const rotating = rotationHit(pointer, event.pointerType === 'touch');
      if (rotating) {
        surface.setPointerCapture(event.pointerId);
        message = '';
        drag = {
          kind: 'stair-turn',
          pointerId: event.pointerId,
          active: false,
          id: rotating.id,
          startScreen: at,
          startWorld: pointer,
          originPos: stairPivotPoint(rotating, stairPivot, plan.levels),
        };
        updateCursor();
        drawOverlay();
        return;
      }
      if (selection?.kind === 'walls') {
        const wall = plan.walls.find(({ id }) => id === selection?.id);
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
      const target = targetAt(pointer);
      if (target?.kind !== 'furniture') multi = false;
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
      moveScope = undefined;
      if (!target && event.pointerType === 'touch') {
        surface.setPointerCapture(event.pointerId);
        pan = { pointerId: event.pointerId, at, origin };
      }
      const ids = selectedIds(selection);
      if (target?.kind === 'furniture' && (event.shiftKey || multi)) {
        toggleFurniture(target.id);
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
          selection = target;
        message = '';
        render();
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
                  plan.openings.find(({ id }) => id === target.id)?.offset ?? 0,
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
    clickPlan(pointer);
  });
  function turnStair(event: PointerEvent) {
    const stair = selectedStair();
    if (!stair || drag?.kind !== 'stair-turn') return;
    const at = localPoint(event);
    if (
      !drag.active &&
      Math.hypot(at[0] - drag.startScreen[0], at[1] - drag.startScreen[1]) < 3
    )
      return;
    drag.active = true;
    pointer = toWorld(at);
    const angle = draggedAngle(
      stair.rotationDeg,
      drag.originPos,
      drag.startWorld,
      pointer,
      event.shiftKey ? 15 : orthoLock ? 45 : 0.1,
    );
    const rotated = rotateStair(stair, angle, drag.originPos);
    drag.draft = {
      ...store.house,
      stairs: store.house.stairs.map((s) => (s.id === stair.id ? rotated : s)),
    };
    hint.textContent =
      'Góc xoay ' +
      angle.toLocaleString('vi-VN') +
      (mobile.layout.matches
        ? '°'
        : '° · Giữ Shift để xoay từng 15° · Esc hủy');
    drawScene(drag.draft);
  }
  surface.addEventListener('pointermove', (event) => {
    const at = localPoint(event);
    if (pan?.pointerId === event.pointerId) {
      fitted = false;
      origin = [
        pan.origin[0] + at[0] - pan.at[0],
        pan.origin[1] + at[1] - pan.at[1],
      ];
      updateTransform();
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
        Math.hypot(at[0] - drag.startScreen[0], at[1] - drag.startScreen[1]) < 4
      ) {
        return;
      }
      drag.active = true;
      updateCursor();
      const worldPoint = toWorld(at);
      if (drag.kind === 'wall-end' && drag.which) {
        const wall = plan.walls.find(({ id }) => id === drag?.id);
        const anchor = wall?.[drag.which === 'start' ? 'end' : 'start'];
        const otherWalls = snapWallCandidates().filter(
          ({ id }) => id !== drag?.id,
        );
        let snapped = snapPoint(worldPoint, otherWalls, 11 / scale, gridStep);
        if (anchor && (orthoLock || shiftDown)) {
          snapped = constrainAngle(anchor, snapped, 45, gridStep);
        }
        drag.draft = moveWallEndpoint(
          store.house,
          drag.id,
          drag.which,
          snapped,
          true,
        );
        const moved = drag.draft.walls.find(({ id }) => id === drag?.id);
        if (moved) {
          hint.textContent = `Đang kéo đầu tường · Dài ${formatMeters(wallLength(moved))}`;
        }
      } else if (drag.kind === 'site') {
        const strip = plan.site.find((s) => s.id === drag?.id);
        if (strip) {
          const step = event.altKey ? 0.001 : gridStep;
          const delta: Point2D = [
            roundToGrid(worldPoint[0] - drag.startWorld[0], step),
            roundToGrid(worldPoint[1] - drag.startWorld[1], step),
          ];
          drag.draft = shiftStrip(store.house, strip, delta);
          hint.textContent =
            'Dịch ' +
            (strip.frontage ? 'cả bộ đường và nền' : siteCaption(strip)) +
            ' · ' +
            delta.map(formatMeters).join(' / ');
        }
      } else if (drag.kind === 'walls') {
        const dx = roundToGrid(worldPoint[0] - drag.startWorld[0], gridStep);
        const dy = roundToGrid(worldPoint[1] - drag.startWorld[1], gridStep);
        drag.draft = moveWall(store.house, drag.id, [dx, dy]);
        hint.textContent =
          'Dịch tường · ΔX ' + formatMeters(dx) + ' · ΔY ' + formatMeters(dy);
      } else if (drag.kind === 'furniture') {
        const dx = worldPoint[0] - drag.startWorld[0];
        const dy = worldPoint[1] - drag.startWorld[1];
        const nx = roundToGrid(drag.originPos[0] + dx, gridStep);
        const ny = roundToGrid(drag.originPos[1] + dy, gridStep);
        if (selection?.kind === 'furniture') {
          drag.draft = translateFurniture(store.house, selection, [
            nx - drag.originPos[0],
            ny - drag.originPos[1],
          ]);
        }
        hint.textContent = `Đang di chuyển tới (${formatMeters(nx)}, ${formatMeters(ny)})`;
      } else if (drag.kind === 'stairs') {
        const dx = worldPoint[0] - drag.startWorld[0];
        const dy = worldPoint[1] - drag.startWorld[1];
        const nx = roundToGrid(drag.originPos[0] + dx, gridStep);
        const ny = roundToGrid(drag.originPos[1] + dy, gridStep);
        drag.draft = {
          ...store.house,
          stairs: store.house.stairs.map((item) =>
            item.id === drag?.id ? { ...item, position: [nx, ny] } : item,
          ),
        };
        hint.textContent = `Đang di chuyển cầu thang tới (${formatMeters(nx)}, ${formatMeters(ny)})`;
      } else if (drag.kind === 'openings') {
        const opening = store.house.openings.find(({ id }) => id === drag?.id);
        const wall = opening
          ? store.house.walls.find(({ id }) => id === opening.wallId)
          : undefined;
        if (wall) {
          const { offset } = projectOntoWall(worldPoint, wall);
          drag.draft = moveOpeningOnWall(store.house, drag.id, offset);
          const moved = drag.draft.openings.find(({ id }) => id === drag?.id);
          if (moved) {
            hint.textContent = `Cách đầu tường ${formatMeters(moved.offset)}`;
          }
        }
      }
      if (drag.draft) drawScene(drag.draft);
      return;
    }
    pointer = toWorld(at);
    if (moveScope || selectedStair()) {
      updateCursor();
      return;
    }
    if (tool === 'door' || tool === 'window') drawScene();
    else drawOverlay();
  });
  function updateBoxDrag(at: Point2D, free: boolean) {
    if (!boxDrag) return;
    const { startScreen, startWorld, kind } = boxDrag;
    if (
      !boxDrag.end &&
      Math.hypot(at[0] - startScreen[0], at[1] - startScreen[1]) < 4
    )
      return;
    const end = toWorld(at);
    pointer = boxDrag.end = end;
    updateCursor();
    if (kind === 'marquee') {
      const area = regionBetween(startWorld, end);
      hint.textContent =
        'Khoanh chọn · ' +
        formatMeters(area.width) +
        ' × ' +
        formatMeters(area.height);
      drawOverlay();
    } else if (moveScope) {
      const step = free ? 0.001 : gridStep;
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
      previewShift();
      drawOverlay();
    }
  }
  function finishBoxDrag(event: PointerEvent) {
    if (boxDrag?.pointerId !== event.pointerId) return;
    updateBoxDrag(localPoint(event), event.altKey);
    const { kind, startWorld, end, offset } = boxDrag;
    boxDrag = undefined;
    message = '';
    if (kind === 'move') {
      if (moveScope && offset)
        edit(movePlan(store.house, levelId, moveScope, offset));
      else render();
      return;
    }
    moveScope = undefined;
    if (!end) {
      clickPlan(startWorld);
      return;
    }
    const result = boxSelection(
      store.house,
      levelId,
      regionBetween(startWorld, end),
      2 / scale,
    );
    if (result === 'house') selectModel('house');
    else {
      selection = result;
      render();
      if (!result) notify('Kéo khung bao trọn mặt bằng hoặc bấm Chọn cả nhà.');
    }
  }
  function finishDrag(pointerId: number): void {
    if (drag?.pointerId !== pointerId) return;
    const finished = drag;
    drag = undefined;
    updateCursor();
    if (finished.active && finished.draft) {
      edit(finished.draft, selection);
    } else {
      updateHint();
      drawScene();
    }
  }
  function cancelDrag() {
    pendingTouch = undefined;
    const id = drag?.pointerId ?? boxDrag?.pointerId ?? pan?.pointerId;
    drag = boxDrag = pan = undefined;
    if (id !== undefined && surface.hasPointerCapture(id))
      surface.releasePointerCapture(id);
    updateCursor();
    updateHint();
    drawScene();
  }
  surface.addEventListener('pointercancel', cancelDrag);
  surface.addEventListener('pointerup', (event) => {
    if (pendingTouch === event.pointerId) {
      pendingTouch = undefined;
      clickPlan(toWorld(localPoint(event)));
      return;
    }
    finishBoxDrag(event);
    if (drag?.pointerId === event.pointerId && drag.kind === 'stair-turn')
      turnStair(event);
    finishDrag(event.pointerId);
  });
  surface.addEventListener('lostpointercapture', (event) => {
    if (pendingTouch === event.pointerId) pendingTouch = undefined;
    if (
      boxDrag?.pointerId === event.pointerId ||
      drag?.pointerId === event.pointerId
    )
      cancelDrag();
    if (pan?.pointerId === event.pointerId) pan = undefined;
    updateCursor();
  });
  surface.addEventListener('pointerleave', () => {
    if (drag?.kind === 'stair-turn') return;
    pointer = undefined;
    drawScene();
  });
  surface.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      if (drag || boxDrag || pan) return;
      const at = localPoint(event);
      pointer = toWorld(at);
      const delta = event.deltaY * (event.deltaMode === 0 ? 1 : 16);
      zoom(Math.exp(Math.max(-0.7, Math.min(0.7, -delta * 0.002))), at);
    },
    { passive: false },
  );

  function history(action: 'undo' | 'redo'): void {
    start = undefined;
    message = '';
    store[action]();
    updateHint();
    drawOverlay();
  }

  function copySelected(remove: boolean) {
    if (selection?.kind !== 'furniture') return;
    multi = false;
    const ids = new Set(selectedIds(selection));
    clipboard = plan.furniture.filter((item) => ids.has(item.id));
    cut = remove;
    pasteCounts.clear();
    if (cut) edit(removeSelection(store.house, selection));
    notify(
      (cut ? 'Đã cắt ' : 'Đã sao chép ') +
        clipboard.length +
        ' món. Chọn tầng rồi nhấn Dán hoặc Ctrl+V.',
    );
    renderClipboard();
  }
  function pasteSelected() {
    multi = false;
    const count =
      pasteCounts.get(levelId) ??
      (!cut && clipboard[0]?.levelId === levelId ? 1 : 0);
    const pasted = pasteFurniture(store.house, levelId, clipboard, 0.5 * count);
    if (pasted) {
      pasteCounts.set(levelId, count + 1);
      chooseTool('select');
      edit(pasted.house, pasted.selection);
    }
    surface.focus({ preventScroll: true });
  }
  function renderClipboard() {
    const active = selection?.kind === 'furniture';
    clipboardBar.hidden = !(
      levelId &&
      tool === 'select' &&
      (active || multi || clipboard.length)
    );
    multiButton.hidden = !active && !multi;
    multiButton.setAttribute('aria-pressed', String(multi));
    multiButton.textContent = multi ? 'Chọn xong' : 'Chọn nhiều';
    copyButton.hidden = !active;
    pasteButton.hidden = !clipboard.length;
    pasteButton.textContent = 'Dán (' + clipboard.length + ')';
  }
  multiButton.addEventListener('click', () => {
    multi = !multi;
    render();
    surface.focus({ preventScroll: true });
  });
  copyButton.addEventListener('click', () => copySelected(false));
  pasteButton.addEventListener('click', pasteSelected);
  get('unselect').addEventListener('click', () => {
    selection = undefined;
    multi = false;
    clipboard = [];
    pasteCounts.clear();
    message = '';
    render();
    surface.focus({ preventScroll: true });
  });

  document.addEventListener('keydown', (event) => {
    const panel = root.closest('[role=tabpanel]');
    const target = event.target;
    if (
      (panel instanceof HTMLElement && panel.hidden) ||
      document.querySelector('dialog[open]') ||
      (target instanceof Element && target.closest('#editor-live'))
    )
      return;
    if (
      target instanceof Element &&
      target.closest('input, select, textarea, [contenteditable=true]')
    )
      return;
    const key = event.key.toLowerCase();
    if ((drag || boxDrag || pan) && key !== 'escape') return;
    if (event.key === 'Shift' && !shiftDown) {
      shiftDown = true;
      orthoButton.setAttribute('aria-pressed', 'true');
      drawOverlay();
    }
    if (event.ctrlKey || event.metaKey) {
      if (key === 'a' && !selectAllButton.disabled) {
        event.preventDefault();
        selectModel('house');
      } else if (
        (key === 'c' || key === 'x') &&
        selection?.kind === 'furniture'
      ) {
        event.preventDefault();
        copySelected(key === 'x');
      } else if (key === 'v' && clipboard.length && levelId) {
        event.preventDefault();
        pasteSelected();
      } else if (key === 'z' || key === 'y') {
        event.preventDefault();
        history(key === 'y' || event.shiftKey ? 'redo' : 'undo');
      } else if (key === 'd' && selection) {
        event.preventDefault();
        const dup = duplicateSelection(store.house, selection);
        if (dup) edit(dup.house, dup.selection);
        else notify('Không đủ chỗ để nhân bản đối tượng này.');
      }
      return;
    }
    if (event.altKey) return;
    if ((selection?.kind === 'furniture' || moveScope) && target === surface) {
      const steps: Record<string, Point2D> = {
        arrowleft: [-gridStep, 0],
        arrowright: [gridStep, 0],
        arrowup: [0, -gridStep],
        arrowdown: [0, gridStep],
      };
      const step = steps[key];
      if (step) {
        event.preventDefault();
        if (moveScope) edit(movePlan(store.house, levelId, moveScope, step));
        else if (selection)
          edit(translateFurniture(store.house, selection, step), selection);
        return;
      }
    }
    if (
      event.code === 'Space' &&
      !(target instanceof Element && target.closest('button, summary, a'))
    ) {
      event.preventDefault();
      space = true;
      updateCursor();
      drawOverlay();
    } else if (key === 'escape') {
      if (boxDrag || pan) {
        cancelDrag();
        return;
      }
      if (!drag) selection = undefined;
      cancelDrag();
      chooseTool('select');
    } else if (key === 'delete' && selection) {
      event.preventDefault();
      edit(removeSelection(store.house, selection));
    } else if (!event.repeat) {
      const next = toolEntries.find(
        ([, value]) => value.key.toLowerCase() === key,
      );
      if (next && levelId) {
        event.preventDefault();
        chooseTool(next[0]);
      }
    }
  });

  function releaseModifiers(): void {
    let changed = false;
    if (space) {
      space = false;
      changed = true;
    }
    if (shiftDown) {
      shiftDown = false;
      orthoButton.setAttribute('aria-pressed', String(orthoLock));
      changed = true;
    }
    if (changed) {
      updateCursor();
      drawOverlay();
    }
  }
  document.addEventListener('keyup', (event) => {
    if (event.code === 'Space') {
      space = false;
      updateCursor();
      drawOverlay();
    } else if (event.key === 'Shift') {
      shiftDown = false;
      orthoButton.setAttribute('aria-pressed', String(orthoLock));
      drawOverlay();
    }
  });
  window.addEventListener('blur', () => {
    if (drag || boxDrag || pan || pendingTouch !== undefined) cancelDrag();
    releaseModifiers();
  });
  selectAllButton.addEventListener('click', () =>
    selectModel(moveScope === 'house' ? undefined : 'house'),
  );

  for (const button of toolButtons) {
    button.addEventListener('click', () => {
      const next = toolEntries.find(([id]) => id === button.dataset.tool);
      if (next) chooseTool(next[0]);
      surface.focus({ preventScroll: true });
    });
  }
  get('cancel').addEventListener('click', () => {
    cancelDrag();
    selection = undefined;
    chooseTool('select');
  });
  mobile.layout.addEventListener('change', updateHint);
  get('start-sample').addEventListener('click', () => get('sample').click());
  get('start').addEventListener('click', () => {
    chooseTool('wall');
    surface.focus({ preventScroll: true });
  });
  levelPicker.addEventListener('change', () => {
    moveScope = undefined;
    multi = false;
    levelId = levelPicker.value;
    if (clipboard.length) surface.focus({ preventScroll: true });
    selection = undefined;
    start = undefined;
    message = '';
    refreshPlan();
    fit();
    onLevelChange(levelId);
  });
  addLevelButton.addEventListener('click', () => {
    const { house: nextHouse, level } = addLevel(store.house);
    const previousLevel = levelId;
    const previousSelection = selection;
    levelId = level.id;
    selection = undefined;
    start = undefined;
    if (store.commit(nextHouse)) {
      fit();
      notify(`Đã thêm ${level.name}.`);
    } else {
      levelId = previousLevel;
      selection = previousSelection;
      notify('Không thể thêm tầng mới.');
    }
  });
  copyLevelButton.addEventListener('click', () => {
    const res = duplicateLevel(store.house, levelId);
    if (!res) return;
    const prevLevel = levelId;
    const prevSel = selection;
    levelId = res.level.id;
    selection = undefined;
    start = undefined;
    if (store.commit(res.house)) {
      fit();
      notify(`Đã nhân bản thành ${res.level.name}.`);
    } else {
      levelId = prevLevel;
      selection = prevSel;
      notify('Không thể nhân bản tầng.');
    }
  });
  dimsButton.addEventListener('click', () => {
    showDimensions = !showDimensions;
    render();
  });
  orthoButton.addEventListener('click', () => {
    orthoLock = !orthoLock;
    render();
  });
  underlayButton.addEventListener('click', () => {
    showUnderlay = !showUnderlay;
    render();
  });
  open3DButton.addEventListener('click', () => onOpen3D?.());
  function toggleFurniture(id: string) {
    const ids = selectedIds(selection);
    selection = furnitureSelection(
      ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id],
    );
    message = '';
    render();
  }
  objects.addEventListener('change', () => {
    const value = objects.value;
    const kind = value.startsWith('site:')
      ? 'site'
      : value.startsWith('stairs:')
        ? 'stairs'
        : 'furniture';
    const id = value.slice(kind.length + 1);
    if (value && multi && kind === 'furniture') toggleFurniture(id);
    else {
      selection = value ? { kind, id } : undefined;
      chooseTool('select');
    }
    surface.focus({ preventScroll: true });
  });
  settingsButton.addEventListener('click', () => {
    moveScope = undefined;
    tool = 'select';
    selection = undefined;
    start = undefined;
    message = '';
    render();
    if (mobile.layout.matches) mobile.properties.show();
    else inspector.querySelector<HTMLElement>('input, select')?.focus();
  });
  undoButton.addEventListener('click', () => history('undo'));
  redoButton.addEventListener('click', () => history('redo'));
  get('zoom-in').addEventListener('click', () => zoom(1.25));
  get('zoom-out').addEventListener('click', () => zoom(1 / 1.25));
  get('fit').addEventListener('click', fit);
  get('import').addEventListener('click', () => file.click());
  let fileRequest = 0;
  mountProjects(get('projects'), store, () => {
    fileRequest++;
    notify('Đã mở thiết kế.');
  });

  async function replaceHouse(
    read: () => Promise<unknown>,
    success: string,
    failure: string,
  ) {
    const request = ++fileRequest;
    try {
      const candidate = await read();
      if (request !== fileRequest) return;
      if (!store.commit(candidate, 'replace')) {
        notify(store.lastError || failure);
        return;
      }
      notify(success);
    } catch {
      if (request === fileRequest) notify(failure);
    }
  }
  file.addEventListener('change', () => {
    const selected = file.files?.[0];
    file.value = '';
    if (!selected) return;
    void replaceHouse(
      async () => JSON.parse(await selected.text()) as unknown,
      'Đã nhập house.json.',
      'Không thể nhập. Hãy kiểm tra định dạng house.json phiên bản 1.',
    );
  });
  mountSamples(get('sample'), (house) => {
    void replaceHouse(
      async () => house,
      'Đã tải ' + house.meta.name + '.',
      'Không thể tải nhà mẫu.',
    );
  });
  get('export').addEventListener('click', () => {
    downloadJson(encodeHouse(store.house));
    notify('Đã xuất house.json.');
  });

  new ResizeObserver(() => {
    const next: Point2D = [surface.clientWidth, surface.clientHeight];
    if (!next[0] || !next[1]) return;
    origin = [
      origin[0] + (next[0] - size[0]) / 2,
      origin[1] + (next[1] - size[1]) / 2,
    ];
    size = next;
    if (needsFit || (mobile.layout.matches && fitted)) fit();
    else drawScene();
  }).observe(surface);
  store.subscribe((change) => {
    if (change === 'replace') {
      multi = false;
      clipboard = [];
      pasteCounts.clear();
      trace.clear();
      moveScope = boxDrag = pan = undefined;
      drag = undefined;
      selection = undefined;
      start = undefined;
      pointer = undefined;
      message = '';
      tool = 'select';
    }
    readStore(change === 'replace');
  });
  readStore();
  return {
    fit,
    selectObject(next: Selection, level: string) {
      const change = levelId !== level;
      levelId = level;
      selection = next;
      tool = 'select';
      multi = false;
      start = pointer = undefined;
      readStore();
      if (change) fit();
    },
  };
}
