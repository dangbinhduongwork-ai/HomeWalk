import type { Box3, Vector3 } from 'three';
import type { HouseFile } from '../../schema/house-file';
import { wallPanels, openingCut } from '../wall-panels';
import { wallLength } from '../../schema/geometry';

// A panel is a conservative occluder only when every corner of the
// object's box projects inside it. Never bridge a door or window.
export function solidPanels(house: HouseFile) {
  return house.walls
    .flatMap((wall) => {
      const level = house.levels.find((l) => l.id === wall.levelId);
      if (!level || wall.material === 'glass-railing') return [];
      const [x, z] = wall.start;
      const fixedX = wall.end[0] === x;
      if (!fixedX && wall.end[1] !== z) return [];
      const length = wallLength(wall),
        height = wall.height ?? level.height;
      const cuts = house.openings
        .filter((o) => o.wallId === wall.id)
        .map((o) => openingCut(length, height, o));
      const origin = fixedX ? z : x;
      const sign = Math.sign((fixedX ? wall.end[1] : wall.end[0]) - origin);
      return wallPanels(length, height, cuts).map(
        ({ left, right, low, high }) => ({
          fixedX,
          plane: fixedX ? x : z,
          left: origin + (sign > 0 ? left : -right),
          right: origin + (sign > 0 ? right : -left),
          low: level.elevation + low,
          high: level.elevation + high,
        }),
      );
    })
    .sort(
      (a, b) =>
        (b.right - b.left) * (b.high - b.low) -
        (a.right - a.left) * (a.high - a.low),
    )
    .slice(0, 48);
}

export function behindWall(
  box: Box3,
  eye: Vector3,
  panels: ReturnType<typeof solidPanels>,
) {
  const { min, max } = box;
  for (const panel of panels) {
    const { fixedX, plane, low, high, left, right } = panel;
    const view = fixedX ? eye.x : eye.z;
    const delta = plane - view;
    if (Math.abs(delta) < 0.08) continue;
    const minDepth = (fixedX ? min.x : min.z) - view;
    const maxDepth = (fixedX ? max.x : max.z) - view;
    if (delta > 0 ? minDepth <= delta + 0.01 : maxDepth >= delta - 0.01)
      continue;
    const origin = fixedX ? eye.z : eye.x;
    const start = (fixedX ? min.z : min.x) - origin,
      end = (fixedX ? max.z : max.x) - origin;
    const near = delta / minDepth,
      far = delta / maxDepth;
    if (
      origin + Math.min(start * near, start * far) <= left + 0.01 ||
      origin + Math.max(end * near, end * far) >= right - 0.01
    )
      continue;
    if (
      eye.y + Math.min((min.y - eye.y) * near, (min.y - eye.y) * far) >
        low + 0.01 &&
      eye.y + Math.max((max.y - eye.y) * near, (max.y - eye.y) * far) <
        high - 0.01
    )
      return true;
  }
  return false;
}
