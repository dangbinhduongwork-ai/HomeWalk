import { AUTOSAVE_KEY, HouseStore } from './editor2d/house-store';
import { featuredId, linkedSample } from './editor2d/sample-catalog';
import type { HouseFile } from './schema/house-file';
import { selectionLevel } from './schema/house-selection';
import type { HouseSelection } from './schema/house-selection';
import { setupTabs } from './ui/tabs';
import './ui/styles.css';
import './ui/mobile.css';

function getElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element: ${id}`);
  return element;
}

const heading = getElement('house-name');
const editor = getElement('editor-preview');
const walk = getElement('walk-preview');
const walkPanel = getElement('walk');
// A shared sample opens its own working copy, separate from the main autosave.
const sample = linkedSample(location.search);
const prefix = sample ? `sample.${sample.id}.` : '';
const query = new URLSearchParams(location.search);
const tour = sample ? query.get('xem') === '3d' : !query.has('du-an');
const editUrl = sample ? '?mau=' + sample.id : '?du-an=1';

// Don't parse a potentially large or damaged private draft on the public tour.
function hasDraft() {
  try {
    return window.localStorage.getItem(prefix + AUTOSAVE_KEY) !== null;
  } catch {
    return false;
  }
}
const resume = tour && hasDraft();
const store = new HouseStore(
  resume
    ? undefined
    : {
        getItem: (key) => window.localStorage.getItem(prefix + key),
        setItem: (key, value) =>
          window.localStorage.setItem(prefix + key, value),
      },
);
let published: HouseFile | undefined;
heading.textContent = store.house.meta.name;

function showNotice(message: string) {
  document.querySelector('.app-notice')?.remove();
  const banner = document.createElement('div');
  banner.className = 'app-notice';
  banner.setAttribute('role', 'alert');
  const text = document.createElement('span');
  text.textContent = message;
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.setAttribute('aria-label', 'Đóng thông báo');
  dismiss.textContent = '×';
  dismiss.addEventListener('click', () => banner.remove());
  banner.append(text, dismiss);
  document.querySelector('.site-header')?.after(banner);
}

let userNavigated = false;

let levelId = store.house.levels[0]?.id ?? '';
let activeTab = 'editor-tab';
let loadingWalk = false;
let split = false;
let pendingModel = false;
let inspection: { keys: string[]; rotation: number } | undefined;
let pendingReset = false;
let pendingEditorSelect:
  | {
      selection: { kind: 'furniture' | 'stairs' | 'site'; id: string };
      level: string;
    }
  | undefined;
let activePreviewLevel: string | undefined;
function splitVisible() {
  return split && activeTab === 'editor-tab';
}
function visible3d() {
  return activeTab === 'walk-tab' || splitVisible();
}

let selection: HouseSelection | undefined;
let selectedFromBlueprint = false;
let revealBlueprint = false;
let resetBlueprint = false;
let editPanel:
  | ReturnType<typeof import('./editor2d/editor').mountEditor>
  | undefined;
let editorPromise: Promise<void> | undefined;
let splitButton: HTMLElement | undefined;
let live: HTMLElement | undefined;
let walkPreview:
  | Awaited<ReturnType<typeof import('./view3d/room-preview').mountRoomPreview>>
  | undefined;

function openTab(id: string) {
  const tab = getElement(id);
  tab.click();
  tab.focus();
}

function ensureEditor(): Promise<void> {
  if (editorPromise) return editorPromise;
  editorPromise = (async () => {
    try {
      const { mountEditor } = await import('./editor2d/editor');
      editPanel = mountEditor(
        editor,
        store,
        (activeLevel) => {
          levelId = activeLevel;
          heading.textContent = store.house.meta.name;
          if (splitVisible() && walkPreview && activePreviewLevel !== levelId) {
            queueMicrotask(() => syncPreview());
          }
        },
        () => openTab('walk-tab'),
        (keys, rotation) => {
          selection = undefined;
          selectedFromBlueprint = false;
          revealBlueprint = false;
          inspection = { keys, rotation };
          if (!split) splitButton?.click();
          else syncPreview();
        },
      );
      splitButton = getElement('editor-split');
      live = getElement('editor-live');
      splitButton.addEventListener('click', () => {
        split = !split;
        splitButton?.setAttribute('aria-pressed', String(split));
        editor.classList.toggle('dual', split);
        if (live) live.hidden = !split;
        refreshPreviews();
        requestAnimationFrame(() => editPanel?.fit());
      });
      if (pendingEditorSelect) {
        const pending = pendingEditorSelect;
        pendingEditorSelect = undefined;
        editPanel.selectObject(pending.selection, pending.level);
      }
      if (splitVisible()) refreshPreviews();
    } catch (error) {
      editorPromise = undefined;
      console.error('Failed to load editor', error);
      editor.textContent =
        'Không tải được trình chỉnh sửa. Hãy kiểm tra kết nối rồi mở lại mục này.';
    }
  })();
  return editorPromise;
}

getElement('browse-samples').addEventListener('click', () => {
  userNavigated = true;
  void ensureEditor().then(() => {
    editPanel?.browseSamples({
      current:
        activeTab === 'walk-tab' && store.house === published
          ? (sample?.id ?? featuredId)
          : undefined,
      newTab: store.saveStatus === 'failed' || store.saveStatus === 'conflict',
    });
  });
});

let blueprint:
  | ReturnType<typeof import('./blueprint/blueprint-preview').mountBlueprint>
  | undefined;
let takeoff:
  | ReturnType<typeof import('./takeoff/panel').mountTakeoff>
  | undefined;
const loadingPanels = new Set<string>();
async function loadPanel(tab: string) {
  if (loadingPanels.has(tab)) return;
  const container = getElement(
    tab === 'blueprint-tab' ? 'blueprint-preview' : 'takeoff-preview',
  );
  loadingPanels.add(tab);
  container.textContent = 'Đang tải…';
  try {
    if (tab === 'blueprint-tab') {
      const { mountBlueprint } = await import('./blueprint/blueprint-preview');
      blueprint = mountBlueprint(
        container,
        (next) => {
          selection = next;
          selectedFromBlueprint = Boolean(selection);
          blueprint?.setSelection(selection);
        },
        () => openTab('walk-tab'),
      );
      if (activeTab === tab) refreshBlueprint();
    } else {
      const { mountTakeoff } = await import('./takeoff/panel');
      takeoff = mountTakeoff(container);
      if (activeTab === tab) takeoff.update(store.house);
    }
  } catch (error) {
    console.error(error);
    container.textContent =
      'Không tải được công cụ. Hãy kiểm tra kết nối rồi mở lại mục này.';
  } finally {
    loadingPanels.delete(tab);
  }
}
function refreshPanel() {
  if (activeTab === 'blueprint-tab' && blueprint) refreshBlueprint();
  else if (activeTab === 'takeoff-tab' && takeoff) takeoff.update(store.house);
  else if (activeTab === 'blueprint-tab' || activeTab === 'takeoff-tab')
    void loadPanel(activeTab);
}

if (resume) {
  const label = getElement('editor-label');
  label.textContent = 'Bản đang sửa';
  getElement('editor-tab').title = 'Tiếp tục dự án đã lưu trên máy này';
}
setupTabs(
  getElement('view-tabs'),
  (tab) => {
    userNavigated = true;
    if (tour && tab.id === 'editor-tab') {
      // Switching to the editor keeps selected objects and the live 3D view.
      // Refreshing the editing URL will reopen this visitor's private draft.
      history.replaceState(null, '', editUrl);
    }
    activeTab = tab.id;
    refreshPreviews();
  },
  (tab) => {
    if (tour && resume && tab.id === 'editor-tab') {
      location.assign(editUrl);
      return false;
    }
    return true;
  },
);

function syncPreview() {
  if (!walkPreview || !visible3d()) return;
  if (pendingModel) {
    walkPreview.update(store.house, pendingReset);
    pendingModel = pendingReset = false;
  }
  const revealWalk = activeTab === 'walk-tab' && selectedFromBlueprint;
  walkPreview.setSelection(selection, revealWalk);
  if (revealWalk) selectedFromBlueprint = false;
  if (
    splitVisible() &&
    activePreviewLevel !== levelId &&
    !walkPreview.isWalking()
  ) {
    walkPreview.focusLevel(levelId);
    activePreviewLevel = levelId;
  }
  if (inspection && splitVisible()) {
    walkPreview.inspect(inspection.keys, inspection.rotation);
    inspection = undefined;
  }
}

store.subscribe((change) => {
  heading.textContent = store.house.meta.name;
  if (change === 'replace') {
    resetBlueprint = true;
    if (!editPanel) levelId = store.house.levels[0]?.id ?? '';
  }
  if (change === 'replace' || !selectionLevel(store.house, selection)) {
    selection = undefined;
    selectedFromBlueprint = false;
    revealBlueprint = false;
  }
  pendingModel = true;
  pendingReset ||= change === 'replace';
  if (change === 'replace') activePreviewLevel = undefined;
  syncPreview();
  refreshPanel();
});
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) {
    walkPreview?.dispose();
    editPanel?.dispose();
    takeoff?.dispose();
    blueprint?.dispose();
  }
});

function refreshPreviews(): void {
  if (activeTab === 'editor-tab' && !editPanel) void ensureEditor();
  refreshPanel();
  const slot = splitVisible() && live ? live : walkPanel;
  if (walk.parentElement !== slot) slot.append(walk);
  if (!splitVisible()) activePreviewLevel = undefined;
  syncPreview();
  walkPreview?.setActive(visible3d());
  if (visible3d() && !walkPreview && !loadingWalk) void showWalkPreview();
}

function refreshBlueprint() {
  if (!blueprint) return;
  blueprint.update(store.house, levelId, resetBlueprint);
  resetBlueprint = false;
  blueprint.setSelection(selection, revealBlueprint);
  revealBlueprint = false;
}

async function showWalkPreview(): Promise<void> {
  loadingWalk = true;
  try {
    walk.textContent = 'Đang dựng mô hình 3D…';
    const { mountRoomPreview } = await import('./view3d/room-preview');
    const mountedHouse = store.house;
    walkPreview = await mountRoomPreview(
      walk,
      mountedHouse,
      () => openTab('editor-tab'),
      (next) => {
        if (
          next &&
          (next.kind === 'furniture' ||
            next.kind === 'stairs' ||
            next.kind === 'site')
        ) {
          const level = selectionLevel(store.house, next);
          if (level) {
            const target = { ...next, kind: next.kind };
            if (editPanel) editPanel.selectObject(target, level);
            else pendingEditorSelect = { selection: target, level };
          }
        }
        selection = next;
        selectedFromBlueprint = false;
        revealBlueprint = Boolean(next);
        walkPreview?.setSelection(selection);
      },
      () => openTab('blueprint-tab'),
      {
        editorLabel: resume ? 'Bản đang sửa' : undefined,
        initialView: tour && mountedHouse === published ? 'garden' : undefined,
      },
    );
    if (store.house === mountedHouse) {
      pendingModel = pendingReset = false;
    } else {
      pendingModel = true;
    }
    syncPreview();
    walkPreview.setActive(visible3d());
  } catch (error) {
    console.error('Failed to render the room preview', error);
    walk.textContent =
      'Không thể hiển thị mô hình 3D. Hãy kiểm tra hỗ trợ WebGL 2.';
    if (tour && store.house === published) {
      const { samplePreview } = await import('./editor2d/samples');
      walk.append(samplePreview(store.house));
    }
  } finally {
    loadingWalk = false;
  }
}

async function bootstrap() {
  if (store.canLoadSample) {
    try {
      const { featuredHouse, loadSample } =
        await import('./editor2d/sample-data');
      const loaded = sample ? await loadSample(sample.id) : featuredHouse();
      if (store.canLoadSample) {
        store.initializeSample(loaded, Boolean(sample));
        if (tour) published = store.house;
        heading.textContent = store.house.meta.name;
        levelId = store.house.levels[0]?.id ?? '';
      }
    } catch {
      showNotice('Không tải được mẫu. Vui lòng thử lại trong mục Mẫu nhà.');
    }
  }
  if (tour && published && !userNavigated) getElement('walk-tab').click();
  else if (!userNavigated) await ensureEditor();
}
void bootstrap();

const focusButton = getElement('focus-mode');
function syncFocusButton(enlarged: boolean) {
  focusButton.setAttribute('aria-pressed', String(enlarged));
  const label = enlarged ? 'Thu gọn' : 'Mở rộng';
  focusButton.setAttribute('aria-label', label);
  focusButton.querySelector('span')!.textContent = label;
}
focusButton.addEventListener('click', () => {
  if (document.body.classList.contains('focus-mode')) {
    document.body.classList.remove('focus-mode');
    syncFocusButton(false);
    if (document.fullscreenElement === document.documentElement) {
      void document.exitFullscreen().catch(() => {});
    }
    requestAnimationFrame(() => editPanel?.fit());
    return;
  }
  if (
    activeTab === 'walk-tab' &&
    walkPreview &&
    !splitVisible() &&
    walkPreview.canFullscreen()
  ) {
    walkPreview.toggleFullscreen();
    return;
  }
  document.body.classList.add('focus-mode');
  syncFocusButton(true);
  if (
    document.documentElement.requestFullscreen &&
    !document.fullscreenElement
  ) {
    void document.documentElement
      .requestFullscreen({ navigationUI: 'hide' })
      .catch(() => {});
  }
  requestAnimationFrame(() => editPanel?.fit());
});
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) {
    syncFocusButton(true);
    return;
  }
  if (document.body.classList.contains('focus-mode')) {
    document.body.classList.remove('focus-mode');
    syncFocusButton(false);
    requestAnimationFrame(() => editPanel?.fit());
  } else {
    syncFocusButton(walkPreview?.isFullscreen() ?? false);
  }
});

if (
  import.meta.env.PROD &&
  'serviceWorker' in navigator &&
  location.hostname !== 'localhost' &&
  location.hostname !== '127.0.0.1'
) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch(() => {});
  });
}
