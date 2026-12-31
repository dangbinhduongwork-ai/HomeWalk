import { FURNITURE_PRESETS, furniturePreset } from '../schema/furniture';
import type { HouseFile } from '../schema/house-file';
import { objectDetails, objectFields } from './design-fields';
import {
  furnitureGroup,
  groupFurniture,
  rotateFurniture,
  selectedIds,
} from './edits';
import type { Selection } from './edits';
import { formatMeters } from './floor-plan';
import type { InspectorContext } from './inspector';
import { placementPanel } from './placement-panel';
import {
  colorControl,
  createActionButton,
  createPropertyForm,
} from './property-form';

export function renderFurnitureInspector(
  body: HTMLElement,
  house: HouseFile,
  selection: Extract<Selection, { kind: 'furniture' }>,
  commit: (house: HouseFile) => boolean,
  context: InspectorContext,
  wallSwatches: readonly string[],
  floorSwatches: readonly string[],
  withOptional: <T extends Record<string, unknown>, K extends keyof T>(
    entity: T,
    key: K,
    value: T[K] | undefined,
  ) => T,
): boolean {
  if (selection.others?.length) {
    const panel = document.createElement('div');
    panel.className = 'editor-properties';
    const title = document.createElement('h4');
    title.textContent =
      'Đã chọn ' + (1 + selection.others.length) + ' món nội thất';
    const detail = document.createElement('p');
    detail.className = 'editor-property-summary';
    detail.textContent =
      'Kéo cả nhóm hoặc dùng phím mũi tên để dịch theo lưới. Ctrl+C và Ctrl+V để sao chép sang tầng khác. Esc để bỏ chọn.';
    const primary = house.furniture.find((i) => i.id === selection.id);
    const members = primary ? furnitureGroup(house, primary) : [];
    const ids = new Set(selectedIds(selection));
    const linked =
      members.length === ids.size && members.every((i) => ids.has(i.id));
    panel.append(
      title,
      detail,
      createActionButton(
        linked ? 'Tách bộ' : 'Ghép thành bộ',
        'editor-button',
        () => commit(groupFurniture(house, selection, linked)),
      ),
      createActionButton('Xoay nhóm 90°', 'editor-button', () =>
        commit(rotateFurniture(house, selection, 90)),
      ),
      createActionButton(
        'Nhân bản nhóm',
        'editor-button',
        context.onDuplicateSelection,
      ),
      createActionButton(
        'Xóa nhóm',
        'editor-button editor-danger',
        context.onDeleteSelection,
      ),
    );
    body.replaceChildren(...placementPanel(house, selection, commit), panel);
    return true;
  }

  const item = house.furniture.find(({ id }) => id === selection.id);
  if (!item) return false;

  const preset = furniturePreset(item.kind);
  const isPerson = item.kind.trim().toLowerCase() === 'person';
  const kindOptions = FURNITURE_PRESETS.map(({ kind, label }) => ({
    value: kind,
    label,
  }));
  const actionsRow = document.createElement('div');
  actionsRow.className = 'editor-inline-actions';
  const rotateButton = createActionButton(
    'Xoay +90°',
    'editor-button editor-compact',
    () => {},
  );
  const duplicateButton = createActionButton(
    'Nhân bản',
    'editor-button editor-compact',
    context.onDuplicateSelection,
  );
  actionsRow.append(rotateButton, duplicateButton);
  if (!isPerson)
    actionsRow.append(
      createActionButton('Ghép bên cạnh', 'editor-button editor-compact', () =>
        context.onAttach('next'),
      ),
      createActionButton('Chồng lên trên', 'editor-button editor-compact', () =>
        context.onAttach('above'),
      ),
    );
  const resetHeightButton = isPerson
    ? createActionButton(
        'Chuẩn 1,65 m',
        'editor-button editor-compact',
        () => {},
      )
    : undefined;
  if (resetHeightButton) actionsRow.append(resetHeightButton);

  const form = createPropertyForm({
    title: item.name ?? preset.label,
    detail: `Đáy ${formatMeters(item.elevation ?? 0)} · Đỉnh ${formatMeters((item.elevation ?? 0) + item.size[2])} so với sàn`,
    fields: [
      {
        name: 'kind',
        label: 'Loại đồ',
        value: item.kind,
        options: kindOptions,
      },
      ...objectFields(item),
      {
        name: 'width',
        label: 'Chiều rộng',
        section: 'Kích thước & vị trí',
        value: String(item.size[0]),
        unit: 'm',
        rule: 'positive',
      },
      {
        name: 'depth',
        label: 'Chiều sâu',
        value: String(item.size[1]),
        unit: 'm',
        rule: 'positive',
      },
      {
        name: 'height',
        label: 'Chiều cao',
        value: String(item.size[2]),
        unit: 'm',
        rule: 'positive',
      },
      {
        name: 'rotationDeg',
        label: 'Góc xoay',
        value: String(item.rotationDeg),
        unit: '°',
        rule: 'any',
      },
      {
        name: 'positionX',
        label: 'Vị trí X',
        value: String(item.position[0]),
        unit: 'm',
        rule: 'any',
      },
      {
        name: 'positionY',
        label: 'Vị trí Y',
        value: String(item.position[1]),
        unit: 'm',
        rule: 'any',
      },
    ],
    extraControls: [actionsRow],
    errorFallback:
      'Kiểm tra kích thước. Độ dày mặt bếp phải nhỏ hơn chiều cao tủ.',
    onDelete: {
      label: isPerson ? 'Xóa người mẫu' : 'Xóa nội thất',
      onClick: context.onDeleteSelection,
    },
    onSubmit: (values) =>
      commit({
        ...house,
        furniture: house.furniture.map((entry) =>
          entry.id === item.id
            ? {
                ...item,
                ...objectDetails(item, values),
                kind: String(values.kind),
                rotationDeg: values.rotationDeg as number,
                position: [
                  values.positionX as number,
                  values.positionY as number,
                ],
                size: [
                  values.width as number,
                  values.depth as number,
                  values.height as number,
                ],
              }
            : entry,
        ),
      }),
  });
  rotateButton.addEventListener('click', () => {
    const rotationInput = form.elements.namedItem('rotationDeg');
    if (rotationInput instanceof HTMLInputElement) {
      const current = Number(rotationInput.value.trim());
      const base = Number.isFinite(current) ? current : item.rotationDeg;
      rotationInput.value = String((base + 90) % 360);
      rotationInput.setCustomValidity('');
    }
    form.requestSubmit();
  });
  resetHeightButton?.addEventListener('click', () => {
    for (const [fieldName, val] of [
      ['width', '0.48'],
      ['depth', '0.32'],
      ['height', '1.65'],
    ] as const) {
      const input = form.elements.namedItem(fieldName);
      if (input instanceof HTMLInputElement) {
        input.value = val;
        input.setCustomValidity('');
      }
    }
    form.requestSubmit();
  });
  const colorPanel = colorControl({
    label: isPerson
      ? 'Màu áo'
      : item.kind === 'glass-railing'
        ? 'Màu tay vịn'
        : 'Màu sắc',
    value: item.color,
    fallback: preset.defaultColor,
    swatches: isPerson ? wallSwatches : floorSwatches,
    onCommit: (nextColor) => {
      commit({
        ...house,
        furniture: house.furniture.map((entry) =>
          entry.id === item.id
            ? withOptional(entry, 'color', nextColor)
            : entry,
        ),
      });
    },
  });
  const members = furnitureGroup(house, item);
  const groupButton = createActionButton(
    'Chọn cả bộ (' + members.length + ')',
    'editor-button editor-compact',
    () => context.selectGroup(members.map((i) => i.id)),
  );
  body.replaceChildren(
    ...(members.length > 1 ? [groupButton] : []),
    ...placementPanel(house, selection, commit),
    form,
    colorPanel,
  );
  return true;
}
