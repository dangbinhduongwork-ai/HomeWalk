import type { House } from '../schema/house';

const meters = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });

export function formatMeters(value: number): string {
  return `${meters.format(value)} m`;
}

export function createFloorPlan(house: House): HTMLDivElement {
  const plan = document.createElement('div');
  plan.className = 'floor-plan';
  plan.style.aspectRatio = `${house.width} / ${house.depth}`;
  plan.style.setProperty(
    '--plan-width',
    `${320 * (house.width / Math.max(house.width, house.depth))}px`,
  );
  plan.setAttribute('role', 'img');
  plan.setAttribute(
    'aria-label',
    `Mặt bằng rộng ${formatMeters(house.width)}, sâu ${formatMeters(house.depth)}`,
  );
  return plan;
}
