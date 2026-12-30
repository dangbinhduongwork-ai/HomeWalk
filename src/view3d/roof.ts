import { CylinderGeometry, Group, type Material } from 'three';
import type { Point2D } from '../schema/house-file';
import { footprintBounds } from '../schema/model-geometry';
import { box, joinBoxes, mesh } from './meshes';

// Only span rectangular rooms. An edited L-shaped space keeps its own
// ceiling outline instead of extending a roof across adjacent rooms.
export function roofBounds(points: Point2D[]) {
  const { left, right, front, back } = footprintBounds(points);
  if (
    points.length !== 5 ||
    !points.every(
      ([x, z]) => (x === left || x === right) && (z === front || z === back),
    )
  )
    return;
  return {
    x: (left + right) / 2,
    z: (front + back) / 2,
    width: right - left,
    depth: back - front,
  };
}

export function buildRoof(
  group: Group,
  width: number,
  depth: number,
  bamboo: boolean,
  finish: Material,
  frame: Material,
  glazing: Material,
) {
  if (!bamboo) {
    group.add(mesh(box(width + 0.52, 0.13, depth + 0.52, 0, 0.065), finish));
    group.add(mesh(box(width + 0.54, 0.052, depth + 0.54, 0, 0.116), frame));
    return;
  }
  const w = width + 0.4,
    pitch = Math.atan(0.064),
    run = (depth + 0.22) / Math.cos(pitch);
  const slope = new Group();
  slope.rotation.x = pitch;
  slope.position.set(0, -depth * 0.032, 0.11);
  const n = Math.max(1, Math.min(160, Math.round(w / 0.1)));
  const r = Math.min(0.029, w / (n * 3));
  const poles = Array.from({ length: n }, (_, i) =>
    new CylinderGeometry(r, r, run, 10)
      .rotateX(Math.PI / 2)
      .translate(w * ((i + 0.5) / n - 0.5), -0.055, 0),
  );
  slope.add(mesh(joinBoxes(poles), finish));
  const rails = [];
  for (const t of [-0.5, -0.25, 0, 0.25, 0.5])
    rails.push(box(w, 0.105, 0.066, 0, -0.131, (run - 0.28) * t));
  for (const side of [-1, 1])
    rails.push(box(0.13, 0.136, run, side * (width / 2 - 0.09), -0.152, 0));
  rails.push(box(w, 0.095, 0.09, 0, -0.051, run / 2));
  slope.add(mesh(joinBoxes(rails), frame));
  slope.add(mesh(box(w, 0.018, run, 0, -0.009), glazing, false));
  group.add(slope);
}
