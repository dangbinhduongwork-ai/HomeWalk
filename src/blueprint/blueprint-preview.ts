import {
  drawPlan,
  formatMeters,
  levelPlan,
  svgElement,
} from '../editor2d/floor-plan';
import { planBounds } from '../editor2d/geometry';
import type { HouseFile } from '../schema/house-file';

export function createBlueprintPreview(
  house: HouseFile,
  levelId: string,
): HTMLElement | SVGSVGElement {
  const bounds = planBounds(house, levelId);
  if (!bounds) {
    const message = document.createElement('p');
    message.textContent = 'Tầng này chưa có mặt bằng để lập bản vẽ.';
    return message;
  }
  const { left, top, width, height } = bounds;
  const padding = Math.max(width, height) * 0.16;
  const axisWidth = padding / 44;
  const fontSize = padding / 4.5;
  const plan = svgElement('svg', {
    class: 'blueprint-plan',
    role: 'img',
    'aria-label': `Mặt bằng rộng ${formatMeters(width)}, sâu ${formatMeters(height)}`,
    viewBox: `${left - padding} ${top - padding} ${width + padding * 2} ${height + padding * 2}`,
  });
  const shapes = svgElement('g');
  drawPlan(shapes, levelPlan(house, levelId), padding / 45);
  plan.append(shapes);

  const y = top - padding * 0.38;
  const x = left + width + padding * 0.38;
  plan.append(
    svgElement('path', {
      d: `M ${left} ${top} V ${y} H ${left + width} V ${top} M ${left + width} ${top} H ${x} V ${top + height} H ${left + width}`,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': axisWidth,
    }),
  );
  const span = svgElement('text', {
    x: left + width / 2,
    y: y - fontSize * 0.3,
    'font-size': fontSize,
    'text-anchor': 'middle',
  });
  const depth = svgElement('text', {
    transform: `translate(${x + fontSize * 0.95} ${top + height / 2}) rotate(90)`,
    'font-size': fontSize,
    'text-anchor': 'middle',
  });
  span.textContent = formatMeters(width);
  depth.textContent = formatMeters(height);
  plan.append(span, depth);
  return plan;
}
