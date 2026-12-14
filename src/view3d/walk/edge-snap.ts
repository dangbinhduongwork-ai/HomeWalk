import { EdgesGeometry, Line3, Vector3 } from 'three';
import type { BufferGeometry, Matrix4 } from 'three';

const edges = new WeakMap<BufferGeometry, Float32Array>();
// Use real creases and boundaries, avoiding triangulation diagonals.
// Keep only local coordinates so translated or rotated objects share data.
export function snapToEdge(
  geometry: BufferGeometry,
  matrix: Matrix4,
  hit: Vector3,
  radius: number,
) {
  if (radius <= 0 || geometry.getAttribute('position').count > 12000)
    return hit;
  let list = edges.get(geometry);
  if (!list) {
    const outline = new EdgesGeometry(geometry, 25);
    list = new Float32Array(outline.getAttribute('position').array);
    outline.dispose();
    edges.set(geometry, list);
  }
  const line = new Line3(),
    candidate = new Vector3();
  let corner: Vector3 | undefined, edge: Vector3 | undefined;
  let vertexLimit = radius ** 2,
    segmentLimit = vertexLimit;
  for (let i = 0; i < list.length; i += 6) {
    line.start.fromArray(list, i).applyMatrix4(matrix);
    line.end.fromArray(list, i + 3).applyMatrix4(matrix);
    for (const v of [line.start, line.end]) {
      const d = v.distanceToSquared(hit);
      if (d < vertexLimit) {
        corner = v.clone();
        vertexLimit = d;
      }
    }
    if (corner || line.distanceSq() === 0) continue;
    line.closestPointToPoint(hit, true, candidate);
    const d = candidate.distanceToSquared(hit);
    if (d < segmentLimit) {
      edge = candidate.clone();
      segmentLimit = d;
    }
  }
  return corner ?? edge ?? hit;
}
