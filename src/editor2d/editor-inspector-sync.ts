import { furniturePreset } from '../schema/furniture';
import type { HouseFile, Level } from '../schema/house-file';
import { siteCaption } from '../schema/site';
import { kitchenForm } from './design-fields';
import type { Tool } from './editor-ui';
import {
  attachFurniture,
  duplicateLevel,
  duplicateSelection,
  furnitureSelection,
  removeLevel,
  removeSelection,
  selectedIds,
  splitWall,
  type Selection,
} from './edits';
import type { levelPlan } from './floor-plan';
import { captureDrafts, restoreDrafts } from './form-drafts';
import type { HouseStore } from './house-store';
import { renderInspector, type EditorDefaults } from './inspector';
import type { KitchenDimensions } from './kitchen';
import { showMovePanel } from './move-panel';
import { movePlan, type MoveScope } from './plan-move';
import { sitePanel, type SiteMode } from './site-panel';
import type { StairPivot } from './stair-rotation';

export type InspectorSyncContext = {
  store: HouseStore;
  surface: HTMLElement;
  inspector: HTMLElement;
  objects: HTMLSelectElement;
  isolate: HTMLButtonElement;
  levelId: string;
  activeLevel: Level | undefined;
  plan: ReturnType<typeof levelPlan>;
  frame:
    | { left: number; top: number; width: number; height: number }
    | undefined;
  tool: Tool;
  siteMode: SiteMode;
  kitchenKind: string;
  kitchenDimensions: KitchenDimensions;
  moveScope: MoveScope | undefined;
  multi: boolean;
  selection: Selection | undefined;
  defaults: EditorDefaults;
  stairPivot: StairPivot;
  setStairPivot: (next: StairPivot) => void;
  setKitchenDimensions: (dims: KitchenDimensions) => void;
  setSelection: (next: Selection | undefined) => void;
  setTool: (next: Tool) => void;
  setLevelId: (next: string) => void;
  setDefaults: (next: EditorDefaults) => void;
  chooseTool: (next: Tool) => void;
  selectModel: (scope?: MoveScope) => void;
  edit: (candidate: HouseFile, nextSelection?: Selection) => boolean;
  refreshPlan: () => void;
  fit: () => void;
  render: () => void;
  notify: (text: string) => void;
  drawOverlay: () => void;
};

const shown = new WeakMap<HTMLElement, string>();

// Rebuilding the panel for the same object keeps what the user is typing.
export function syncEditorInspector(ctx: InspectorSyncContext): void {
  const { inspector, levelId, tool, siteMode, kitchenKind, multi } = ctx;
  const subject = JSON.stringify([
    levelId,
    tool,
    siteMode,
    kitchenKind,
    multi,
    ctx.moveScope,
    ctx.selection,
  ]);
  const drafts =
    shown.get(inspector) === subject ? captureDrafts(inspector) : [];
  shown.set(inspector, subject);
  drawInspector(ctx);
  restoreDrafts(inspector, drafts);
}

function drawInspector(ctx: InspectorSyncContext): void {
  const {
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
  } = ctx;

  const options = [
    new Option(
      multi
        ? 'Thêm / bỏ món (' + selectedIds(selection).length + ' đã chọn)'
        : 'Đồ vật & cầu thang (' +
            (plan.furniture.length + plan.stairs.length) +
            ')',
      '',
    ),
  ];
  for (const stair of plan.stairs)
    options.push(new Option('Cầu thang · ' + stair.id, 'stairs:' + stair.id));
  const chosen = new Set(selectedIds(selection));
  for (const [i, item] of plan.furniture.entries())
    options.push(
      new Option(
        (multi && chosen.has(item.id) ? '✓ ' : '') +
          (i + 1) +
          '. ' +
          (item.name ?? furniturePreset(item.kind).label) +
          ' · ' +
          (item.elevation ?? 0) +
          ' m',
        'furniture:' + item.id,
      ),
    );
  for (const item of plan.site)
    options.push(new Option(siteCaption(item), 'site:' + item.id));
  objects.replaceChildren(...options);
  objects.hidden = options.length === 1 || tool === 'site';
  isolate.hidden =
    selection?.kind !== 'stairs' && selection?.kind !== 'furniture';
  if (
    selection?.kind === 'stairs' ||
    (!multi && selection?.kind === 'furniture' && !selection.others?.length)
  )
    objects.value = selection.kind + ':' + selection.id;
  if (selection?.kind === 'site') objects.value = 'site:' + selection.id;

  if (activeLevel && (tool === 'site' || selection?.kind === 'site')) {
    const selected =
      selection?.kind === 'site'
        ? plan.site.find((s) => s.id === selection?.id)
        : undefined;
    sitePanel(
      inspector,
      store.house,
      activeLevel,
      siteMode,
      selected,
      (next, id, refit) => {
        const previous = selection;
        const oldTool = tool;
        ctx.setSelection(id ? { kind: 'site', id } : undefined);
        ctx.setTool('select');
        const before = store.house;
        if (!store.commit(next)) {
          ctx.setSelection(previous);
          ctx.setTool(oldTool);
          ctx.notify(store.lastError || 'Không thể cập nhật đường và nền.');
          return false;
        }
        if (before === store.house) ctx.refreshPlan();
        if (refit) ctx.fit();
        ctx.notify(
          id
            ? 'Đã cập nhật đường và nền. Chọn Xem 3D để kiểm tra độ chênh.'
            : 'Đã xóa. Ctrl+Z để hoàn tác.',
        );
        return true;
      },
    );
  } else if (moveScope && activeLevel && frame) {
    const scope = moveScope;
    showMovePanel(
      inspector,
      scope,
      activeLevel.name,
      store.house.levels.length,
      frame,
      ctx.selectModel,
      (offset) => store.commit(movePlan(store.house, levelId, scope, offset)),
    );
  } else {
    renderInspector(
      inspector,
      store.house,
      selection,
      (house) => store.commit(house),
      {
        levelId,
        defaults,
        stairPivot,
        setStairPivot: (next) => {
          ctx.setStairPivot(next);
          ctx.drawOverlay();
        },
        garden: tool === 'garden',
        kitchen:
          tool === 'kitchen'
            ? kitchenForm(kitchenKind, kitchenDimensions, (dims) => {
                ctx.setKitchenDimensions(dims);
                ctx.drawOverlay();
                ctx.notify(
                  'Mẫu ' + dims.width + ' m · Bấm trên mặt bằng để đặt bếp.',
                );
              })
            : undefined,
        selectGroup: (ids) => {
          ctx.setSelection(furnitureSelection(ids));
          ctx.chooseTool('select');
          surface.focus({ preventScroll: true });
        },
        onAttach: (where) => {
          if (selection?.kind !== 'furniture') return;
          const item = plan.furniture.find((i) => i.id === selection?.id);
          if (!item) return;
          const result = attachFurniture(store.house, item, where);
          if (result) ctx.edit(result.house, result.selection);
        },
        onChangeDefaults: (next) => {
          ctx.setDefaults(next);
          ctx.render();
        },
        onDeleteSelection: () => {
          if (selection) ctx.edit(removeSelection(store.house, selection));
        },
        onDuplicateSelection: () => {
          if (!selection) return;
          const dup = duplicateSelection(store.house, selection);
          if (dup) ctx.edit(dup.house, dup.selection);
          else ctx.notify('Không đủ chỗ để nhân bản đối tượng này.');
        },
        onSplitWall: (wallId) => {
          const res = splitWall(store.house, wallId);
          if (res) {
            const before = store.house;
            ctx.edit(res.house, { kind: 'walls', id: res.wallIds[0] });
            if (store.house !== before) ctx.notify('Đã chia đôi đoạn tường.');
          } else {
            ctx.notify('Không thể chia đôi tường tại vị trí các ô cửa.');
          }
        },
        onRemoveLevel: (targetId) => {
          if (store.house.levels.length <= 1) return;
          ctx.setSelection(undefined);
          ctx.edit(removeLevel(store.house, targetId));
        },
        onDuplicateLevel: (sourceId) => {
          const res = duplicateLevel(store.house, sourceId);
          if (!res) return;
          const prevLevel = levelId;
          const prevSel = selection;
          ctx.setLevelId(res.level.id);
          ctx.setSelection(undefined);
          if (store.commit(res.house)) {
            ctx.fit();
            ctx.notify(`Đã nhân bản thành ${res.level.name}.`);
          } else {
            ctx.setLevelId(prevLevel);
            ctx.setSelection(prevSel);
            ctx.notify('Không thể nhân bản tầng.');
          }
        },
      },
    );
  }
}
