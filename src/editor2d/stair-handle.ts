import type { Point2D, Stair } from '../schema/house-file';
import { svgElement } from './floor-plan';
import { normalizedAngle, rotationHandle } from './stair-rotation';

export function drawStairHandle(
  overlay: SVGGElement,
  stair: Stair,
  pivot: Point2D,
  scale: number,
  active: boolean,
) {
  const [x, y] = rotationHandle(stair, scale);
  const dx = (pivot[0] - x) * scale,
    dy = (pivot[1] - y) * scale;
  const g = svgElement('g', {
    transform: 'translate(' + x + ' ' + y + ') scale(' + 1 / scale + ')',
    class: 'stair-turn-handle',
  });
  const color = active ? '#084e43' : '#087563';
  // Keep the badge away from the steps as the handle turns below them.
  const below = y > stair.position[1] + 0.1 / scale;
  const label = svgElement('text', {
    x: 0,
    y: below ? 33 : -24,
    'text-anchor': 'middle',
    'font-size': 12,
    'font-weight': 700,
    fill: '#fff',
  });
  label.textContent =
    normalizedAngle(stair.rotationDeg).toLocaleString('vi-VN', {
      maximumFractionDigits: 2,
    }) + '°';
  const width = Math.max(42, label.textContent.length * 8 + 10);
  g.append(
    svgElement('line', {
      x1: dx,
      y1: dy,
      x2: 0,
      y2: 0,
      stroke: '#fff',
      'stroke-width': 3,
    }),
    svgElement('line', {
      x1: dx,
      y1: dy,
      x2: 0,
      y2: 0,
      stroke: color,
      'stroke-width': 1.6,
      'stroke-dasharray': '4 3',
    }),
    svgElement('circle', {
      cx: dx,
      cy: dy,
      r: 4,
      fill: '#fff',
      stroke: color,
      'stroke-width': 2,
    }),
    svgElement('rect', {
      x: -width / 2,
      y: below ? 19 : -38,
      width,
      height: 19,
      rx: 5,
      fill: color,
    }),
    label,
    svgElement('circle', {
      cx: 0,
      cy: 0,
      r: 14,
      fill: color,
      stroke: '#fff',
      'stroke-width': 2,
    }),
    svgElement('path', {
      d: 'M 6 -3 A 7 7 0 1 0 6.4 3 M 6 -8 L 6 -2 L 0 -2',
      fill: 'none',
      stroke: '#fff',
      'stroke-width': 2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );
  overlay.append(g);
}
