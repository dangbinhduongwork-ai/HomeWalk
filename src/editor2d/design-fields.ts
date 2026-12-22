import { createPropertyForm, type FormField } from './property-form';
import type { HouseFile, Stair, FurnitureItem } from '../schema/house-file';
import { kitchenSets, type KitchenDimensions } from './kitchen';
import { DEFAULT_RAIL_COLOR } from '../schema/furniture';
import { landscapeOptions } from '../schema/landscape';

type Values = Record<string, string | number | undefined>;
function choice(
  name: string,
  label: string,
  value: string,
  choices: Record<string, string>,
  section?: string,
): FormField {
  return {
    name,
    label,
    value,
    section,
    options: Object.entries(choices).map(([value, label]) => ({
      value,
      label,
    })),
  };
}
function optional(
  name: string,
  label: string,
  value?: number,
  placeholder = 'Tự động',
): FormField {
  return {
    name,
    label,
    value: String(value ?? ''),
    placeholder,
    unit: 'm',
    rule: 'optionalPositive',
  };
}
const finishes = { wood: 'Gỗ', stone: 'Đá', concrete: 'Bê tông' };
const tops = ['kitchen-counter', 'base-cabinet', 'island', 'cooktop'];
const cabinets = [
  'wardrobe',
  'base-cabinet',
  'wall-cabinet',
  'island',
  'kitchen-counter',
];
const plants = ['tree', 'shrub', 'planter'];

export function objectFields(item: FurnitureItem): FormField[] {
  const k = item.kind;
  const fields: FormField[] = [
    {
      name: 'name',
      label: 'Tên riêng',
      value: item.name ?? '',
      placeholder: 'Ví dụ: Kệ cạnh cửa',
      optionalText: true,
    },
    {
      name: 'elevation',
      label: 'Cách sàn',
      value: String(item.elevation ?? 0),
      unit: 'm',
      rule: 'nonNegative',
    },
  ];
  if (!plants.includes(k) && k !== 'person' && k !== 'glass-railing')
    fields.push(
      choice('finish', 'Vật liệu chính', item.finish ?? '', {
        '': 'Theo mẫu',
        ...finishes,
        paint: 'Sơn',
        metal: 'Kim loại',
        fabric: 'Vải',
        glass: 'Kính',
        ceramic: 'Sứ',
      }),
    );
  if (cabinets.includes(k)) {
    fields.push(
      choice(
        'front',
        'Mặt tủ',
        item.front ?? 'doors',
        { doors: 'Cánh mở', drawers: 'Ngăn kéo', open: 'Kệ mở' },
        'Cấu tạo tủ',
      ),
    );
  }
  if (cabinets.includes(k) || ['sofa', 'shelf', 'dining-table'].includes(k)) {
    const label =
      k === 'sofa'
        ? 'Số đệm ngồi'
        : k === 'dining-table'
          ? 'Số cặp ghế'
          : k === 'shelf'
            ? 'Số ô kệ'
            : 'Số cánh / ngăn';
    fields.push({
      ...optional('sections', label, item.sections),
      unit: undefined,
      integer: true,
      min: 1,
      max: 12,
    });
  }
  if (cabinets.includes(k) || k === 'fridge') {
    fields.push(
      choice('handles', 'Tay nắm', item.handles ?? 'bar', {
        bar: 'Thanh dài',
        knob: 'Núm',
        none: 'Không tay nắm',
      }),
    );
  }
  if (tops.includes(k)) {
    fields.push(
      choice(
        'topFinish',
        'Chất liệu mặt',
        item.topFinish ?? 'stone',
        { ...finishes, metal: 'Inox' },
        'Mặt bếp',
      ),
    );
    fields.push(optional('topThickness', 'Độ dày mặt', item.topThickness));
  }
  return fields;
}

export function objectDetails(
  item: FurnitureItem,
  v: Values,
): Partial<FurnitureItem> {
  const same = v.kind === item.kind;
  return {
    name: String(v.name ?? '').trim() || undefined,
    elevation: Number(v.elevation) || undefined,
    finish:
      same && v.finish ? (v.finish as FurnitureItem['finish']) : undefined,
    sections: same ? (v.sections as number | undefined) : undefined,
    topFinish: same ? (v.topFinish as FurnitureItem['topFinish']) : undefined,
    topThickness: same ? (v.topThickness as number | undefined) : undefined,
    front: same ? (v.front as FurnitureItem['front']) : undefined,
    handles: same ? (v.handles as FurnitureItem['handles']) : undefined,
  };
}

export function stairFields(stair: Stair, stepCount: number): FormField[] {
  const turn = stair.style === 'l-shape' || stair.style === 'u-shape';
  const fields: FormField[] = [
    {
      ...optional(
        'steps',
        'Số bậc (5–64)',
        stair.steps,
        'Tự động · ' + stepCount,
      ),
      section: 'Chia bậc',
      integer: true,
      min: 5,
      max: 64,
      unit: undefined,
    },
    choice('finish', 'Vật liệu bậc', stair.finish ?? 'concrete', {
      ...finishes,
      tile: 'Gạch men',
    }),
    optional(
      'treadThickness',
      'Độ dày bậc khi để gầm trống',
      stair.treadThickness,
      stair.style === 'spiral' ? 'Tự động' : 'Để trống cho bậc đặc',
    ),
  ];
  if (stair.style === 'spiral')
    fields.push({
      ...optional('sweep', 'Góc xoắn (90–350°)', stair.sweep, '297'),
      min: 90,
      max: 350,
      unit: '°',
    });
  if (stair.style === 'u-shape')
    fields.push({
      name: 'gap',
      label: 'Khe giữa hai vế',
      value: String(
        stair.gap ?? Math.min(0.22, Number((stair.width * 0.14).toFixed(4))),
      ),
      unit: 'm',
      rule: 'nonNegative',
    });
  if (turn) {
    fields.push({
      ...optional('flightSteps', 'Bậc trước chiếu nghỉ', stair.flightSteps),
      unit: undefined,
      min: 2,
      max: 61,
      integer: true,
    });
    fields.push(
      optional(
        'landing',
        stair.style === 'l-shape' ? 'Cạnh chiếu nghỉ' : 'Sâu chiếu nghỉ',
        stair.landing,
      ),
    );
    fields.push(
      choice('mirrored', 'Hướng rẽ từ tầng đi', stair.mirrored ? 'yes' : 'no', {
        no: 'Sang trái theo hướng đi',
        yes: 'Sang phải theo hướng đi',
      }),
    );
  }
  return fields;
}

export function railFields(stair: Stair): FormField[] {
  const color = stair.railColor ?? DEFAULT_RAIL_COLOR;
  const colors: Record<string, string> = {
    [DEFAULT_RAIL_COLOR]: 'Cánh gián',
    '#60341f': 'Nâu gụ',
    '#b66b32': 'Mật ong',
    '#7b3628': 'Đỏ sẫm',
  };
  if (!colors[color]) colors[color] = 'Tùy chỉnh · ' + color;

  const turn = stair.style === 'l-shape' || stair.style === 'u-shape';
  const fields: FormField[] = [
    choice(
      'railing',
      'Kiểu lan can',
      stair.railing ?? '',
      {
        '': 'Không có',
        glass: 'Kính hiện đại · Tay vịn mảnh',
        traditional: 'Gỗ tiện truyền thống Việt Nam',
        wood: 'Gỗ trơn',
        metal: 'Kim loại',
      },
      'Lan can',
    ),
    choice('railColor', 'Màu gỗ tiện', color, colors),
  ];
  if (stair.style !== 'spiral')
    fields.push(
      choice('railSide', 'Vị trí', stair.railSide ?? 'both', {
        auto: 'Bỏ lan can sát tường',
        both: turn ? 'Cả các cạnh sát tường' : 'Hai bên',
        ...(!turn && { left: 'Bên trái', right: 'Bên phải' }),
      }),
    );
  fields.push(optional('railHeight', 'Cao tay vịn', stair.railHeight, '0,90'));
  return fields;
}
export function stairDetails(
  stair: Stair,
  v: Values,
  count: number,
): Partial<Stair> {
  const same = (stair.style ?? 'straight') === v.style;
  return {
    steps:
      (v.steps as number | undefined) ??
      (same && v.flightSteps ? count : undefined),
    flightSteps: same ? (v.flightSteps as number | undefined) : undefined,
    gap: same ? (v.gap as number | undefined) : undefined,
    sweep: same ? (v.sweep as number | undefined) : undefined,
    finish: v.finish as Stair['finish'],
    treadThickness: v.treadThickness as number | undefined,
    landing: same ? (v.landing as number | undefined) : undefined,
    mirrored: (same && v.mirrored === 'yes') || undefined,
    railing: v.railing ? (v.railing as Stair['railing']) : undefined,
    railColor:
      v.railing === 'traditional' && v.railColor
        ? String(v.railColor)
        : stair.railColor,
    railSide: same ? (v.railSide as Stair['railSide']) : undefined,
    railHeight: v.railHeight as number | undefined,
  };
}

export function gardenForm(
  house: HouseFile,
  commit: (house: HouseFile) => boolean,
) {
  const settings = landscapeOptions(house.meta);
  const form = createPropertyForm({
    title: 'Sân vườn & ánh sáng',
    detail:
      'Cây lớn và cây nhỏ được bố trí trong bán kính 50 m tính từ tâm nhà. Đặt số cây về 0 để ẩn từng nhóm.',
    fields: [
      choice('lawn', 'Nền sân', settings.lawn ? 'yes' : 'no', {
        yes: 'Thảm cỏ',
        no: 'Màu nền sân',
      }),
      {
        name: 'trees',
        label: 'Cây nhỏ gần nhà (0–36)',
        integer: true,
        rule: 'nonNegative',
        max: 36,
        value: String(settings.trees),
      },
      {
        name: 'groveTrees',
        label: 'Cây lớn quanh nhà (0–160)',
        integer: true,
        rule: 'nonNegative',
        max: 160,
        value: String(settings.groveTrees ?? 0),
      },
      choice(
        'gardenPath',
        'Lối dạo & bồn cây',
        settings.gardenPath ? 'yes' : 'no',
        {
          yes: 'Hiện trên thảm cỏ',
          no: 'Ẩn',
        },
      ),
      choice(
        'extendRoad',
        'Đường trước nhà',
        settings.extendRoad ? 'yes' : 'no',
        {
          yes: 'Nối đến rìa vườn trong 3D',
          no: 'Theo chiều dài đã vẽ',
        },
      ),
      {
        name: 'sunAzimuth',
        label: 'Góc từ hướng Bắc',
        section: 'Mặt trời',
        rule: 'nonNegative',
        max: 360,
        value: String(settings.sunAzimuth),
        unit: '°',
      },
      {
        name: 'sunElevation',
        label: 'Góc cao (1–90°)',
        rule: 'positive',
        min: 1,
        max: 90,
        value: String(settings.sunElevation),
        unit: '°',
      },
    ],
    errorFallback: 'Thông số sân vườn không hợp lệ.',
    submitLabel: 'Áp dụng cho 3D',
    onSubmit: (v) =>
      commit({
        ...house,
        meta: {
          ...house.meta,
          landscape: {
            lawn: v.lawn === 'yes',
            trees: Number(v.trees),
            groveTrees: Number(v.groveTrees),
            gardenPath: v.gardenPath === 'yes',
            extendRoad: v.extendRoad === 'yes',
            sunAzimuth: Number(v.sunAzimuth),
            sunElevation: Number(v.sunElevation),
          },
        },
      }),
  });
  const times = document.createElement('div');
  times.className = 'editor-inline-actions';
  for (const [name, azimuth, height] of [
    ['Sáng', 90, 22],
    ['Trưa', 180, 73],
    ['Chiều', 270, 13],
  ] as const) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'editor-pill';
    button.textContent = name;
    button.onclick = () => {
      for (const [field, value] of [
        ['sunAzimuth', azimuth],
        ['sunElevation', height],
      ] as const) {
        const control = form.elements.namedItem(field);
        if (control instanceof HTMLInputElement) {
          control.value = String(value);
          control.setCustomValidity('');
        }
      }
      form.requestSubmit();
    };
    times.append(button);
  }
  form.querySelector('.editor-form-actions')?.before(times);
  return form;
}

export function kitchenForm(
  kind: string,
  dims: KitchenDimensions,
  apply: (next: KitchenDimensions) => void,
) {
  const set = kitchenSets.find((s) => s.kind === kind);
  if (!set) return;
  const fields: FormField[] = [
    {
      name: 'width',
      label: 'Dài dãy chính',
      rule: 'positive',
      unit: 'm',
      value: String(dims.width),
      min: 0.1,
    },
  ];
  if (kind !== 'set-i')
    fields.push({
      name: 'wing',
      label: 'Dài nhánh bên',
      rule: 'positive',
      unit: 'm',
      value: String(dims.wing),
      min: 0.1,
    });
  fields.push(
    {
      name: 'height',
      label: 'Cao mặt bếp',
      rule: 'positive',
      unit: 'm',
      value: String(dims.height),
      min: 0.1,
    },
    {
      name: 'rotation',
      label: 'Góc xoay',
      rule: 'any',
      unit: '°',
      value: String(dims.rotation),
    },
  );
  const form = createPropertyForm({
    title: set.label,
    detail:
      'Chỉnh kích thước rồi bấm vào mặt bằng tại tâm dãy chính. Các tủ và thiết bị sẽ thay đổi theo tỷ lệ.',
    fields,
    submitLabel: 'Cập nhật mẫu bếp',
    errorFallback: 'Kích thước bếp không hợp lệ.',
    onSubmit: (v) => {
      apply({
        width: Number(v.width),
        height: Number(v.height),
        wing: Number(v.wing ?? dims.wing),
        rotation: Number(v.rotation),
      });
      return true;
    },
  });
  form.addEventListener('change', () => {
    if (form.checkValidity()) form.requestSubmit();
  });
  return form;
}
