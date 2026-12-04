import { createFloorPlan, formatMeters } from '../editor2d/floor-plan';
import type { House } from '../schema/house';

export function createBlueprintPreview(house: House): HTMLDivElement {
  const plan = createFloorPlan(house);
  plan.classList.add('floor-plan-dimensioned');

  const width = document.createElement('span');
  width.className = 'dimension dimension-width';
  width.textContent = formatMeters(house.width);

  const depth = document.createElement('span');
  depth.className = 'dimension dimension-depth';
  depth.textContent = formatMeters(house.depth);

  plan.append(width, depth);
  return plan;
}
