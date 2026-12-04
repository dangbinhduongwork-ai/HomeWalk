import { mountBlueprint } from './blueprint/blueprint-preview';
import { mountEditor } from './editor2d/editor';
import { HouseStore } from './editor2d/house-store';
import { selectionLevel } from './schema/house-selection';
import type { HouseSelection } from './schema/house-selection';
import { mountTakeoff } from './takeoff/panel';
import { setupTabs } from './ui/tabs';
import './ui/styles.css';

function getElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element: ${id}`);
  return element;
}

const heading = getElement('house-name');
const editor = getElement('editor-preview');
const walk = getElement('walk-preview');
const store = new HouseStore({
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
});
let levelId = '';
let activeTab = 'editor-tab';
let loadingWalk = false;
let selection: HouseSelection | undefined;
let selectedFromBlueprint = false;
let revealBlueprint = false;
let resetBlueprint = false;
let walkPreview:
  | ReturnType<typeof import('./view3d/room-preview').mountRoomPreview>
  | undefined;

function openTab(id: string) {
  const tab = getElement(id);
  tab.click();
  tab.focus();
}

const blueprint = mountBlueprint(
  getElement('blueprint-preview'),
  (next) => {
    selection = next;
    selectedFromBlueprint = Boolean(selection);
    blueprint.setSelection(selection);
    walkPreview?.setSelection(selection, selectedFromBlueprint);
  },
  () => openTab('walk-tab'),
);
const takeoff = mountTakeoff(getElement('takeoff-preview'));

setupTabs(getElement('view-tabs'), (tab) => {
  activeTab = tab.id;
  refreshPreviews();
});

mountEditor(editor, store, (activeLevel) => {
  levelId = activeLevel;
  heading.textContent = store.house.meta.name;
});

store.subscribe((change) => {
  if (change === 'replace') resetBlueprint = true;
  if (change === 'replace' || !selectionLevel(store.house, selection)) {
    selection = undefined;
    selectedFromBlueprint = false;
    revealBlueprint = false;
  }
  walkPreview?.update(store.house, change === 'replace');
  walkPreview?.setSelection(selection);
  if (activeTab === 'blueprint-tab') refreshBlueprint();
  if (activeTab === 'takeoff-tab') takeoff.update(store.house);
});
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) walkPreview?.dispose();
});

function refreshPreviews(): void {
  if (activeTab === 'blueprint-tab') refreshBlueprint();
  if (activeTab === 'takeoff-tab') takeoff.update(store.house);
  const walking = activeTab === 'walk-tab';
  walkPreview?.setActive(walking);
  if (walking && !walkPreview && !loadingWalk) void showWalkPreview();
}

function refreshBlueprint() {
  blueprint.update(store.house, levelId, resetBlueprint);
  resetBlueprint = false;
  blueprint.setSelection(selection, revealBlueprint);
  revealBlueprint = false;
}

async function showWalkPreview(): Promise<void> {
  loadingWalk = true;
  try {
    const { mountRoomPreview } = await import('./view3d/room-preview');
    walkPreview = mountRoomPreview(
      walk,
      store.house,
      () => openTab('editor-tab'),
      (next) => {
        selection = next;
        selectedFromBlueprint = false;
        revealBlueprint = Boolean(next);
        walkPreview?.setSelection(selection);
      },
      () => openTab('blueprint-tab'),
    );
    walkPreview.setSelection(selection, selectedFromBlueprint);
    walkPreview.setActive(activeTab === 'walk-tab');
  } catch (error) {
    console.error('Failed to render the room preview', error);
    walk.textContent =
      'Không thể hiển thị mô hình 3D. Hãy kiểm tra hỗ trợ WebGL 2.';
  } finally {
    loadingWalk = false;
  }
}
