import { drawPlan } from '../../editor2d/floor-plan';
import { levelPlan } from '../../schema/level-plan';
import { svgElement } from '../../ui/svg';
import { planBounds } from '../../schema/plan-geometry';
import type { HouseFile, Point2D } from '../../schema/house-file';
import { footprintBounds, stairFootprint } from '../../schema/model-geometry';

export function createMinimap() {
  const map = svgElement('svg', {
    class: 'walk-minimap',
    role: 'img',
    'aria-label': 'Sơ đồ nhỏ hiển thị vị trí và hướng nhìn',
  });
  const drawing = svgElement('g');
  const marker = svgElement('path', {
    d: 'M 0 -1.65 L 1 1 L 0 0.6 L -1 1 Z',
    class: 'walk-map-marker',
  });
  map.append(drawing, marker);
  let bounds = { left: 0, right: 1, front: 0, back: 1 };
  let scale = 1;

  return {
    map,
    update(house: HouseFile, levelId: string) {
      const plan = planBounds(house, levelId);
      const stairs = house.stairs
        .filter(
          (stair) => stair.levelId === levelId || stair.toLevelId === levelId,
        )
        .map(stairFootprint);
      const corners: Point2D[] = plan
        ? [
            [plan.left, plan.top],
            [plan.left + plan.width, plan.top + plan.height],
          ]
        : [];
      bounds =
        corners.length || stairs.length
          ? footprintBounds([...corners, ...stairs.flat()])
          : { left: 0, right: 1, front: 0, back: 1 };
      scale =
        Math.max(bounds.right - bounds.left, bounds.back - bounds.front, 1) /
        40;
      drawPlan(drawing, levelPlan(house, levelId), scale / 4);
      const stairShapes = stairs.map((polygon) =>
        svgElement('polygon', {
          class: 'walk-map-stair',
          points: polygon.map((point) => point.join(',')).join(' '),
          'stroke-width': scale / 6,
        }),
      );
      drawing.append(...stairShapes);
    },
    pointAt([x, z]: Point2D, yaw: number) {
      const padding = scale * 3;
      const left = Math.min(bounds.left, x) - padding;
      const front = Math.min(bounds.front, z) - padding;
      const width = Math.max(bounds.right, x) + padding - left;
      const height = Math.max(bounds.back, z) + padding - front;
      map.setAttribute('viewBox', `${left} ${front} ${width} ${height}`);
      const markerScale = Math.max(width, height) / 46;
      marker.setAttribute(
        'transform',
        `translate(${x} ${z}) rotate(${(-yaw * 180) / Math.PI}) scale(${markerScale})`,
      );
    },
  };
}
