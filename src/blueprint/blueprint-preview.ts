import { svgElement } from '../ui/svg';
import { pointsCoincide } from '../schema/geometry';
import type { HouseFile, Point2D } from '../schema/house-file';
import { selectionLevel } from '../schema/house-selection';
import type { HouseSelection } from '../schema/house-selection';
import { defaultCrossCut, defaultCut } from './plan';
import type { CutLine } from './plan';
import {
  generateFittingSheets,
  generateSheets,
  isScheduleSheet,
  scales,
} from './sheets';
import type { Paper, Scale, Sheet } from './sheets';
import { mobileLayout, mobileSheet } from '../ui/mobile';
import './blueprint.css';

function button(text: string) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = text;
  return element;
}

function labeled(text: string, select: HTMLSelectElement) {
  const label = document.createElement('label');
  label.append(text, select);
  return label;
}

function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function mountBlueprint(
  container: HTMLElement,
  onSelect: (selection?: HouseSelection) => void,
  goToModel: () => void,
) {
  const toolbar = document.createElement('div');
  toolbar.className = 'blueprint-toolbar';
  const drawing = document.createElement('select');
  const paper = document.createElement('select');
  paper.append(new Option('A3', 'A3'), new Option('A4', 'A4'));
  const ratio = document.createElement('select');
  ratio.append(
    ...scales.map((scale) => new Option('1:' + scale, String(scale))),
  );
  ratio.value = '100';
  let manualScale = false;
  const svgButton = button('Xuất SVG');
  const dxfButton = button('Xuất DXF');
  const pdfButton = button('Xuất PDF');
  pdfButton.className = 'blueprint-primary';
  const actions = document.createElement('div');
  actions.className = 'blueprint-actions';
  const quality = document.createElement('select');
  quality.id = 'pdf-quality';
  quality.append(new Option('Bản in', 'print'), new Option('Nhẹ', 'compact'));
  quality.value = mobileLayout().matches ? 'compact' : 'print';
  const pageButton = button('PDF tờ này');
  actions.append(
    labeled('PDF', quality),
    svgButton,
    dxfButton,
    pageButton,
    pdfButton,
  );
  toolbar.append(
    labeled('Bản vẽ', drawing),
    labeled('Khổ giấy', paper),
    labeled('Tỷ lệ', ratio),
    actions,
  );

  const controls = document.createElement('div');
  controls.className = 'blueprint-controls';
  const furnitureToggle = button('Nội thất');
  furnitureToggle.setAttribute('data-toggle-furniture', '');
  furnitureToggle.setAttribute('aria-pressed', 'true');
  const gridToggle = button('Trục định vị');
  gridToggle.setAttribute('data-toggle-grid', '');
  gridToggle.setAttribute('aria-pressed', 'true');
  const setCut = button('Chọn đường cắt A–A');
  const setCutB = button('Chọn đường cắt B–B');
  const flipCut = button('Đảo hướng nhìn');
  const modelButton = button('Xem trong 3D');
  modelButton.hidden = true;
  const status = document.createElement('p');
  status.className = 'blueprint-status';
  status.setAttribute('role', 'status');
  controls.append(
    furnitureToggle,
    gridToggle,
    setCut,
    setCutB,
    flipCut,
    modelButton,
    status,
  );
  const surface = document.createElement('div');
  surface.className = 'blueprint-surface';
  const options = button('In / Xuất');
  options.id = 'sheet-options';
  options.className = 'mobile-only';
  toolbar.append(options);
  const zoom = document.createElement('div');
  zoom.className = 'mobile-only sheet-zoom';
  const smaller = button('−');
  const larger = button('+');
  const fit = button('100%');
  smaller.setAttribute('aria-label', 'Thu nhỏ bản vẽ');
  larger.setAttribute('aria-label', 'Phóng to bản vẽ');
  fit.setAttribute('aria-label', 'Vừa khung bản vẽ');
  zoom.append(smaller, fit, larger);
  controls.append(zoom);
  container.replaceChildren(toolbar, controls, surface);
  const layout = mobileLayout();
  const feedback = document.createElement('p');
  feedback.className = 'blueprint-status';
  feedback.setAttribute('role', 'status');
  const events = new AbortController();
  const { signal } = events;
  const menu = mobileSheet(layout, container, options, 'Bản vẽ và xuất tệp', [
    paper.parentElement!,
    ratio.parentElement!,
    actions,
    furnitureToggle,
    gridToggle,
    setCut,
    setCutB,
    flipCut,
    feedback,
  ]);
  feedback.hidden = !layout.matches;
  layout.addEventListener(
    'change',
    () => {
      feedback.hidden = !layout.matches;
    },
    { signal },
  );
  setCut.addEventListener('click', menu.close);
  setCutB.addEventListener('click', menu.close);
  flipCut.addEventListener('click', menu.close);

  // Zoom only the on-screen SVG. Paper scale and exported coordinates stay intact.
  let zoomFactor = 1;
  function setZoom(next: number) {
    const factor = next / zoomFactor;
    const offset = parseFloat(getComputedStyle(surface).paddingLeft) || 0;
    const left = surface.scrollLeft;
    const top = surface.scrollTop;
    const x = left + surface.clientWidth / 2 - offset;
    const y = top + surface.clientHeight / 2 - offset;
    zoomFactor = next;
    surface.style.setProperty('--sheet-width', next * 100 + '%');
    surface.scrollLeft = next === 1 ? 0 : left + x * (factor - 1);
    surface.scrollTop = next === 1 ? 0 : top + y * (factor - 1);
    fit.textContent = next * 100 + '%';
    smaller.disabled = fit.disabled = next === 1;
    larger.disabled = next === 4;
  }
  smaller.addEventListener('click', () =>
    setZoom(Math.max(1, zoomFactor - 0.5)),
  );
  larger.addEventListener('click', () =>
    setZoom(Math.min(4, zoomFactor + 0.5)),
  );
  fit.addEventListener('click', () => setZoom(1));
  layout.addEventListener('change', () => setZoom(1), { signal });

  let house: HouseFile | undefined;
  let editorLevel: string | undefined;
  let sheets: Sheet[] = [];
  let current: Sheet | undefined;
  let customCut: CutLine | undefined;
  let customCutB: CutLine | undefined;
  let showFurniture = true;
  let showGrid = true;
  let selection: HouseSelection | undefined;
  let editingCut = false;
  let cuttingTarget: 'A' | 'B' = 'A';
  let firstPoint: Point2D | undefined;
  let exporting: AbortController | undefined;
  let exportMessage = '';
  const date = () =>
    new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date());

  function activeCut() {
    return customCut ?? (house && defaultCut(house));
  }

  function activeCrossCut() {
    return customCutB ?? (house && defaultCrossCut(house));
  }

  function showSelection() {
    modelButton.hidden = !selection;
    for (const target of surface.querySelectorAll('[data-kind][data-id]')) {
      const selected =
        target.getAttribute('data-kind') === selection?.kind &&
        target.getAttribute('data-id') === selection?.id;
      target.toggleAttribute('data-selected', selected);
      if (target.getAttribute('role') === 'button')
        target.setAttribute('aria-pressed', String(selected));
    }
  }

  function showControls() {
    const overflow = sheets.filter(({ fits }) => !fits);
    const canCut = Boolean(current?.plan && activeCut());
    const canCutB = Boolean(current?.plan && activeCrossCut());
    const cuttingA = editingCut && cuttingTarget === 'A';
    const cuttingB = editingCut && cuttingTarget === 'B';
    paper.disabled = !!exporting;
    ratio.disabled = !!exporting;
    furnitureToggle.disabled = !!exporting;
    furnitureToggle.setAttribute('aria-pressed', String(showFurniture));
    gridToggle.disabled = !!exporting;
    gridToggle.setAttribute('aria-pressed', String(showGrid));
    setCut.disabled = !canCut || !!exporting || cuttingB;
    setCut.textContent = cuttingA ? 'Hủy chọn cắt A–A' : 'Chọn đường cắt A–A';
    setCut.setAttribute('aria-pressed', String(cuttingA));
    setCutB.disabled = !canCutB || !!exporting || cuttingA;
    setCutB.textContent = cuttingB ? 'Hủy chọn cắt B–B' : 'Chọn đường cắt B–B';
    setCutB.setAttribute('aria-pressed', String(cuttingB));
    const canFlip =
      current?.id === 'section-b'
        ? Boolean(activeCrossCut())
        : Boolean(activeCut());
    flipCut.disabled = !canFlip || editingCut || !!exporting;
    svgButton.disabled = !current?.fits;
    dxfButton.disabled = !current || isScheduleSheet(current.id) || !!exporting;
    quality.disabled = !!exporting;
    pageButton.disabled = !!exporting || !current?.fits;
    pdfButton.textContent = exporting ? 'Hủy xuất' : 'Xuất PDF';
    pdfButton.disabled = !exporting && overflow.length === sheets.length;
    surface.toggleAttribute('data-cutting', editingCut);
    status.textContent = editingCut
      ? firstPoint
        ? `Chọn điểm cuối của đường cắt ${cuttingTarget}–${cuttingTarget}.`
        : `Chọn điểm đầu của đường cắt ${cuttingTarget}–${cuttingTarget} trên mặt bằng.`
      : exportMessage ||
        (overflow.length
          ? `${overflow.length} bản vẽ vượt khổ giấy ở tỷ lệ đã chọn: ${overflow
              .map(({ title }) => title)
              .join(', ')}. Xuất PDF sẽ bỏ qua các tờ này.`
          : `Bộ PDF · ${sheets.length} tờ`);
    feedback.textContent = status.textContent;
    options.textContent = editingCut ? 'Đường cắt' : 'In / Xuất';
    surface.toggleAttribute('data-overflow', current?.fits === false);
  }

  function showSheet() {
    editingCut = false;
    firstPoint = undefined;
    current = sheets.find(({ id }) => id === drawing.value);
    surface.innerHTML = current?.svg ?? '';
    setZoom(1);
    const targets = new Set<string>();
    for (const target of surface.querySelectorAll('[data-kind][data-id]')) {
      const key = JSON.stringify([
        target.getAttribute('data-kind'),
        target.getAttribute('data-id'),
      ]);
      if (targets.has(key)) continue;
      targets.add(key);
      target.setAttribute('role', 'button');
      target.setAttribute('tabindex', '0');
    }
    showSelection();
    showControls();
  }

  function rebuild(preferred?: string) {
    if (!house) return;
    exporting?.abort();
    exportMessage = '';
    const previous = preferred ?? drawing.value;
    const options = {
      paper: paper.value as Paper,
      date: date(),
      cut: customCut,
      cutB: customCutB,
      showFurniture,
      showGrid,
    };
    // Large plots outgrow the paper at 1:100. A ratio the user picked is kept.
    if (manualScale)
      sheets = generateSheets(house, {
        ...options,
        scale: Number(ratio.value) as Scale,
      });
    else {
      const fitting = generateFittingSheets(house, options);
      ratio.value = String(fitting.scale);
      sheets = fitting.sheets;
    }
    drawing.replaceChildren(
      ...sheets.map(({ id, title }) => new Option(title, id)),
    );
    if (sheets.some(({ id }) => id === previous)) drawing.value = previous;
    showSheet();
  }

  function chooseTarget(target: EventTarget | null) {
    if (!(target instanceof Element)) return;
    const entity = target.closest('[data-kind][data-id]');
    const kind = entity?.getAttribute('data-kind');
    const id = entity?.getAttribute('data-id');
    onSelect(
      id && (kind === 'rooms' || kind === 'walls') ? { kind, id } : undefined,
    );
  }

  surface.addEventListener('click', (event) => {
    if (!editingCut) {
      chooseTarget(event.target);
      return;
    }
    if (
      !(event.target instanceof Element) ||
      !event.target.closest('[data-drawing], [data-cut-surface]')
    )
      return;
    const root = surface.querySelector('svg');
    const transform = root
      ?.querySelector<SVGGElement>('[data-drawing]')
      ?.getScreenCTM();
    const canvas = current?.plan;
    if (!root || !transform || !canvas) return;
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      transform.inverse(),
    );
    const position: Point2D = [x / canvas.scale, y / canvas.scale];
    if (firstPoint) {
      if (pointsCoincide(firstPoint, position)) return;
      if (cuttingTarget === 'B') customCutB = [firstPoint, position];
      else customCut = [firstPoint, position];
      rebuild();
    } else {
      firstPoint = position;
      root.querySelector('[data-drawing]')?.append(
        svgElement('circle', {
          cx: x,
          cy: y,
          r: 1.35,
          fill: '#186071',
          'data-cut-point': '',
        }),
      );
      showControls();
    }
  });
  surface.addEventListener('keydown', (event) => {
    if (
      editingCut ||
      !(event.target instanceof Element) ||
      !event.target.matches('[role=button]')
    )
      return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    chooseTarget(event.target);
  });
  drawing.addEventListener('change', () => {
    exportMessage = '';
    showSheet();
  });
  paper.addEventListener('change', () => rebuild());
  ratio.addEventListener('change', () => {
    manualScale = true;
    rebuild();
  });
  modelButton.addEventListener('click', goToModel);
  furnitureToggle.addEventListener('click', () => {
    showFurniture = !showFurniture;
    rebuild();
  });
  gridToggle.addEventListener('click', () => {
    showGrid = !showGrid;
    rebuild();
  });
  setCut.addEventListener('click', () => {
    editingCut = !(editingCut && cuttingTarget === 'A');
    cuttingTarget = 'A';
    firstPoint = undefined;
    surface.querySelector('[data-cut-point]')?.remove();
    showControls();
  });
  setCutB.addEventListener('click', () => {
    editingCut = !(editingCut && cuttingTarget === 'B');
    cuttingTarget = 'B';
    firstPoint = undefined;
    surface.querySelector('[data-cut-point]')?.remove();
    showControls();
  });
  flipCut.addEventListener('click', () => {
    if (current?.id === 'section-b') {
      const cutB = activeCrossCut();
      if (cutB) {
        customCutB = [cutB[1], cutB[0]];
        rebuild();
      }
      return;
    }
    const cut = activeCut();
    if (cut) {
      customCut = [cut[1], cut[0]];
      rebuild();
    }
  });
  svgButton.addEventListener('click', () => {
    if (current?.fits)
      download(
        new Blob([current.svg], { type: 'image/svg+xml;charset=utf-8' }),
        `HomeWalk-${drawing.selectedIndex + 1}.svg`,
      );
  });
  dxfButton.addEventListener('click', () => {
    if (!house || !current || isScheduleSheet(current.id)) return;
    const targetHouse = house;
    const targetSheet = current;
    const index = drawing.selectedIndex + 1;
    void import('./dxf')
      .then(({ exportSheetDxf }) => {
        const content = exportSheetDxf(targetHouse, targetSheet, {
          cut: customCut,
          cutB: customCutB,
          showFurniture,
          showGrid,
        });
        if (!content) {
          exportMessage = 'Tờ này không hỗ trợ xuất DXF.';
          showControls();
          return;
        }
        download(
          new Blob([content], { type: 'application/dxf;charset=utf-8' }),
          `HomeWalk-${index}.dxf`,
        );
        exportMessage = `Đã xuất DXF · Tờ ${index}`;
        showControls();
      })
      .catch((error) => {
        console.error(error);
        exportMessage = 'Không thể xuất DXF.';
        showControls();
      });
  });
  pdfButton.addEventListener('click', () => {
    if (exporting) exporting.abort();
    else
      void printPdf(
        sheets.filter(({ fits }) => fits),
        'HomeWalk-ban-ve.pdf',
        sheets.filter(({ fits }) => !fits).length,
      );
  });
  pageButton.addEventListener('click', () => {
    if (current?.fits && !exporting)
      void printPdf(
        [current],
        'HomeWalk-to-' + (drawing.selectedIndex + 1) + '.pdf',
      );
  });
  async function printPdf(pages: Sheet[], name: string, skipped = 0) {
    exporting = new AbortController();
    const { signal } = exporting;
    exportMessage = 'Đang tạo PDF…';
    showControls();
    try {
      const { exportPdf } = await import('./pdf');
      const file = await exportPdf(pages, {
        compact: quality.value === 'compact',
        signal,
        onPage: (page, total) => {
          exportMessage = 'Đang tạo PDF · Tờ ' + page + '/' + total;
          showControls();
        },
      });
      signal.throwIfAborted();
      download(file, name);
      exportMessage =
        'Đã xuất PDF · ' +
        pages.length +
        ' tờ' +
        (skipped ? ` · Bỏ qua ${skipped} tờ vượt khổ giấy` : '');
    } catch (error) {
      if (signal.aborted) exportMessage = 'Đã hủy xuất PDF.';
      else {
        console.error(error);
        exportMessage =
          'Không thể xuất PDF. Hãy thử PDF nhẹ hoặc xuất từng tờ.';
      }
    } finally {
      exporting = undefined;
      showControls();
    }
  }

  return {
    update(next: HouseFile, levelId: string, replace = false) {
      const changedLevel = editorLevel !== levelId;
      editorLevel = levelId;
      const plan = `plan:${levelId}`;
      if (house === next && !replace) {
        if (changedLevel && sheets.some((sheet) => sheet.id === plan)) {
          drawing.value = plan;
          showSheet();
        }
        return;
      }
      house = next;
      if (replace) {
        customCut = undefined;
        customCutB = undefined;
        manualScale = false;
      }
      rebuild(changedLevel || replace ? plan : undefined);
    },
    setSelection(next: HouseSelection | undefined, reveal = false) {
      selection = next;
      const level = reveal && house ? selectionLevel(house, next) : undefined;
      if (level && drawing.value !== `plan:${level}`) {
        drawing.value = `plan:${level}`;
        showSheet();
      } else showSelection();
    },
    dispose() {
      exporting?.abort();
      events.abort();
      menu.dispose();
      container.replaceChildren();
    },
  };
}
