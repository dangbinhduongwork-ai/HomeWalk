import { DEFAULT_FINISH_COLORS } from '../schema/finishes';
import { stairStart } from '../schema/geometry';
import type { HouseFile, StairStyle } from '../schema/house-file';
import { stairGeometryData } from '../schema/model-geometry';
import { streetEntry } from '../schema/street-entry';
import { railFields, stairDetails, stairFields } from './design-fields';
import { formatMeters } from './floor-plan';
import type { InspectorContext } from './inspector';
import { placementPanel } from './placement-panel';
import {
  colorControl,
  createActionButton,
  createPropertyForm,
} from './property-form';
import {
  normalizedAngle,
  rotateStair,
  stairPivotPoint,
  type StairPivot,
} from './stair-rotation';

const STAIR_STYLES: readonly { value: StairStyle; label: string }[] = [
  { value: 'straight', label: 'Thẳng' },
  { value: 'l-shape', label: 'Chữ L' },
  { value: 'u-shape', label: 'Chữ U' },
  { value: 'spiral', label: 'Xoắn ốc' },
];

export function renderStairInspector(
  body: HTMLElement,
  house: HouseFile,
  selection: { kind: 'stairs'; id: string },
  commit: (house: HouseFile) => boolean,
  context: InspectorContext,
  floorSwatches: readonly string[],
  withOptional: <T extends Record<string, unknown>, K extends keyof T>(
    entity: T,
    key: K,
    value: T[K] | undefined,
  ) => T,
): boolean {
  const stair = house.stairs.find(({ id }) => id === selection.id);
  if (!stair) return false;

  const from = house.levels.find(({ id }) => id === stair.levelId);
  const to = house.levels.find(({ id }) => id === stair.toLevelId);
  const rise =
    from && to ? to.elevation - stairStart(stair, from).elevation : 0;
  const stairData = stairGeometryData(stair, rise);
  const stepCount = stairData.spiral
    ? stairData.spiral.wedges.length
    : stairData.boxes.length;
  const levelOptions = house.levels.map(({ id, name }) => ({
    value: id,
    label: name,
  }));
  const rotateRow = document.createElement('div');
  rotateRow.className = 'stair-angle-actions';
  const duplicateButton = createActionButton(
    'Nhân bản',
    'editor-button editor-compact',
    context.onDuplicateSelection,
  );
  const pivotOptions = [
    { value: 'center', label: 'Giữa thang' },
    { value: 'from', label: 'Đầu thang ở tầng đi' },
    { value: 'to', label: 'Đầu thang ở tầng đến' },
  ];
  const form = createPropertyForm({
    title: 'Cầu thang',
    detail: `${stepCount} bậc · Mỗi bậc cao ${(Math.abs(rise) / Math.max(1, stepCount)).toFixed(3)} m · Chênh cao ${formatMeters(Math.abs(rise))}`,
    fields: [
      {
        name: 'pivot',
        label: 'Tâm xoay',
        value: context.stairPivot,
        options: pivotOptions,
      },
      {
        name: 'rotationDeg',
        label: 'Góc xoay',
        value: String(stair.rotationDeg),
        unit: '°',
        rule: 'any',
      },
      ...railFields(stair),
      {
        section: 'Hình dáng và kích thước',
        name: 'style',
        label: 'Kiểu cầu thang',
        value: stair.style ?? 'straight',
        options: STAIR_STYLES,
      },
      {
        name: 'levelId',
        label: 'Tầng đi',
        value: stair.levelId,
        options: levelOptions,
      },
      {
        name: 'toLevelId',
        label: 'Tầng đến',
        value: stair.toLevelId,
        options: levelOptions,
      },
      {
        name: 'startHeight',
        label: 'Chân thang cao hơn sàn tầng đi',
        value: String(stair.startHeight ?? 0),
        unit: 'm',
        rule: 'nonNegative',
      },
      {
        name: 'width',
        label: 'Chiều rộng',
        value: String(stair.width),
        unit: 'm',
        rule: 'positive',
      },
      {
        name: 'length',
        label: 'Chiều dài',
        value: String(stair.length),
        unit: 'm',
        rule: 'positive',
      },
      {
        name: 'positionX',
        label: 'Vị trí X',
        value: String(stair.position[0]),
        unit: 'm',
        rule: 'any',
      },
      {
        name: 'positionY',
        label: 'Vị trí Y',
        value: String(stair.position[1]),
        unit: 'm',
        rule: 'any',
      },
      ...stairFields(stair, stepCount),
    ],
    extraControls: [duplicateButton],
    errorFallback:
      'Kiểm tra hai tầng, kích thước, khe hở và chiếu nghỉ. Khi chia vế, hãy chừa ít nhất 2 bậc cho mỗi vế.',
    onDelete: {
      label: 'Xóa cầu thang',
      onClick: context.onDeleteSelection,
    },
    onSubmit: (values) => {
      const style = String(values.style) as StairStyle;
      return commit({
        ...house,
        stairs: house.stairs.map((item) => {
          if (item.id !== stair.id) return item;
          const rotated = rotateStair(
            stair,
            Number(values.rotationDeg),
            stairPivotPoint(stair, values.pivot as StairPivot, house.levels),
          );
          const next = {
            ...rotated,
            ...stairDetails(stair, values, stepCount),
            levelId: String(values.levelId),
            toLevelId: String(values.toLevelId),
            startHeight: Number(values.startHeight) || undefined,
            width: values.width as number,
            length: values.length as number,
            position: [
              rotated.position[0] +
                (Number(values.positionX) - stair.position[0]),
              rotated.position[1] +
                (Number(values.positionY) - stair.position[1]),
            ] as [number, number],
          };
          if (style === 'straight') delete next.style;
          else next.style = style;
          return next;
        }),
      });
    },
  });
  const angle = form.elements.namedItem('rotationDeg') as HTMLInputElement;
  const pivot = form.elements.namedItem('pivot') as HTMLSelectElement;
  pivot.addEventListener('change', () =>
    context.setStairPivot(pivot.value as StairPivot),
  );
  for (const [delta, text] of [
    [-90, '−90°'],
    [90, '+90°'],
    [180, '180°'],
    [0, 'Về 0°'],
  ] as const) {
    const button = createActionButton(text, 'editor-pill', () => {
      const base = Number.isFinite(angle.valueAsNumber)
        ? angle.valueAsNumber
        : stair.rotationDeg;
      angle.value = String(delta ? normalizedAngle(base + delta) : 0);
      angle.setCustomValidity('');
      form.requestSubmit();
    });
    button.title = delta ? 'Xoay ' + text : 'Đặt góc xoay về 0°';
    rotateRow.append(button);
  }
  const tip = document.createElement('p');
  tip.className = 'editor-property-summary';
  tip.textContent =
    'Kéo nút ↻ trên mặt bằng để xoay tự do. Giữ Shift để xoay từng 15°.';
  if (
    stair.startHeight &&
    house.site?.some(
      (strip) => strip.kind === 'road' && strip.levelId === stair.levelId,
    ) &&
    streetEntry(house, stair.levelId)?.stair.id !== stair.id
  ) {
    tip.classList.add('stair-disconnected');
    tip.textContent =
      'Thang đang lệch lối vào. Kiểm tra lại sân chân thang và sảnh, hoặc nhấn Ctrl+Z để hoàn tác.';
  }
  angle.closest('label')!.after(rotateRow, tip);
  const rails = form.elements.namedItem('railing') as HTMLSelectElement;
  const visibility = () => {
    for (const key of ['railHeight', 'railSide', 'railColor']) {
      const control = form.elements.namedItem(key);
      if (control instanceof HTMLElement) {
        const hidden =
          !rails.value ||
          (key === 'railColor' && rails.value !== 'traditional');
        control.closest('label')!.hidden = hidden;
        if (
          control instanceof HTMLInputElement ||
          control instanceof HTMLSelectElement
        )
          control.disabled = hidden;
      }
    }
  };
  rails.addEventListener('change', visibility);
  visibility();
  const colorPanel = colorControl({
    label: 'Màu cầu thang',
    value: stair.color,
    fallback: DEFAULT_FINISH_COLORS[stair.finish ?? 'concrete'],
    swatches: floorSwatches,
    onCommit: (nextColor) => {
      commit({
        ...house,
        stairs: house.stairs.map((item) =>
          item.id === stair.id ? withOptional(item, 'color', nextColor) : item,
        ),
      });
    },
  });
  body.replaceChildren(
    ...placementPanel(house, selection, commit, context.levelId),
    form,
    colorPanel,
  );
  return true;
}
