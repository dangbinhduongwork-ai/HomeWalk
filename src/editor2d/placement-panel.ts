import type { HouseFile } from '../schema/house-file';
import { furnitureFootprint } from '../schema/furniture';
import type { Selection } from './edits';
import { formatMeters, svgElement } from './floor-plan';
import { createPropertyForm } from './property-form';
import {
  placementPieces,
  roomEdges,
  fitToEdge,
  applyPlacement,
  type Placement,
} from './room-placement';

export function placementPanel(
  house: HouseFile,
  selection: Selection,
  commit: (h: HouseFile) => boolean,
  activeLevelId?: string,
) {
  const pieces = placementPieces(house, selection);
  if (!pieces.length) return [];
  const edges = roomEdges(house.rooms, pieces[0]!, activeLevelId);
  if (!edges.length) return [];
  const panel = document.createElement('details');
  panel.className = 'editor-placement';
  const toggle = document.createElement('summary');
  toggle.textContent = 'Căn theo góc phòng';
  const preview = svgElement('svg', {
    role: 'img',
    'aria-label': 'Vị trí dự kiến theo cạnh A đến B',
  });
  const status = document.createElement('p');
  status.className = 'editor-property-summary';
  status.setAttribute('aria-live', 'polite');
  const calculate = (v: Record<string, string | number | undefined>) =>
    fitToEdge(pieces, {
      edge: edges[Number(v.edge)]!,
      anchor: v.anchor as Placement['anchor'],
      offset: Number(v.offset),
      gap: Number(v.gap),
      turn: Number(v.turn),
    });
  const form = createPropertyForm({
    title: 'Đặt theo mép trong phòng',
    detail:
      'Đường đậm là cạnh đã chọn. Kiểm tra lại cửa và các đồ vật khác sau khi đặt.',
    fields: [
      {
        name: 'edge',
        label: 'Cạnh phòng',
        value: '0',
        options: edges.map(({ room, length, start, end }, i) => ({
          value: String(i),
          label:
            room.name +
            ' · ' +
            formatMeters(length) +
            ' · ' +
            (Math.abs(end[0] - start[0]) > Math.abs(end[1] - start[1])
              ? end[0] > start[0]
                ? '→'
                : '←'
              : end[1] > start[1]
                ? '↓'
                : '↑') +
            ' ' +
            (i + 1),
        })),
      },
      {
        name: 'anchor',
        label: 'Căn từ',
        value: 'a',
        options: [
          { value: 'a', label: 'Góc A' },
          { value: 'b', label: 'Góc B' },
          { value: 'center', label: 'Giữa cạnh' },
        ],
      },
      {
        name: 'offset',
        label: 'Cách góc',
        value: '0',
        rule: 'nonNegative',
        unit: 'm',
      },
      {
        name: 'gap',
        label: 'Cách mép tường',
        value: '0',
        rule: 'nonNegative',
        unit: 'm',
      },
      {
        name: 'turn',
        label: 'Xoay so với cạnh',
        value: '0',
        options: [0, 90, 180, 270].map((v) => ({
          value: String(v),
          label: v + '°',
        })),
      },
    ],
    submitLabel: 'Đặt theo cạnh',
    errorFallback:
      'Không thể đặt vừa trong phòng. Hãy đổi cạnh, góc xoay hoặc khoảng cách.',
    onSubmit: (values) => {
      const result = calculate(values);
      return result.fits && commit(applyPlacement(house, selection, result));
    },
  });
  form.querySelector('label')!.after(preview, status);
  function draw() {
    const anchor = form.elements.namedItem('anchor') as HTMLSelectElement;
    const offset = form.elements.namedItem('offset') as HTMLInputElement;
    offset.disabled = anchor.value === 'center';
    if (offset.disabled) offset.value = '0';
    preview.replaceChildren();
    status.textContent = '';
    form.querySelector('.editor-form-error')!.textContent = '';
    if (!form.checkValidity()) return;
    const values = Object.fromEntries(new FormData(form)) as Record<
      string,
      string
    >;
    const { moved, fits, width } = calculate(values);
    const { room, start, end } = edges[Number(values.edge)]!;
    const corners = room.polygon;
    const xs = corners.map((p) => p[0]),
      ys = corners.map((p) => p[1]);
    const x = Math.min(...xs),
      y = Math.min(...ys),
      w = Math.max(...xs) - x,
      h = Math.max(...ys) - y;
    const unit = Math.max(w, h) / 16;
    const color = fits ? '#0c7362' : '#b53823';
    preview.setAttribute(
      'viewBox',
      [x - unit * 2, y - unit * 2, w + 4 * unit, h + 4 * unit].join(' '),
    );
    preview.append(
      svgElement('polygon', {
        points: corners.join(' '),
        fill: '#f6faf8',
        stroke: '#859e98',
        'stroke-width': unit * 0.14,
      }),
    );
    for (const item of moved)
      preview.append(
        svgElement('polygon', {
          points: furnitureFootprint(item).join(' '),
          fill: color,
          'fill-opacity': 0.26,
          stroke: color,
          'stroke-width': unit * 0.09,
        }),
      );
    preview.append(
      svgElement('line', {
        x1: start[0],
        y1: start[1],
        x2: end[0],
        y2: end[1],
        stroke: '#164977',
        'stroke-width': unit * 0.32,
      }),
    );
    [start, end].forEach(([cx, cy], index) => {
      const label = svgElement('text', {
        x: cx,
        y: cy + unit * 0.43,
        'font-size': unit * 1.27,
        'text-anchor': 'middle',
        fill: 'white',
        'font-weight': 700,
      });
      label.textContent = index ? 'B' : 'A';
      preview.append(
        svgElement('circle', { cx, cy, r: unit * 0.95, fill: '#164977' }),
        label,
      );
    });
    status.style.color = color;
    status.textContent =
      'Rộng ' +
      formatMeters(width) +
      ' · ' +
      (fits ? 'Vừa trong phòng' : 'Vượt mép phòng hoặc cạnh đã chọn');
  }
  form.addEventListener('input', draw);
  panel.addEventListener('toggle', () => {
    if (panel.open) draw();
  });
  panel.append(toggle, form);
  return [panel];
}
