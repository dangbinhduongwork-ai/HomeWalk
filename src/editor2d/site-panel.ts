import type { HouseFile, Level, SiteStrip } from '../schema/house-file';
import {
  streetEntry,
  changeStreetHeight,
  type StreetEntry,
} from '../schema/street-entry';
import { wallLength } from '../schema/geometry';
import { signedMeters, siteMaterials, siteNames } from '../schema/site';
import {
  createActionButton,
  createPropertyForm,
  type FormField,
} from './property-form';
import { frontageSettings, setFrontage, type Frontage } from './site-layout';
import { removeSelection } from './edits';
import { planBounds } from './geometry';
import { svgElement } from './floor-plan';

export type SiteMode = 'front' | SiteStrip['kind'];
const finishes = Object.entries(siteMaterials).map(([value, { label }]) => ({
  value,
  label,
}));
const meter = (
  name: string,
  label: string,
  value: number,
  positive = false,
  section?: string,
): FormField => ({
  name,
  label,
  value: String(+value.toFixed(6)),
  rule: positive ? 'positive' : 'any',
  unit: 'm',
  section,
});
const marks = (enabled: boolean): FormField => ({
  name: 'markings',
  label: 'Vạch kẻ đường',
  value: enabled ? 'yes' : 'no',
  options: [
    { value: 'yes', label: 'Có vạch tim và hai mép' },
    { value: 'no', label: 'Không kẻ vạch' },
  ],
});

function showSlope(form: HTMLFormElement, front: boolean) {
  const diagram = svgElement('svg', {
    viewBox: '0 0 210 76',
    'aria-hidden': 'true',
  });
  const output = document.createElement('output');
  const preview = document.createElement('div');
  preview.className = 'site-section';
  preview.append(diagram, output);
  form.querySelector('p')!.after(preview);
  const value = (name: string) =>
    Number((form.elements.namedItem(name) as HTMLInputElement).value);
  function draw() {
    const a = value(front ? 'yardHeight' : 'startHeight'),
      b = value(front ? 'roadHeight' : 'endHeight'),
      run = value(front ? 'rampLength' : 'length');
    const ratio = run > 0 ? (100 * (b - a)) / run : 0;
    const fmt = (n: number) =>
      n.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
    output.textContent =
      run > 0
        ? 'Chênh ' +
          fmt(Math.abs(b - a) * 100) +
          ' cm · Dốc ' +
          fmt(Math.abs(ratio)) +
          ' %'
        : 'Nhập chiều dài lớn hơn 0.';
    const high = Math.max(a, b, 0),
      low = Math.min(a, b, 0);
    const y = (h: number) => 24 + (30 * (high - h)) / Math.max(0.5, high - low);
    const left = y(a),
      right = y(b);
    diagram.replaceChildren(
      svgElement('path', {
        d: 'M6 ' + y(0) + ' H204',
        stroke: '#869b96',
        'stroke-dasharray': '3 3',
      }),
    );
    for (const [x, h, v, title] of [
      [6, left, a, front ? 'Sân' : 'Đầu'],
      [204, right, b, front ? 'Đường' : 'Cuối'],
    ] as const) {
      const t = svgElement('text', {
        x,
        y: h - 8,
        'text-anchor': x === 6 ? 'start' : 'end',
        fill: '#244b45',
        'font-size': 10,
        'font-weight': 600,
      });
      t.textContent = title + ' ' + signedMeters(v);
      diagram.append(t);
    }
    diagram.append(
      svgElement('path', {
        d: 'M6 ' + left + 'H57L150 ' + right + 'H204V69H6Z',
        fill: '#dce6dd',
      }),
      svgElement('path', {
        d: 'M6 ' + left + 'H57L150 ' + right + 'H204',
        stroke: '#227866',
        'stroke-width': 3,
        fill: 'none',
      }),
      svgElement('path', {
        d: 'M150 ' + right + 'H204',
        stroke: '#4a525a',
        'stroke-width': 4,
      }),
    );
  }
  form.addEventListener('input', draw);
  draw();
}

function entryForm(
  house: HouseFile,
  level: Level,
  entry: StreetEntry,
  commit: (h: HouseFile, id?: string) => boolean,
  editRoad: () => void,
) {
  const { stair, road } = entry;
  const upper = house.levels.find((l) => l.id === stair.toLevelId)!;
  const span = upper.elevation - level.elevation;
  const start = stair.startHeight!;
  const form = createPropertyForm({
    title: 'Lối vào ' + upper.name.toLowerCase(),
    detail:
      'Mốc 0 là sàn ' +
      level.name +
      '. Đổi cao độ đường sẽ nâng hoặc hạ cả sân và chân thang.',
    fields: [
      meter('height', 'Mặt đường so với sàn', start, true),
      {
        name: 'steps',
        label: 'Số bậc ngoài trời',
        value: String(
          stair.steps ?? Math.max(5, Math.ceil((span - start) / 0.18)),
        ),
        integer: true,
        rule: 'positive',
        min: 5,
        max: 64,
      },
    ],
    extraControls: [
      createActionButton(
        'Chỉnh riêng mặt đường',
        'editor-button editor-compact',
        editRoad,
      ),
    ],
    submitLabel: 'Cập nhật đường và thang',
    errorFallback:
      'Mặt đường cần cao hơn sàn tầng đi và thấp hơn sàn tầng đến.',
    onSubmit: (v) =>
      commit(
        changeStreetHeight(house, entry, Number(v.height), Number(v.steps)),
        road.id,
      ),
  });
  const section = document.createElement('div');
  section.className = 'site-section';
  const svg = svgElement('svg', {
    viewBox: '0 0 210 82',
    'aria-hidden': 'true',
  });
  const caption = document.createElement('output');
  section.append(svg, caption);
  form.querySelector('p')!.after(section);
  const number = (name: string) =>
    Number((form.elements.namedItem(name) as HTMLInputElement).value);
  function redraw() {
    const height = number('height'),
      n = number('steps');
    svg.replaceChildren();
    if (
      !(height > 0 && height < span && n >= 5 && n <= 64 && Number.isInteger(n))
    ) {
      caption.textContent = 'Kiểm tra cao độ và số bậc.';
      return;
    }
    const startY = 75 - (53 * height) / span;
    let path = 'M6 ' + startY + 'H62';
    for (let i = 1; i <= n; i++)
      path +=
        'V' + (startY - ((startY - 22) * i) / n) + 'H' + (62 + (86 * i) / n);
    path += 'H204';
    svg.append(
      svgElement('path', {
        d:
          path +
          (stair.treadThickness
            ? 'V26H148L62 ' +
              (startY + (stair.treadThickness * 53) / span) +
              'V75H6Z'
            : 'V75H6Z'),
        fill: '#dce6dd',
      }),
      svgElement('path', {
        d: path,
        stroke: '#217765',
        'stroke-width': 2,
        fill: 'none',
      }),
      svgElement('path', {
        d: 'M6 ' + startY + 'H35',
        stroke: '#48525a',
        'stroke-width': 4,
      }),
    );
    for (const [x, y, text] of [
      [6, startY - 8, 'Đường ' + signedMeters(height)],
      [204, 14, upper.name + ' ' + signedMeters(span)],
    ] as const) {
      const label = svgElement('text', {
        x,
        y,
        fill: '#244b45',
        'font-weight': 600,
        'font-size': 10,
        'text-anchor': x === 6 ? 'start' : 'end',
      });
      label.textContent = text;
      svg.append(label);
    }
    caption.textContent =
      'Lên ' +
      (span - height).toLocaleString('vi-VN') +
      ' m · ' +
      n +
      ' bậc × ' +
      (((span - height) * 100) / n).toLocaleString('vi-VN', {
        maximumFractionDigits: 1,
      }) +
      ' cm';
  }
  form.addEventListener('input', redraw);
  redraw();
  return form;
}

export function sitePanel(
  body: HTMLElement,
  house: HouseFile,
  level: Level,
  mode: SiteMode,
  selected: SiteStrip | undefined,
  commit: (h: HouseFile, id?: string, fit?: boolean) => boolean,
) {
  const datum =
    'Cao độ tính từ sàn ' +
    level.name +
    ' (' +
    signedMeters(level.elevation) +
    '). Số dương là cao hơn sàn.';
  const remove = (s: SiteStrip) =>
    commit(removeSelection(house, { kind: 'site', id: s.id }));
  const entry = streetEntry(house, level.id);
  if (
    entry &&
    ((!selected && mode === 'front') || selected?.id === entry.road.id)
  ) {
    body.replaceChildren(
      entryForm(house, level, entry, commit, () => renderStrip(entry.road)),
    );
    return;
  }
  if (selected && !selected.frontage) {
    renderStrip(selected);
    return;
  }
  function renderStrip(s: SiteStrip) {
    const dir =
      (Math.atan2(s.end[1] - s.start[1], s.end[0] - s.start[0]) * 180) /
      Math.PI;
    const form = createPropertyForm({
      title: s.name ?? siteNames[s.kind],
      detail: datum,
      fields: [
        meter('startHeight', 'Cao độ đầu A', s.startHeight),
        meter('endHeight', 'Cao độ cuối B', s.endHeight),
        meter('length', 'Chiều dài trên mặt bằng', wallLength(s), true),
        meter('width', 'Chiều rộng', s.width, true),
        {
          name: 'name',
          label: 'Tên hiển thị',
          value: s.name ?? '',
          optionalText: true,
        },
        {
          name: 'finish',
          label: 'Vật liệu',
          value: s.finish,
          options: finishes,
        },
        ...(s.kind === 'road' ? [marks(!!s.markings)] : []),
        meter('x', 'X điểm A', s.start[0], false, 'Vị trí và hướng'),
        meter('y', 'Y điểm A', s.start[1]),
        {
          name: 'angle',
          label: 'Góc từ trục ngang',
          value: String(+dir.toFixed(6)),
          unit: '°',
          rule: 'any',
        },
      ],
      errorFallback: 'Kiểm tra kích thước và tránh đặt chồng lên phòng.',
      onDelete: { label: 'Xóa', onClick: () => remove(s) },
      onSubmit: (v) => {
        const angle = (Number(v.angle) * Math.PI) / 180,
          len = Number(v.length),
          x = Number(v.x),
          y = Number(v.y);
        const changed: SiteStrip = {
          ...s,
          name: String(v.name ?? '').trim() || undefined,
          start: [x, y],
          end: [x + Math.cos(angle) * len, y + Math.sin(angle) * len],
          width: Number(v.width),
          startHeight: Number(v.startHeight),
          endHeight: Number(v.endHeight),
          finish: v.finish as SiteStrip['finish'],
          ...(s.kind === 'road' ? { markings: v.markings === 'yes' } : {}),
        };
        return commit(
          {
            ...house,
            site: house.site?.map((item) =>
              item.id === s.id ? changed : item,
            ),
          },
          s.id,
        );
      },
    });
    showSlope(form, false);
    body.replaceChildren(form);
    return;
  }
  if (!selected && mode !== 'front') {
    const note = document.createElement('p');
    note.className = 'editor-property-summary';
    note.textContent =
      'Bấm hai điểm A và B trên tim ' +
      siteNames[mode].toLowerCase() +
      '. Sau đó chỉnh bề rộng, cao độ từng đầu và vật liệu. Giữ Shift để gióng góc.';
    body.replaceChildren(note);
    return;
  }
  const p = frontageSettings(house, level.id);
  const group = house.site?.find((s) => s.levelId === level.id && s.frontage);
  const form = createPropertyForm({
    title: 'Đường trước nhà',
    detail: datum,
    fields: [
      meter('roadHeight', 'Mặt đường so với sàn', p.roadHeight),
      meter('yardHeight', 'Nền sân so với sàn', p.yardHeight),
      meter('rampLength', 'Chiều dài dốc trên mặt bằng', p.rampLength, true),
      {
        name: 'side',
        label: 'Phía mặt tiền trên bản vẽ',
        options: [
          { value: 'top', label: 'Phía trên' },
          { value: 'bottom', label: 'Phía dưới' },
          { value: 'left', label: 'Bên trái' },
          { value: 'right', label: 'Bên phải' },
        ],
        value: p.side,
      },
      meter('yardDepth', 'Chiều sâu sân', p.yardDepth, true, 'Sân và dốc'),
      meter('yardWidth', 'Bề ngang sân và dốc', p.yardWidth, true),
      {
        name: 'yardFinish',
        label: 'Vật liệu sân',
        options: finishes,
        value: p.yardFinish,
      },
      meter('roadWidth', 'Bề rộng đường', p.roadWidth, true, 'Mặt đường'),
      meter('roadLength', 'Chiều dài đường', p.roadLength, true),
      marks(p.markings),
    ],
    submitLabel: group ? 'Cập nhật cả bộ' : 'Tạo đường, dốc và sân',
    errorFallback:
      'Chiều dài đường phải đủ phủ ngang sân. Kiểm tra lại kích thước.',
    onSubmit: (v) => {
      if (Number(v.roadLength) < Number(v.yardWidth)) return false;
      const params: Frontage = { ...p, ...v, markings: v.markings === 'yes' };
      const result = setFrontage(house, level.id, params);
      return commit(
        result,
        result.site?.find((s) => s.levelId === level.id && s.frontage)?.id,
        true,
      );
    },
  });
  const field = (name: string) =>
    form.elements.namedItem(name) as HTMLInputElement;
  field('side').addEventListener('change', () => {
    const bounds = planBounds(house, level.id, false, false);
    if (!bounds) return;
    const width = ['left', 'right'].includes(field('side').value)
      ? bounds.height
      : bounds.width;
    field('yardWidth').value = String(+width.toFixed(3));
    field('roadLength').value = String(Math.max(width + 8, 16));
  });
  showSlope(form, true);
  body.replaceChildren(form);
  if (group) {
    const actions = document.createElement('div');
    actions.className = 'editor-inline-actions';
    const split = createActionButton(
      'Tách để sửa riêng',
      'editor-button editor-compact',
      () => {
        const site = house.site?.map((s) => {
          if (s.levelId !== level.id || !s.frontage) return s;
          const single = { ...s };
          delete single.frontage;
          return single;
        });
        commit({ ...house, site }, selected?.id ?? group.id);
      },
    );
    const del = createActionButton(
      'Xóa cả bộ',
      'editor-button editor-compact editor-danger',
      () => remove(group),
    );
    actions.append(split, del);
    form.querySelector('.editor-form-actions')!.before(actions);
  }
}
