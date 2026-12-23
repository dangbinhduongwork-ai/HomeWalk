import { mountEditor } from './editor2d/editor';
import { AUTOSAVE_KEY, HouseStore } from './editor2d/house-store';
import {
  featuredHouse,
  featuredId,
  linkedSample,
  loadSample,
  samplePreview,
} from './editor2d/samples';
import { selectionLevel } from './schema/house-selection';
import type { HouseSelection } from './schema/house-selection';
import { setupTabs } from './ui/tabs';
import './ui/styles.css';
import './ui/mobile.css';
import './editor2d/mobile.css';

function getElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element: ${id}`);
  return element;
}

const heading = getElement('house-name');
const editor = getElement('editor-preview');
const walk = getElement('walk-preview');
// A shared sample opens its own working copy, separate from the main autosave.
const sample = linkedSample(location.search);
const prefix = sample ? `sample.${sample.id}.` : '';
const query = new URLSearchParams(location.search);
const tour = sample ? query.get('xem') === '3d' : !query.has('du-an');
const editUrl = sample ? '?mau=' + sample.id : '?du-an=1';
const published = !sample
  ? featuredHouse()
  : tour
    ? await loadSample(sample.id).catch(() => undefined)
    : undefined;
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
  published,
);
if (sample && store.canLoadSample) {
  const initial = tour
    ? undefined
    : await loadSample(sample.id).catch(() => undefined);
  if (initial) store.initializeSample(initial);
  else window.alert('Không tải được mẫu. Vui lòng thử lại trong mục Mẫu nhà.');
}
let levelId = '';
let activeTab = 'editor-tab';
let loadingWalk = false;
let split = false;
let pendingModel = false;
let inspection: { keys: string[]; rotation: number } | undefined;
let pendingReset = false;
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
let walkPreview:
  | Awaited<ReturnType<typeof import('./view3d/room-preview').mountRoomPreview>>
  | undefined;

function openTab(id: string) {
  const tab = getElement(id);
  tab.click();
  tab.focus();
}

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
setupTabs(getElement('view-tabs'), (tab) => {
  if (tour && tab.id === 'editor-tab') {
    if (resume) {
      location.assign(editUrl);
      return;
    }
    // Switching to the editor keeps selected objects and the live 3D view.
    // Refreshing the editing URL will reopen this visitor's private draft.
    history.replaceState(null, '', editUrl);
  }
  activeTab = tab.id;
  refreshPreviews();
});

const editPanel = mountEditor(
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
    if (!split) splitButton.click();
    else syncPreview();
  },
);

getElement('browse-samples').addEventListener('click', () => {
  editPanel.browseSamples({
    current:
      activeTab === 'walk-tab' && store.house === published
        ? (sample?.id ?? featuredId)
        : undefined,
    newTab: store.saveStatus === 'failed' || store.saveStatus === 'conflict',
  });
});

const splitButton = getElement('editor-split');
const live = getElement('editor-live');
const walkPanel = getElement('walk');
splitButton.addEventListener('click', () => {
  split = !split;
  splitButton.setAttribute('aria-pressed', String(split));
  editor.classList.toggle('dual', split);
  live.hidden = !split;
  refreshPreviews();
  requestAnimationFrame(() => editPanel.fit());
});

function syncPreview() {
  if (!walkPreview || !visible3d()) return;
  if (pendingModel) {
    walkPreview.update(store.house, pendingReset);
    pendingModel = pendingReset = false;
  }
  walkPreview.setSelection(
    selection,
    activeTab === 'walk-tab' && selectedFromBlueprint,
  );
  if (splitVisible() && activePreviewLevel !== levelId) {
    walkPreview.focusLevel(levelId);
    activePreviewLevel = levelId;
  }
  if (inspection && splitVisible()) {
    walkPreview.inspect(inspection.keys, inspection.rotation);
    inspection = undefined;
  }
}

store.subscribe((change) => {
  if (change === 'replace') resetBlueprint = true;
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
  if (!event.persisted) walkPreview?.dispose();
});

function refreshPreviews(): void {
  refreshPanel();
  const slot = splitVisible() ? live : walkPanel;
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
    walkPreview = await mountRoomPreview(
      walk,
      store.house,
      () => openTab('editor-tab'),
      (next) => {
        if (
          next &&
          (next.kind === 'furniture' ||
            next.kind === 'stairs' ||
            next.kind === 'site')
        ) {
          const level = selectionLevel(store.house, next);
          if (level)
            editPanel.selectObject({ ...next, kind: next.kind }, level);
        }
        selection = next;
        selectedFromBlueprint = false;
        revealBlueprint = Boolean(next);
        walkPreview?.setSelection(selection);
      },
      () => openTab('blueprint-tab'),
      {
        editorLabel: resume ? 'Bản đang sửa' : undefined,
        initialView: tour && store.house === published ? 'garden' : undefined,
      },
    );
    pendingModel = pendingReset = false;
    syncPreview();
    walkPreview.setActive(visible3d());
  } catch (error) {
    console.error('Failed to render the room preview', error);
    walk.textContent =
      'Không thể hiển thị mô hình 3D. Hãy kiểm tra hỗ trợ WebGL 2.';
    if (tour && store.house === published) {
      walk.append(samplePreview(store.house));
    }
  } finally {
    loadingWalk = false;
  }
}

if (tour && published) getElement('walk-tab').click();

const focusButton = getElement('focus-mode');
focusButton.addEventListener('click', () => {
  const enlarged = document.body.classList.toggle('focus-mode');
  focusButton.setAttribute('aria-pressed', String(enlarged));
  const label = enlarged ? 'Thu gọn' : 'Mở rộng';
  focusButton.setAttribute('aria-label', label);
  focusButton.querySelector('span')!.textContent = label;
  requestAnimationFrame(() => editPanel.fit());
});
