import {
  type FieldOption,
  createActionButton,
  createPropertyForm,
  colorControl,
} from './property-form';
import { gardenForm } from './design-fields';
import { GLASS_RAIL_COLOR } from '../schema/furniture';
import { roomMeasurements } from '../schema/surfaces';
import { wallLength } from '../schema/geometry';
import type { HouseFile, StairStyle } from '../schema/house-file';
import { DEFAULT_FINISH_COLORS, finishFor } from '../schema/finishes';
import {
  changeWalls,
  moveWallEndpoint,
  applyColorToLevelRooms,
  applyColorToLevelWalls,
  updateLevel,
} from './edits';
import type { Selection } from './edits';
import { formatArea, formatMeters } from './floor-plan';
import type { StairPivot } from './stair-rotation';
import { renderStairInspector } from './inspector-stair';
import { renderFurnitureInspector } from './inspector-furniture';

export type EditorDefaults = {
  wallThickness: number;
  wallMaterial: string;
  wallColor?: string;
  floorMaterial: string;
  floorColor?: string;
  stairStyle: StairStyle;
  stairColor?: string;
  furnitureKind: string;
};

export type InspectorContext = {
  levelId: string;
  defaults: EditorDefaults;
  stairPivot: StairPivot;
  setStairPivot: (pivot: StairPivot) => void;
  garden: boolean;
  kitchen?: HTMLElement;
  selectGroup: (ids: string[]) => void;
  onAttach: (placement: 'above' | 'next') => void;
  onChangeDefaults: (next: EditorDefaults) => void;
  onDeleteSelection: () => void;
  onDuplicateSelection: () => void;
  onSplitWall: (wallId: string) => void;
  onRemoveLevel: (levelId: string) => void;
  onDuplicateLevel: (levelId: string) => void;
};

export const STAIR_STYLES: readonly { value: StairStyle; label: string }[] = [
  { value: 'straight', label: 'Thẳng' },
  { value: 'l-shape', label: 'Chữ L' },
  { value: 'u-shape', label: 'Chữ U' },
  { value: 'spiral', label: 'Xoắn ốc' },
];

const WALL_MATERIALS: readonly FieldOption[] = [
  { value: 'gach', label: 'Gạch / sơn' },
  { value: 'gach-tran', label: 'Gạch trần' },
  { value: 'son', label: 'Sơn nước' },
  { value: 'da', label: 'Đá tự nhiên' },
  { value: 'be-tong', label: 'Bê tông' },
  { value: 'go', label: 'Gỗ ốp' },
  { value: 'gach-men', label: 'Gạch ốp' },
];

const FLOOR_MATERIALS: readonly FieldOption[] = [
  { value: 'gach', label: 'Gạch lát' },
  { value: 'gach-men', label: 'Gạch men' },
  { value: 'gach-chong-truot', label: 'Gạch chống trượt' },
  { value: 'go', label: 'Sàn gỗ' },
  { value: 'da', label: 'Đá marble' },
  { value: 'be-tong', label: 'Bê tông' },
];

const CEILING_MATERIALS: readonly FieldOption[] = [
  { value: '', label: 'Mặc định (sơn)' },
  { value: 'thach-cao', label: 'Trần thạch cao' },
  { value: 'son', label: 'Sơn trần' },
  { value: 'go', label: 'Trần gỗ' },
  { value: 'mai-tre', label: 'Mái che lấy sáng và nan tre' },
  { value: 'mai-bang', label: 'Mái bằng' },
  { value: 'be-tong', label: 'Bê tông' },
];

const WALL_SWATCHES = [
  '#ece0ce',
  '#f5f2eb',
  '#d8e2dc',
  '#cad2c5',
  '#d4a373',
  '#8d99ae',
  '#52796f',
];

const FLOOR_SWATCHES = [
  '#99b8ae',
  '#d9cbb8',
  '#9a603a',
  '#c49a6c',
  '#b5b8b1',
  '#7d8597',
  '#5c6b73',
];

const GROUND_SWATCHES = ['#bac9cb', '#a3b899', '#c9bfa7', '#9eb7c7', '#8d998d'];

function withOptional<T extends Record<string, unknown>, K extends keyof T>(
  entity: T,
  key: K,
  value: T[K] | undefined,
): T {
  const next = { ...entity };
  if (value !== undefined) next[key] = value;
  else delete next[key];
  return next;
}

export function renderInspector(
  body: HTMLElement,
  house: HouseFile,
  selection: Selection | undefined,
  commit: (house: HouseFile) => boolean,
  context: InspectorContext,
): void {
  if (context.kitchen && !selection) {
    body.replaceChildren(context.kitchen);
    return;
  }
  if (context.garden && !selection) {
    body.replaceChildren(gardenForm(house, commit));
    return;
  }
  if (selection?.kind === 'walls') {
    const wall = house.walls.find(({ id }) => id === selection.id);
    if (wall) {
      const level = house.levels.find(({ id }) => id === wall.levelId);
      const splitRow = document.createElement('div');
      splitRow.className = 'editor-inline-actions';
      splitRow.append(
        createActionButton(
          'Chia đôi tường',
          'editor-button editor-compact',
          () => context.onSplitWall(wall.id),
        ),
      );
      const form = createPropertyForm({
        title: 'Tường',
        detail: `Dài ${formatMeters(wallLength(wall))}`,
        fields: [
          {
            name: 'length',
            label: 'Chiều dài tim tường',
            value: String(Number(wallLength(wall).toPrecision(12))),
            unit: 'm',
            rule: 'positive',
          },
          {
            name: 'thickness',
            label: 'Độ dày',
            value: String(wall.thickness),
            unit: 'm',
            rule: 'positive',
          },
          {
            name: 'height',
            label: 'Chiều cao tường',
            value: wall.height !== undefined ? String(wall.height) : '',
            unit: 'm',
            rule: 'optionalPositive',
            placeholder: String(level?.height ?? 3),
          },
          {
            name: 'material',
            label: 'Vật liệu tường',
            value: wall.material,
            options: [
              ...WALL_MATERIALS,
              { value: 'glass-railing', label: 'Lan can kính hiện đại' },
            ],
          },
          {
            name: 'paintSides',
            label: 'Số mặt sơn trong dự toán',
            value: String(wall.paintSides ?? 2),
            options: [
              { value: '2', label: 'Hai mặt' },
              { value: '1', label: 'Một mặt' },
              { value: '0', label: 'Bỏ qua' },
            ],
          },
        ],
        extraControls: [splitRow],
        errorFallback:
          'Kiểm tra chiều dài, chiều cao, vị trí ô cửa và các tường liền kề.',
        onDelete: {
          label: 'Xóa tường',
          onClick: context.onDeleteSelection,
        },
        onSubmit: (values) => {
          const height = values.height as number | undefined;
          const nextWall = {
            ...wall,
            thickness: values.thickness as number,
            material: String(values.material),
          };
          if (
            nextWall.material !== wall.material &&
            [wall.material, nextWall.material].includes('glass-railing')
          )
            delete nextWall.color;
          if (
            nextWall.material === 'glass-railing' ||
            values.paintSides === '2'
          )
            delete nextWall.paintSides;
          else nextWall.paintSides = values.paintSides === '1' ? 1 : 0;
          if (nextWall.material === 'glass-railing' && height === undefined)
            nextWall.height = 1.1;
          else if (height !== undefined) nextWall.height = height;
          else delete nextWall.height;
          const length = values.length as number;
          const factor =
            Math.abs(length - wallLength(wall)) < 1e-9
              ? 1
              : length / wallLength(wall);
          const resized =
            factor === 1
              ? house
              : moveWallEndpoint(house, wall.id, 'end', [
                  wall.start[0] + (wall.end[0] - wall.start[0]) * factor,
                  wall.start[1] + (wall.end[1] - wall.start[1]) * factor,
                ]);
          if (factor !== 1 && resized === house) return false;
          const updated = resized.walls.map((item) =>
            item.id === wall.id ? { ...nextWall, end: item.end } : item,
          );
          return commit(changeWalls(resized, updated, wall.levelId));
        },
      });
      const colorPanel = colorControl({
        label: wall.material === 'glass-railing' ? 'Màu tay vịn' : 'Màu tường',
        value: wall.color,
        fallback:
          wall.material === 'glass-railing'
            ? GLASS_RAIL_COLOR
            : DEFAULT_FINISH_COLORS[finishFor(wall.material, 'paint')],
        swatches: WALL_SWATCHES,
        onCommit: (nextColor) => {
          commit({
            ...house,
            walls: house.walls.map((item) =>
              item.id === wall.id
                ? withOptional(item, 'color', nextColor)
                : item,
            ),
          });
        },
        extraAction: {
          label:
            wall.material === 'glass-railing'
              ? 'Tô các lan can cùng tầng'
              : 'Áp dụng cả tầng',
          onClick: () =>
            commit(
              applyColorToLevelWalls(
                house,
                wall.levelId,
                wall.color,
                wall.material === 'glass-railing',
              ),
            ),
        },
      });
      body.replaceChildren(form, colorPanel);
      return;
    }
  }

  if (selection?.kind === 'openings') {
    const opening = house.openings.find(({ id }) => id === selection.id);
    if (opening) {
      const duplicateRow = document.createElement('div');
      duplicateRow.className = 'editor-inline-actions';
      duplicateRow.append(
        createActionButton(
          'Nhân bản',
          'editor-button editor-compact',
          context.onDuplicateSelection,
        ),
      );
      const form = createPropertyForm({
        title: opening.type === 'door' ? 'Cửa đi' : 'Cửa sổ',
        detail: `Cách đầu tường ${formatMeters(opening.offset)}`,
        fields: [
          {
            name: 'offset',
            label: 'Vị trí từ đầu tường',
            value: String(opening.offset),
            unit: 'm',
            rule: 'nonNegative',
          },
          {
            name: 'width',
            label: 'Chiều rộng',
            value: String(opening.width),
            unit: 'm',
            rule: 'positive',
          },
          {
            name: 'height',
            label: 'Chiều cao',
            value: String(opening.height),
            unit: 'm',
            rule: 'positive',
          },
          ...(opening.type === 'door'
            ? [
                {
                  name: 'doorSwing',
                  label: 'Cánh cửa',
                  value:
                    opening.doorStyle === 'passage' ||
                    opening.doorStyle === 'sliding'
                      ? opening.doorStyle
                      : opening.doorStyle === 'solid'
                        ? 'solid-' + opening.doorSwing
                        : (opening.doorSwing ?? ''),
                  options: [
                    { value: '', label: 'Chỉ khung cửa' },
                    { value: 'passage', label: 'Lối thông rộng, không cánh' },
                    { value: 'sliding', label: 'Cửa kính lùa một cánh' },
                    { value: 'solid-inward', label: 'Cửa gỗ kín mở vào trong' },
                    { value: 'solid-outward', label: 'Cửa gỗ kín mở ra ngoài' },
                    { value: 'inward', label: 'Một cánh mở vào trong' },
                    { value: 'outward', label: 'Một cánh mở ra ngoài' },
                  ],
                },
              ]
            : []),
          {
            name: 'sillHeight',
            label: 'Cao độ mép dưới',
            value: String(opening.sillHeight),
            unit: 'm',
            rule: 'nonNegative',
          },
        ],
        extraControls: [duplicateRow],
        errorFallback:
          'Kích thước không hợp lệ. Ô cửa phải nằm trong tường và không chồng lên ô cửa khác.',
        onDelete: {
          label: 'Xóa ô cửa',
          onClick: context.onDeleteSelection,
        },
        onSubmit: (values) =>
          commit({
            ...house,
            openings: house.openings.map((item) =>
              item.id === opening.id
                ? {
                    ...opening,
                    offset: values.offset as number,
                    width: values.width as number,
                    height: values.height as number,
                    sillHeight: values.sillHeight as number,
                    doorStyle:
                      values.doorSwing === 'passage' ||
                      values.doorSwing === 'sliding'
                        ? values.doorSwing
                        : String(values.doorSwing).startsWith('solid-')
                          ? 'solid'
                          : undefined,
                    doorSwing:
                      values.doorSwing === 'solid-outward' ||
                      values.doorSwing === 'outward'
                        ? 'outward'
                        : values.doorSwing === 'solid-inward' ||
                            values.doorSwing === 'inward'
                          ? 'inward'
                          : undefined,
                  }
                : item,
            ),
          }),
      });
      body.replaceChildren(form);
      return;
    }
  }

  if (selection?.kind === 'rooms') {
    const room = house.rooms.find(({ id }) => id === selection.id);
    if (room) {
      const form = createPropertyForm({
        title: 'Phòng',
        detail: `Sàn ${formatArea(roomMeasurements(house).get(room.id)!.floorArea)} · Trần ${formatArea(roomMeasurements(house).get(room.id)!.ceilingArea)}`,
        fields: [
          { name: 'name', label: 'Tên phòng', value: room.name },
          {
            name: 'floorMaterial',
            label: 'Vật liệu sàn',
            value: room.floorMaterial,
            options: FLOOR_MATERIALS,
          },
          {
            name: 'ceilingMaterial',
            label: 'Vật liệu trần',
            value: room.ceilingMaterial ?? '',
            options: CEILING_MATERIALS,
          },
          {
            name: 'paintCeiling',
            label: 'Sơn trần trong dự toán',
            value: String(room.paintCeiling ?? 'auto'),
            options: [
              { value: 'auto', label: 'Theo vật liệu' },
              { value: 'true', label: 'Tính sơn' },
              { value: 'false', label: 'Bỏ qua' },
            ],
          },
        ],
        errorFallback: 'Không thể lưu thông tin phòng.',
        onDelete: {
          label: 'Xóa phòng',
          onClick: context.onDeleteSelection,
        },
        onSubmit: (values) => {
          const ceilingMaterial = String(values.ceilingMaterial ?? '').trim();
          const nextRoom = {
            ...room,
            name: String(values.name),
            floorMaterial: String(values.floorMaterial),
          };
          if (values.paintCeiling === 'auto') delete nextRoom.paintCeiling;
          else nextRoom.paintCeiling = values.paintCeiling === 'true';
          if (ceilingMaterial) nextRoom.ceilingMaterial = ceilingMaterial;
          else delete nextRoom.ceilingMaterial;
          return commit({
            ...house,
            rooms: house.rooms.map((item) =>
              item.id === room.id ? nextRoom : item,
            ),
          });
        },
      });
      const floorColorPanel = colorControl({
        label: 'Màu nền sàn',
        value: room.floorColor,
        fallback: DEFAULT_FINISH_COLORS[finishFor(room.floorMaterial, 'tile')],
        swatches: FLOOR_SWATCHES,
        onCommit: (nextColor) => {
          commit({
            ...house,
            rooms: house.rooms.map((item) =>
              item.id === room.id
                ? withOptional(item, 'floorColor', nextColor)
                : item,
            ),
          });
        },
        extraAction: {
          label: 'Áp dụng cả tầng',
          onClick: () =>
            commit(
              applyColorToLevelRooms(house, room.levelId, room.floorColor),
            ),
        },
      });
      const ceilingColorPanel = colorControl({
        label: 'Màu trần',
        value: room.ceilingColor,
        fallback:
          DEFAULT_FINISH_COLORS[finishFor(room.ceilingMaterial, 'paint')],
        swatches: WALL_SWATCHES,
        onCommit: (nextColor) => {
          commit({
            ...house,
            rooms: house.rooms.map((item) =>
              item.id === room.id
                ? withOptional(item, 'ceilingColor', nextColor)
                : item,
            ),
          });
        },
      });
      body.replaceChildren(form, floorColorPanel, ceilingColorPanel);
      return;
    }
  }

  if (
    selection?.kind === 'stairs' &&
    renderStairInspector(
      body,
      house,
      { kind: 'stairs', id: selection.id },
      commit,
      context,
      FLOOR_SWATCHES,
      withOptional,
    )
  ) {
    return;
  }

  if (
    selection?.kind === 'furniture' &&
    renderFurnitureInspector(
      body,
      house,
      selection,
      commit,
      context,
      WALL_SWATCHES,
      FLOOR_SWATCHES,
      withOptional,
    )
  ) {
    return;
  }

  const nodes: HTMLElement[] = [];
  const level = house.levels.find(({ id }) => id === context.levelId);
  if (level) {
    const shiftLabel = document.createElement('label');
    shiftLabel.className = 'editor-checkbox';
    const shiftBox = document.createElement('input');
    shiftBox.type = 'checkbox';
    shiftBox.checked = true;
    shiftLabel.append(shiftBox, 'Tự động chỉnh cao độ tầng trên');

    const levelActions = document.createElement('div');
    levelActions.className = 'editor-inline-actions';
    levelActions.append(
      createActionButton('Nhân bản tầng', 'editor-button editor-compact', () =>
        context.onDuplicateLevel(level.id),
      ),
    );

    nodes.push(
      createPropertyForm({
        title: 'Cài đặt tầng hiện tại',
        detail: `Mặt sàn ${formatMeters(level.elevation)} · Trần ${formatMeters(level.elevation + level.height)}`,
        fields: [
          { name: 'name', label: 'Tên tầng', value: level.name },
          {
            name: 'height',
            label: 'Chiều cao tầng',
            value: String(level.height),
            unit: 'm',
            rule: 'positive',
          },
          {
            name: 'elevation',
            label: 'Cao độ sàn',
            value: String(level.elevation),
            unit: 'm',
            rule: 'any',
          },
          {
            name: 'floorThickness',
            label: 'Độ dày sàn',
            value: String(level.floorThickness),
            unit: 'm',
            rule: 'nonNegative',
          },
        ],
        extraControls: [shiftLabel, levelActions],
        errorFallback:
          'Không thể cập nhật độ cao tầng (kiểm tra ô cửa vượt quá chiều cao tường).',
        onDelete: {
          label: 'Xóa tầng',
          disabled: house.levels.length <= 1,
          onClick: () => context.onRemoveLevel(level.id),
        },
        onSubmit: (values) =>
          commit(
            updateLevel(
              house,
              level.id,
              {
                name: String(values.name),
                height: values.height as number,
                elevation: values.elevation as number,
                floorThickness: values.floorThickness as number,
              },
              shiftBox.checked,
            ),
          ),
      }),
    );
  }

  const divider = document.createElement('div');
  divider.className = 'editor-section-divider';
  nodes.push(divider);

  nodes.push(
    createPropertyForm({
      title: 'Màu sắc & Mặc định',
      detail: 'Áp dụng cho tường, sàn mới hoặc toàn bộ tầng đang chọn.',
      fields: [
        { name: 'houseName', label: 'Tên ngôi nhà', value: house.meta.name },
        {
          name: 'wallThickness',
          label: 'Độ dày tường mặc định',
          value: String(context.defaults.wallThickness),
          unit: 'm',
          rule: 'positive',
        },
        {
          name: 'wallMaterial',
          label: 'Vật liệu tường mặc định',
          value: context.defaults.wallMaterial,
          options: WALL_MATERIALS,
        },
        {
          name: 'floorMaterial',
          label: 'Vật liệu sàn mặc định',
          value: context.defaults.floorMaterial,
          options: FLOOR_MATERIALS,
        },
      ],
      errorFallback: 'Thông tin mặc định không hợp lệ.',
      onSubmit: (values) => {
        context.onChangeDefaults({
          ...context.defaults,
          wallThickness: values.wallThickness as number,
          wallMaterial: String(values.wallMaterial),
          floorMaterial: String(values.floorMaterial),
        });
        return commit({
          ...house,
          meta: { ...house.meta, name: String(values.houseName) },
        });
      },
    }),
  );

  nodes.push(
    colorControl({
      label: 'Màu tường mặc định',
      value: context.defaults.wallColor,
      fallback:
        DEFAULT_FINISH_COLORS[
          finishFor(context.defaults.wallMaterial, 'paint')
        ],
      swatches: WALL_SWATCHES,
      onCommit: (wallColor) => {
        context.onChangeDefaults({ ...context.defaults, wallColor });
      },
      ...(level
        ? {
            extraAction: {
              label: 'Tô tất cả tường tầng này',
              onClick: () =>
                commit(
                  applyColorToLevelWalls(
                    house,
                    level.id,
                    context.defaults.wallColor,
                  ),
                ),
            },
          }
        : {}),
    }),
  );

  nodes.push(
    colorControl({
      label: 'Màu nền sàn mặc định',
      value: context.defaults.floorColor,
      fallback:
        DEFAULT_FINISH_COLORS[
          finishFor(context.defaults.floorMaterial, 'tile')
        ],
      swatches: FLOOR_SWATCHES,
      onCommit: (floorColor) => {
        context.onChangeDefaults({ ...context.defaults, floorColor });
      },
      ...(level
        ? {
            extraAction: {
              label: 'Tô tất cả nền tầng này',
              onClick: () =>
                commit(
                  applyColorToLevelRooms(
                    house,
                    level.id,
                    context.defaults.floorColor,
                  ),
                ),
            },
          }
        : {}),
    }),
  );

  nodes.push(
    colorControl({
      label: 'Màu nền sân (3D & bản vẽ)',
      value: house.meta.groundColor,
      fallback: '#bac9cb',
      swatches: GROUND_SWATCHES,
      onCommit: (groundColor) => {
        const meta = { ...house.meta };
        if (groundColor) meta.groundColor = groundColor;
        else delete meta.groundColor;
        commit({ ...house, meta });
      },
    }),
  );

  body.replaceChildren(...nodes);
}
