import { pointsCoincide, wallLength } from '../schema/geometry';
import type { HouseFile, Point2D, Wall } from '../schema/house-file';
import { mountEditorUI, tools } from './editor-ui';
import type { Tool } from './editor-ui';
import {
  changeWalls,
  newOpening,
  newRoom,
  nextId,
  removeSelection,
} from './edits';
import type { Selection } from './edits';
import {
  drawPlan,
  formatMeters,
  levelPlan,
  line,
  svgElement,
} from './floor-plan';
import {
  detectRooms,
  planBounds,
  projectOntoWall,
  smallestRoomAt,
  snapPoint,
} from './geometry';
import { encodeHouse, HouseStore } from './house-store';
import { renderInspector } from './inspector';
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
): void {
  mountEditorUI(root);
  function get<T extends HTMLElement = HTMLElement>(id: string): T {
    const element = root.querySelector<T>(`#editor-${id}`);
    if (!element) throw new Error(`Missing editor control: ${id}`);
    return element;
  }

  const surface = get('surface');
  const levelPicker = get<HTMLSelectElement>('level');
  const undoButton = get<HTMLButtonElement>('undo');
  const redoButton = get<HTMLButtonElement>('redo');
  const save = get('save');
  const hint = get('hint');
  const inspector = get('inspector');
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
  let selection: Selection | undefined;
  let tool: Tool = 'select';
  let start: Point2D | undefined;
  let pointer: Point2D | undefined;
  let message = '';
  let scale = BASE_SCALE;
  let origin: Point2D = [0, 0];
  let size: Point2D = [0, 0];
  let needsFit = true;
  let space = false;
  let pan: { pointerId: number; at: Point2D; origin: Point2D } | undefined;

  const toWorld = ([x, y]: Point2D): Point2D => [
    (x - origin[0]) / scale,
    (y - origin[1]) / scale,
  ];

  function localPoint(event: MouseEvent): Point2D {
    const rect = surface.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }

  function chooseTool(next: Tool): void {
    tool = next;
    start = undefined;
    pointer = undefined;
    message = '';
    render();
  }

  function drawOverlay(): void {
    overlay.replaceChildren();
    if (tool !== 'wall' || !pointer || pan || space || !levelId) return;
    const point = snapPoint(pointer, plan.walls, 11 / scale);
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

  function drawScene(): void {
    const grid = scale * (scale < 8 ? 10 : 1);
    surface.style.setProperty('--grid-size', `${grid}px`);
    surface.style.setProperty(
      '--fine-grid-size',
      `${grid / (scale >= 50 ? 10 : 2)}px`,
    );
    surface.style.setProperty('--grid-x', `${origin[0]}px`);
    surface.style.setProperty('--grid-y', `${origin[1]}px`);
    world.setAttribute(
      'transform',
      `translate(${origin.join(' ')}) scale(${scale})`,
    );
    const wallHint =
      pointer && (tool === 'door' || tool === 'window')
        ? wallAt(plan.walls, pointer, 1 / scale)?.wall.id
        : undefined;
    drawPlan(shapes, plan, 1 / scale, selection, wallHint);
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
    hint.textContent =
      message ||
      (!levelId
        ? 'Tệp này không có tầng. Hãy tải nhà mẫu hoặc nhập tệp có tầng.'
        : start
          ? 'Bấm để đặt điểm cuối. Nhấn Esc để hủy.'
          : tools[tool].hint);
  }

  function updateCursor(): void {
    surface.dataset.cursor = pan ? 'grabbing' : space ? 'grab' : tool;
  }

  function render(): void {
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
      failed: 'Không thể đọc hoặc lưu bản tự động',
    }[store.saveStatus];
    guide.hidden =
      !levelId ||
      tool !== 'select' ||
      Boolean(plan.walls.length || plan.rooms.length);
    count.textContent = `${plan.walls.length} tường · ${plan.openings.length} ô cửa · ${plan.rooms.length} phòng`;
    renderInspector(inspector, store.house, selection, (house) =>
      store.commit(house),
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
    const bounds = planBounds(store.house, levelId);
    if (bounds) {
      scale = Math.max(
        Number.MIN_VALUE,
        Math.min(
          (width * 0.78) / Math.max(bounds.width, 0.1),
          (height * 0.78) / Math.max(bounds.height, 0.1),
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
    scale = next;
    origin = [at[0] - x * scale, at[1] - y * scale];
    drawScene();
  }

  function readStore(refit = false): void {
    const active = store.house.levels.find(({ id }) => id === levelId);
    if (refit || !active) {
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
    const room = smallestRoomAt(plan.rooms, point);
    return room ? { kind: 'rooms', id: room.id } : undefined;
  }

  function notify(text: string): void {
    message = text;
    updateHint();
  }

  function edit(candidate: HouseFile, nextSelection?: Selection): void {
    const previous = selection;
    selection = nextSelection;
    if (!store.commit(candidate)) {
      selection = previous;
      notify('Thao tác tạo ra kích thước hoặc hình học không hợp lệ.');
    }
  }

  function clickPlan(point: Point2D): void {
    const house = store.house;
    if (!levelId) return;
    message = '';
    if (tool === 'wall') {
      const pointOnGrid = snapPoint(point, plan.walls, 11 / scale);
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
        thickness: 0.2,
        material: 'gach',
      };
      const duplicate = plan.walls.some(
        ({ start: a, end: b }) =>
          (pointsCoincide(a, wall.start) && pointsCoincide(b, wall.end)) ||
          (pointsCoincide(b, wall.start) && pointsCoincide(a, wall.end)),
      );
      if (duplicate) {
        notify('Đoạn tường này đã tồn tại.');
        return;
      }
      start = undefined;
      edit(changeWalls(house, [...house.walls, wall], levelId), {
        kind: 'walls',
        id: wall.id,
      });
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
      const detected = smallestRoomAt(
        detectRooms(plan.walls).map((polygon) => ({ polygon })),
        point,
      );
      if (!detected) {
        notify('Điểm này chưa nằm trong một vùng tường khép kín.');
        return;
      }
      const room = newRoom(house.rooms, levelId, detected.polygon);
      edit(
        { ...house, rooms: [...house.rooms, room] },
        { kind: 'rooms', id: room.id },
      );
      return;
    }

    const target = targetAt(point);
    if (tool === 'delete' && target) edit(removeSelection(house, target));
    else {
      selection = target;
      render();
    }
  }

  surface.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 && event.button !== 1) return;
    event.preventDefault();
    surface.focus({ preventScroll: true });
    const at = localPoint(event);
    if (event.button === 1 || space) {
      surface.setPointerCapture(event.pointerId);
      pan = { pointerId: event.pointerId, at, origin };
      pointer = undefined;
      updateCursor();
      drawScene();
    } else {
      pointer = toWorld(at);
      clickPlan(pointer);
    }
  });
  surface.addEventListener('pointermove', (event) => {
    const at = localPoint(event);
    if (pan?.pointerId === event.pointerId) {
      origin = [
        pan.origin[0] + at[0] - pan.at[0],
        pan.origin[1] + at[1] - pan.at[1],
      ];
      drawScene();
      return;
    }
    pointer = toWorld(at);
    if (tool === 'door' || tool === 'window') drawScene();
    else drawOverlay();
  });
  surface.addEventListener('lostpointercapture', () => {
    pan = undefined;
    updateCursor();
  });
  surface.addEventListener('pointerleave', () => {
    pointer = undefined;
    drawScene();
  });
  surface.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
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

  document.addEventListener('keydown', (event) => {
    const panel = root.closest('[role=tabpanel]');
    const target = event.target;
    if (panel instanceof HTMLElement && panel.hidden) return;
    if (
      target instanceof Element &&
      target.closest('input, select, textarea, [contenteditable=true]')
    )
      return;
    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey) {
      if (key === 'z' || key === 'y') {
        event.preventDefault();
        history(key === 'y' || event.shiftKey ? 'redo' : 'undo');
      }
      return;
    }
    if (event.altKey) return;
    if (
      event.code === 'Space' &&
      !(target instanceof Element && target.closest('button, summary, a'))
    ) {
      event.preventDefault();
      space = true;
      updateCursor();
      drawOverlay();
    } else if (key === 'escape') {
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

  function releaseSpace(): void {
    if (!space) return;
    space = false;
    updateCursor();
    drawOverlay();
  }
  document.addEventListener('keyup', (event) => {
    if (event.code === 'Space') releaseSpace();
  });
  window.addEventListener('blur', releaseSpace);

  for (const button of toolButtons) {
    button.addEventListener('click', () => {
      const next = toolEntries.find(([id]) => id === button.dataset.tool);
      if (next) chooseTool(next[0]);
      surface.focus({ preventScroll: true });
    });
  }
  get('start').addEventListener('click', () => {
    chooseTool('wall');
    surface.focus({ preventScroll: true });
  });
  levelPicker.addEventListener('change', () => {
    levelId = levelPicker.value;
    selection = undefined;
    start = undefined;
    message = '';
    refreshPlan();
    fit();
    onLevelChange(levelId);
  });
  undoButton.addEventListener('click', () => history('undo'));
  redoButton.addEventListener('click', () => history('redo'));
  get('zoom-in').addEventListener('click', () => zoom(1.25));
  get('zoom-out').addEventListener('click', () => zoom(1 / 1.25));
  get('fit').addEventListener('click', fit);
  get('import').addEventListener('click', () => file.click());
  let fileRequest = 0;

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
        notify(failure);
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
  get('sample').addEventListener('click', () => {
    void replaceHouse(
      async () => {
        const response = await fetch(
          `${import.meta.env.BASE_URL}samples/nha-ong-5x20.json`,
        );
        if (!response.ok) throw new Error('Sample unavailable');
        return response.json() as Promise<unknown>;
      },
      'Đã tải nhà mẫu.',
      'Không thể tải nhà mẫu.',
    );
  });
  get('export').addEventListener('click', () => {
    const url = URL.createObjectURL(
      new Blob([encodeHouse(store.house)], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'house.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
    if (needsFit) fit();
    else drawScene();
  }).observe(surface);
  store.subscribe((change) => {
    if (change === 'replace') {
      start = undefined;
      pointer = undefined;
      message = '';
      tool = 'select';
    }
    readStore(change === 'replace');
  });
  readStore();
}
