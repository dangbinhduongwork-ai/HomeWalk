import { polygonBounds } from '../schema/polygons';
import {
  alignmentGuides,
  constrainAngle,
  planBounds,
  roundToGrid,
  snapPoint,
} from './geometry';
import { wallAt } from './plan-interactions';
import { inside, movePlan, type MoveScope } from './plan-move';
import { rotationHandle, type StairPivot } from './stair-rotation';
import { defaultKitchen } from './kitchen';
import type {
  FurnitureItem,
  HouseFile,
  Point2D,
  Wall,
} from '../schema/house-file';
import { handlePlanClick } from './editor-click';
import { syncEditorInspector } from './editor-inspector-sync';
import { renderEditorOverlay } from './editor-overlay';
import { bindEditorPointer } from './editor-pointer';
import { bindEditorShortcuts } from './editor-shortcuts';
import {
  computeEditorHint,
  placementItems,
  placementKind,
  renderEditorToolOptions,
} from './editor-tool-options';
import { mountEditorUI, tools } from './editor-ui';
import type { Tool } from './editor-ui';
import {
  addLevel,
  duplicateLevel,
  duplicateSelection,
  furnitureSelection,
  pasteFurniture,
  removeSelection,
  selectedIds,
  translateFurniture,
} from './edits';
import type { Selection } from './edits';
import { drawPlan, formatMeters, levelPlan, svgElement } from './floor-plan';
import type { DrawPlanOptions } from './floor-plan';
import { encodeHouse, HouseStore } from './house-store';
import type { EditorDefaults } from './inspector';
import { downloadJson, mountProjects } from './projects';
import { mountSamples } from './samples';
import type { SiteMode } from './site-panel';
import { mountTraceImage } from './trace-image';
import './editor.css';
import './mobile.css';

const BASE_SCALE = 56;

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
  const unsaved = get('unsaved');
  get('unsaved-export').addEventListener('click', () => get('export').click());
  get('load-saved').addEventListener('click', () => {
    if (store.loadSaved())
      notify('Đã mở bản mới. Bản trước đó được giữ trong Dự án.');
    else notify(store.lastError || 'Không thể mở bản đã lưu.');
  });
  get('overwrite').addEventListener('click', () => {
    if (store.overwriteSaved())
      notify('Đã lưu bản này. Bản của tab khác được giữ trong Dự án.');
    else notify(store.lastError || 'Không thể lưu bản này.');
  });
  let fitHouseOnly = false;
  let fitted = true;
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
  let moveScope: MoveScope | undefined;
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
      showDimensions: showDimensions && (!mobile.layout.matches || scale >= 18),
      compact: mobile.layout.matches,
      ...(underlay ? { underlay } : {}),
      traceImage: trace.image,
    };
  }

  function wallSnapPoint(rawPoint: Point2D, anchor?: Point2D) {
    const walls = snapWallCandidates();
    let point = snapPoint(rawPoint, walls, 11 / scale, gridStep);
    const locked = anchor && (orthoLock || shiftDown) ? anchor : undefined;
    if (locked) point = constrainAngle(locked, point, 45, gridStep);
    const { snapped, guides } = alignmentGuides(
      point,
      walls,
      7 / scale,
      locked,
    );
    return { point: snapped, guides };
  }

  function placement(point: Point2D) {
    const kind = placementKind(
      tool,
      kitchenKind,
      gardenKind,
      defaults.furnitureKind,
    );
    return placementItems(store.house, levelId, kind, point, kitchenDimensions);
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
    renderEditorToolOptions({
      toolOptions,
      surface,
      levelId,
      tool,
      siteMode,
      kitchenKind,
      gardenKind,
      defaults,
      onSelectSiteMode(mode) {
        siteMode = mode;
        selection = start = pointer = undefined;
        message = '';
        render();
      },
      onSelectStairStyle(style) {
        defaults = { ...defaults, stairStyle: style };
        renderToolOptions();
        drawOverlay();
      },
      onSelectKitchenKind(kind) {
        kitchenKind = kind;
        render();
      },
      onSelectGardenKind(kind) {
        gardenKind = kind;
        renderToolOptions();
        drawOverlay();
      },
      onSelectFurnitureKind(kind) {
        defaults = { ...defaults, furnitureKind: kind };
        renderToolOptions();
        drawOverlay();
      },
    });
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

  function clickPlan(point: Point2D): void {
    handlePlanClick(point, {
      store,
      levelId,
      tool,
      siteMode,
      scale,
      gridStep,
      plan,
      defaults,
      getStart: () => start,
      setStart: (next) => {
        start = next;
      },
      getMeasureEnd: () => measureEnd,
      setMeasureEnd: (next) => {
        measureEnd = next;
      },
      setTool: (next) => {
        tool = next;
      },
      setSelection: (next) => {
        selection = next;
      },
      setMessage: (text) => {
        message = text;
      },
      chooseTool,
      snapWalls: snapWallCandidates,
      sitePoint,
      wallSnapPoint,
      placement,
      edit,
      fit,
      render,
      notify,
      updateHint,
      drawOverlay,
    });
  }

  function toggleFurniture(id: string) {
    const ids = selectedIds(selection);
    selection = furnitureSelection(
      ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id],
    );
    message = '';
    render();
  }

  const pointerCtrl = bindEditorPointer({
    surface,
    hint,
    store,
    isMobile: () => mobile.layout.matches,
    getLevelId: () => levelId,
    getPlan: () => plan,
    getPlanFrame: () => planFrame,
    getTool: () => tool,
    getSelection: () => selection,
    setSelection: (next) => {
      selection = next;
    },
    getMoveScope: () => moveScope,
    setMoveScope: (next) => {
      moveScope = next;
    },
    getStairPivot: () => stairPivot,
    getMulti: () => multi,
    setMulti: (next) => {
      multi = next;
    },
    getSpace: () => space,
    getOrthoLock: () => orthoLock,
    getShiftDown: () => shiftDown,
    getGridStep: () => gridStep,
    getScale: () => scale,
    getOrigin: () => origin,
    setView: (nextScale, nextOrigin) => {
      scale = nextScale;
      origin = nextOrigin;
    },
    setFitted: (next) => {
      fitted = next;
    },
    setPointer: (next) => {
      pointer = next;
    },
    setMessage: (text) => {
      message = text;
    },
    localPoint,
    toWorld,
    snapWalls: snapWallCandidates,
    selectedStair,
    rotationHit,
    highlightWall: (id) => layers.highlightWall(id),
    updateTransform,
    previewShift,
    drawScene,
    drawOverlay,
    updateHint,
    updateCursor,
    render,
    notify,
    clickPlan,
    edit,
    selectModel,
    toggleFurniture,
    zoom,
  });

  // Move the existing SVG layers while dragging. Rebuild geometry and store
  // a single history entry on release. A trace image stays fixed for alignment.
  function previewShift() {
    const boxDrag = pointerCtrl.getBoxDrag();
    if (!boxDrag?.offset) return;
    const transform = 'translate(' + boxDrag.offset.join(' ') + ')';
    layers.content.setAttribute('transform', transform);
    if (moveScope === 'house')
      layers.underlayLayer.setAttribute('transform', transform);
  }

  function drawOverlay(): void {
    renderEditorOverlay({
      overlay,
      house: store.house,
      levelId,
      levels: plan.levels,
      tool,
      siteMode,
      scale,
      gridStep,
      pan: Boolean(pointerCtrl.getPan()),
      space,
      pointer,
      start,
      measureEnd,
      moveScope,
      planFrame,
      boxDrag: pointerCtrl.getBoxDrag(),
      drag: pointerCtrl.getDrag(),
      stairPivot,
      selectedStair: selectedStair(),
      defaults,
      snapWalls: snapWallCandidates,
      sitePoint,
      wallSnapPoint,
      placement,
    });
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
    hint.textContent = computeEditorHint({
      mobile: mobile.layout.matches,
      levelId,
      message,
      moveScope,
      hasSelectedStair: Boolean(selectedStair()),
      hasSelection: Boolean(selection),
      tool,
      siteMode,
      start,
      measureEnd,
    });
  }

  function updateCursor(): void {
    const pan = pointerCtrl.getPan();
    const boxDrag = pointerCtrl.getBoxDrag();
    const drag = pointerCtrl.getDrag();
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
    get('room-fit').hidden = selection?.kind !== 'rooms';
    undoButton.disabled = !store.canUndo;
    redoButton.disabled = !store.canRedo;
    unsaved.hidden =
      store.saveStatus !== 'failed' && store.saveStatus !== 'conflict';
    get('load-saved').hidden = get('overwrite').hidden =
      store.saveStatus !== 'conflict';
    unsaved.querySelector('span')!.textContent =
      store.saveStatus === 'conflict'
        ? 'Tab khác đã lưu một bản khác.'
        : 'Chưa thể tự lưu';
    save.dataset.state = store.saveStatus;
    save.textContent = {
      idle: 'Tự động lưu trên trình duyệt',
      saved: 'Đã lưu trên trình duyệt',
      failed: 'Không thể tự lưu · Hãy xuất JSON',
      conflict: 'Tab khác đã lưu · Chọn bản muốn giữ',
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
    syncEditorInspector({
      store,
      surface,
      inspector,
      objects,
      isolate,
      levelId,
      activeLevel,
      plan,
      frame,
      tool,
      siteMode,
      kitchenKind,
      kitchenDimensions,
      moveScope,
      multi,
      selection,
      defaults,
      stairPivot,
      setStairPivot: (next) => {
        stairPivot = next;
      },
      setKitchenDimensions: (dims) => {
        kitchenDimensions = dims;
      },
      setSelection: (next) => {
        selection = next;
      },
      setTool: (next) => {
        tool = next;
      },
      setLevelId: (next) => {
        levelId = next;
      },
      setDefaults: (next) => {
        defaults = next;
      },
      chooseTool,
      selectModel,
      edit,
      refreshPlan,
      fit,
      render,
      notify,
      drawOverlay,
    });
    updateHint();
    updateCursor();
    drawScene();
  }

  function fit(roomOnly = false): void {
    const [width, height] = size;
    if (!width || !height) {
      needsFit = true;
      return;
    }
    needsFit = false;
    fitted = true;
    const margin = mobile.layout.matches ? 0.89 : 0.78;
    const room =
      roomOnly && selection?.kind === 'rooms'
        ? plan.rooms.find((r) => r.id === selection?.id)
        : undefined;
    const box = room && polygonBounds(room.polygon);
    const bounds = box
      ? {
          left: box.left,
          top: box.top,
          width: box.right - box.left,
          height: box.bottom - box.top,
        }
      : (fitHouseOnly && planBounds(store.house, levelId, false, false)) ||
        planBounds(store.house, levelId, true);
    if (room) fitted = false;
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

  function notify(text: string): void {
    message = text;
    updateHint();
  }

  function edit(candidate: HouseFile, nextSelection?: Selection): boolean {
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
      return false;
    } else if (store.house === before) {
      refreshPlan();
    }
    return true;
  }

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

  const globalEvents = new AbortController();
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
  bindEditorShortcuts({
    signal: globalEvents.signal,
    root,
    surface,
    gridStep: () => gridStep,
    hasLevel: () => Boolean(levelId),
    canSelectAll: () => !selectAllButton.disabled,
    hasSelection: () => Boolean(selection),
    isFurnitureSelection: () => selection?.kind === 'furniture',
    hasClipboard: () => clipboard.length > 0,
    hasMoveScope: () => Boolean(moveScope),
    isDragging: () => pointerCtrl.isDragging(),
    isBoxOrPan: () => pointerCtrl.isBoxOrPan(),
    toolForKey: (key) =>
      toolEntries.find(([, value]) => value.key.toLowerCase() === key)?.[0],
    onShiftDown() {
      if (!shiftDown) {
        shiftDown = true;
        orthoButton.setAttribute('aria-pressed', 'true');
        drawOverlay();
      }
    },
    onShiftUp() {
      shiftDown = false;
      orthoButton.setAttribute('aria-pressed', String(orthoLock));
      drawOverlay();
    },
    onSpaceDown() {
      space = true;
      updateCursor();
      drawOverlay();
    },
    onSpaceUp() {
      space = false;
      updateCursor();
      drawOverlay();
    },
    onSelectAll: () => selectModel('house'),
    onCopy: (remove) => copySelected(remove),
    onPaste: () => pasteSelected(),
    onHistory: (action) => history(action),
    onDuplicate() {
      if (!selection) return;
      const dup = duplicateSelection(store.house, selection);
      if (dup) edit(dup.house, dup.selection);
      else notify('Không đủ chỗ để nhân bản đối tượng này.');
    },
    onNudge(step) {
      if (moveScope) edit(movePlan(store.house, levelId, moveScope, step));
      else if (selection)
        edit(translateFurniture(store.house, selection, step), selection);
    },
    onEscape() {
      if (pointerCtrl.isBoxOrPan()) {
        pointerCtrl.cancelDrag();
        return;
      }
      if (!pointerCtrl.getDrag()) selection = undefined;
      pointerCtrl.cancelDrag();
      chooseTool('select');
    },
    onDelete() {
      if (selection) edit(removeSelection(store.house, selection));
    },
    onChooseTool: (next) => chooseTool(next),
    onBlur() {
      if (pointerCtrl.isDragging() || pointerCtrl.hasPendingTouch())
        pointerCtrl.cancelDrag();
      releaseModifiers();
    },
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
    pointerCtrl.cancelDrag();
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
  get('fit').addEventListener('click', () => {
    fitHouseOnly = false;
    fit();
  });
  get('room-fit').addEventListener('click', () => fit(true));
  get('house-fit').addEventListener('click', () => {
    fitHouseOnly = true;
    fit();
  });
  get('import').addEventListener('click', () => file.click());
  let fileRequest = 0;
  function selectObject(next: Selection | undefined, level: string) {
    const change = levelId !== level;
    levelId = level;
    selection = next;
    tool = 'select';
    multi = false;
    start = pointer = undefined;
    readStore();
    if (change) fit();
  }
  const projects = mountProjects(
    get('projects'),
    store,
    () => {
      fileRequest++;
      notify('Đã mở thiết kế.');
    },
    selectObject,
  );

  async function importDesign(selected: File) {
    const request = ++fileRequest;
    const previous = store.house;
    const failure =
      'Không thể nhập. Hãy kiểm tra định dạng house.json phiên bản 1.';
    notify(
      'Đang kiểm tra ' +
        selected.name +
        ' · ' +
        Math.ceil(selected.size / 1024) +
        ' KB…',
    );
    try {
      const ok = await store.importFile(
        selected,
        () => request === fileRequest,
      );
      if (request !== fileRequest) return;
      notify(
        ok
          ? 'Đã nhập house.json.'
          : previous !== store.house
            ? 'Đã giữ chỉnh sửa mới. Hãy chọn lại tệp nếu muốn thay thế.'
            : store.lastError || failure,
      );
    } catch {
      if (request === fileRequest) notify(failure);
    }
  }
  file.addEventListener('change', () => {
    const selected = file.files?.[0];
    file.value = '';
    if (selected) void importDesign(selected);
  });
  const browseSamples = mountSamples(get('sample'), (house) => {
    fileRequest++;
    notify(
      store.commit(house, 'replace')
        ? 'Đã tải ' + house.meta.name + '.'
        : store.lastError || 'Không thể tải nhà mẫu.',
    );
  });
  get('export').addEventListener('click', () => {
    downloadJson(encodeHouse(store.house));
    notify('Đã xuất house.json.');
  });

  const resizeObserver = new ResizeObserver(() => {
    const next: Point2D = [surface.clientWidth, surface.clientHeight];
    if (!next[0] || !next[1]) return;
    origin = [
      origin[0] + (next[0] - size[0]) / 2,
      origin[1] + (next[1] - size[1]) / 2,
    ];
    size = next;
    if (needsFit || (mobile.layout.matches && fitted)) fit();
    else drawScene();
  });
  resizeObserver.observe(surface);
  const unsubscribe = store.subscribe((change) => {
    if (change === 'replace') {
      multi = false;
      clipboard = [];
      pasteCounts.clear();
      fitHouseOnly = false;
      trace.clear();
      moveScope = undefined;
      pointerCtrl.reset();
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
    browseSamples,
    selectObject,
    dispose() {
      pointerCtrl.dispose();
      unsubscribe();
      trace.clear();
      globalEvents.abort();
      resizeObserver.disconnect();
      mobile.layout.removeEventListener('change', updateHint);
      mobile.dispose();
      projects.dispose();
      browseSamples.dispose();
    },
  };
}
