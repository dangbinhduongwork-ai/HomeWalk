import { createBlueprintPreview } from './blueprint/blueprint-preview';
import { createFloorPlan } from './editor2d/floor-plan';
import { parseHouse } from './schema/house';
import type { House } from './schema/house';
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
const house = loadSample();
let walkStarted = false;

setupTabs(getElement('view-tabs'), (tab) => {
  if (tab.id === 'walk-tab' && !walkStarted) {
    walkStarted = true;
    void showWalkPreview();
  }
});

async function loadSample(): Promise<House | undefined> {
  try {
    const response = await fetch(
      `${import.meta.env.BASE_URL}samples/house.json`,
    );
    if (!response.ok) throw new Error(`Sample load failed: ${response.status}`);

    const data: unknown = await response.json();
    const model = parseHouse(data);
    heading.textContent = model.name;
    editor.replaceChildren(createFloorPlan(model));
    blueprint.replaceChildren(createBlueprintPreview(model));
    return model;
  } catch (error) {
    console.error('Failed to load house.json', error);
    heading.textContent = 'Không thể tải nhà mẫu';
    for (const preview of [editor, walk, blueprint]) {
      preview.textContent = 'Không thể đọc tệp house.json.';
    }
  }
}

async function showWalkPreview(): Promise<void> {
  const model = await house;
  if (!model) return;

  try {
    const { mountRoomPreview } = await import('./view3d/room-preview');
    mountRoomPreview(walk, model);
  } catch (error) {
    console.error('Failed to render the room preview', error);
    walk.textContent =
      'Không thể hiển thị mô hình 3D. Hãy kiểm tra hỗ trợ WebGL 2.';
  }
}
