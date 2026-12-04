import { createBlueprintPreview } from './blueprint/blueprint-preview';
import { mountEditor } from './editor2d/editor';
import { HouseStore } from './editor2d/house-store';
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
const blueprint = getElement('blueprint-preview');
const store = new HouseStore({
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
});
let levelId = '';
let activeTab = 'editor-tab';
let loadingWalk = false;
let walkPreview:
  | ReturnType<typeof import('./view3d/room-preview').mountRoomPreview>
  | undefined;

setupTabs(getElement('view-tabs'), (tab) => {
  activeTab = tab.id;
  refreshPreviews();
});

mountEditor(editor, store, (activeLevel) => {
  levelId = activeLevel;
  heading.textContent = store.house.meta.name;
  refreshPreviews();
});

store.subscribe((change) =>
  walkPreview?.update(store.house, change === 'replace'),
);
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) walkPreview?.dispose();
});

function refreshPreviews(): void {
  if (activeTab === 'blueprint-tab') {
    blueprint.replaceChildren(createBlueprintPreview(store.house, levelId));
  }
  const walking = activeTab === 'walk-tab';
  walkPreview?.setActive(walking);
  if (walking && !walkPreview && !loadingWalk) void showWalkPreview();
}

async function showWalkPreview(): Promise<void> {
  loadingWalk = true;
  try {
    const { mountRoomPreview } = await import('./view3d/room-preview');
    walkPreview = mountRoomPreview(walk, store.house, () => {
      const tab = getElement('editor-tab');
      tab.click();
      tab.focus();
    });
    walkPreview.setActive(activeTab === 'walk-tab');
  } catch (error) {
    console.error('Failed to render the room preview', error);
    walk.textContent =
      'Không thể hiển thị mô hình 3D. Hãy kiểm tra hỗ trợ WebGL 2.';
  } finally {
    loadingWalk = false;
  }
}
