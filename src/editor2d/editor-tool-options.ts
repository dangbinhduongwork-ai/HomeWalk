import { FURNITURE_PRESETS } from '../schema/furniture';
import type { FurnitureItem, HouseFile, Point2D } from '../schema/house-file';
import { tools, type Tool } from './editor-ui';
import { newFurniture } from './edits';
import { STAIR_STYLES, type EditorDefaults } from './inspector';
import { kitchenLayout, kitchenSets, type KitchenDimensions } from './kitchen';
import type { MoveScope } from './plan-move';
import { createActionButton } from './property-form';
import type { SiteMode } from './site-panel';

export function placementKind(
  tool: Tool,
  kitchenKind: string,
  gardenKind: string,
  furnitureKind: string,
): string {
  return tool === 'kitchen'
    ? kitchenKind
    : tool === 'garden'
      ? gardenKind
      : tool === 'person'
        ? 'person'
        : furnitureKind;
}

export function placementItems(
  house: HouseFile,
  levelId: string,
  kind: string,
  point: Point2D,
  kitchenDimensions: KitchenDimensions,
): FurnitureItem[] {
  return kitchenSets.some((set) => set.kind === kind)
    ? kitchenLayout(house, levelId, kind, point, kitchenDimensions)
    : [newFurniture(house, levelId, kind, point)];
}

export type ToolOptionsContext = {
  toolOptions: HTMLElement;
  surface: HTMLElement;
  levelId: string;
  tool: Tool;
  siteMode: SiteMode;
  kitchenKind: string;
  gardenKind: string;
  defaults: EditorDefaults;
  onSelectSiteMode: (mode: SiteMode) => void;
  onSelectStairStyle: (style: EditorDefaults['stairStyle']) => void;
  onSelectKitchenKind: (kind: string) => void;
  onSelectGardenKind: (kind: string) => void;
  onSelectFurnitureKind: (kind: string) => void;
};

export function renderEditorToolOptions(ctx: ToolOptionsContext): void {
  const {
    toolOptions,
    surface,
    levelId,
    tool,
    siteMode,
    kitchenKind,
    gardenKind,
    defaults,
  } = ctx;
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
          ctx.onSelectSiteMode(mode);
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
  if (!levelId || !['stair', 'furniture', 'kitchen', 'garden'].includes(tool)) {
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
      btn.addEventListener('click', () => ctx.onSelectStairStyle(value));
      pills.push(btn);
    }
  } else {
    label.textContent =
      tool === 'kitchen'
        ? 'Nhà bếp'
        : tool === 'garden'
          ? 'Sân vườn'
          : 'Đồ nội thất';
    const category = tool === 'kitchen' || tool === 'garden' ? tool : undefined;
    const catalogue = FURNITURE_PRESETS.filter(
      (p) => p.kind !== 'person' && p.category === category,
    );
    const currentKind = placementKind(
      tool,
      kitchenKind,
      gardenKind,
      defaults.furnitureKind,
    );
    for (const { kind, label: text } of tool === 'kitchen'
      ? [...kitchenSets, ...catalogue]
      : catalogue) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'editor-pill';
      btn.textContent = text;
      btn.setAttribute('aria-pressed', String(currentKind === kind));
      btn.addEventListener('click', () => {
        if (tool === 'kitchen') ctx.onSelectKitchenKind(kind);
        else if (tool === 'garden') ctx.onSelectGardenKind(kind);
        else ctx.onSelectFurnitureKind(kind);
      });
      pills.push(btn);
    }
  }
  toolOptions.replaceChildren(...pills);
}

export type EditorHintState = {
  mobile: boolean;
  levelId: string;
  message: string;
  moveScope?: MoveScope;
  hasSelectedStair: boolean;
  hasSelection: boolean;
  tool: Tool;
  siteMode: SiteMode;
  start?: Point2D;
  measureEnd?: Point2D;
};

export function computeEditorHint(state: EditorHintState): string {
  const {
    mobile,
    levelId,
    message,
    moveScope,
    hasSelectedStair,
    hasSelection,
    tool,
    siteMode,
    start,
    measureEnd,
  } = state;
  if (mobile && levelId && !message) {
    if (moveScope) return 'Kéo trong khung để di chuyển mặt bằng.';
    if (hasSelectedStair) return 'Kéo nút ↻ để xoay cầu thang.';
    if (tool === 'select') {
      return hasSelection
        ? 'Chọn Thuộc tính để chỉnh chi tiết.'
        : 'Kéo vùng trống để dịch · Chụm để thu phóng';
    }
    if (tool === 'kitchen')
      return 'Chọn mẫu, chỉnh Thuộc tính rồi chạm để đặt bếp.';
    if (tool === 'site') {
      return siteMode === 'front'
        ? 'Mở Thuộc tính để thiết kế đường và sân.'
        : 'Chạm hai điểm để vẽ đường tim.';
    }
    if (tool === 'wall') {
      return start
        ? 'Chạm điểm cuối của tường.'
        : 'Chạm điểm đầu của tường · Tùy chọn để gióng góc';
    }
    if (tool === 'box' && start) return 'Chạm góc đối diện để tạo phòng.';
    if (tool === 'measure' && start && !measureEnd)
      return 'Chạm điểm thứ hai để đo.';
    return tools[tool].hint;
  }
  return (
    message ||
    (moveScope
      ? 'Kéo trong khung để di chuyển · Alt bỏ bắt lưới · Esc bỏ chọn · Ctrl+Z hoàn tác'
      : '') ||
    (hasSelectedStair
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
            : tools[tool].hint)
  );
}
