import { behindWall, type solidPanels } from './occlusion';
import {
  Vector3,
  Box3,
  Frustum,
  InstancedMesh,
  Matrix4,
  type BufferGeometry,
  type Camera,
  type Group,
} from 'three';

// Keep the sign for sites straddling the origin. Only occupied cells allocate buffers.
export function spatialCells<T>(
  items: readonly T[],
  size: number,
  x: (t: T) => number,
  z: (t: T) => number,
) {
  const cells = new Map<string, T[]>();
  for (const item of items) {
    const key = Math.floor(x(item) / size) + ',' + Math.floor(z(item) / size);
    const cell = cells.get(key);
    if (cell) cell.push(item);
    else cells.set(key, [item]);
  }
  return [...cells.values()];
}
export const treeLevels = new WeakMap<
  InstancedMesh,
  { near: BufferGeometry; far: BufferGeometry }
>();
export const canopyRange = 25;

// A cell is immutable. Only the draw order, visibility and choice of index buffer change.
export function visibleInstances(group: Group) {
  const frustum = new Frustum(),
    eye = new Vector3(),
    transform = new Matrix4(),
    worldBox = new Box3();
  const cells = group.children.flatMap((mesh) => {
    if (!(mesh instanceof InstancedMesh)) return [];
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.updateMatrix();
    const box = new Box3().copy(mesh.boundingBox!).applyMatrix4(mesh.matrix);
    const levels = treeLevels.get(mesh);
    const roots = new Box3();
    if (levels || mesh.name === 'grass-clumps') {
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, transform);
        roots.expandByPoint(
          eye.setFromMatrixPosition(transform).applyMatrix4(mesh.matrix),
        );
      }
    } else roots.copy(box);
    return [{ mesh, box, roots, levels, order: mesh.renderOrder }];
  });
  return (
    camera: Camera,
    grassFar = 18,
    shadows = false,
    panels?: ReturnType<typeof solidPanels>,
  ) => {
    camera.updateWorldMatrix(true, false);
    group.updateWorldMatrix(true, false);
    eye
      .setFromMatrixPosition(camera.matrixWorld)
      .applyMatrix4(transform.copy(group.matrixWorld).invert());
    transform
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(group.matrixWorld);
    frustum.setFromProjectionMatrix(transform);
    for (const { mesh, box, roots, levels, order } of cells) {
      const dx = Math.max(0, roots.min.x - eye.x, eye.x - roots.max.x);
      const dz = Math.max(0, roots.min.z - eye.z, eye.z - roots.max.z);
      const d2 = dx * dx + dz * dz;
      const casting = shadows && mesh.castShadow;
      mesh.visible =
        casting ||
        (frustum.intersectsBox(box) &&
          (mesh.name !== 'grass-clumps' || d2 < grassFar * grassFar));
      if (
        mesh.visible &&
        !casting &&
        panels &&
        behindWall(
          worldBox.copy(box).applyMatrix4(group.matrixWorld),
          camera.position,
          panels,
        )
      )
        mesh.visible = false;
      if (!mesh.visible) continue;
      mesh.renderOrder = order + d2 / (1 + d2);
      if (levels)
        mesh.geometry =
          !casting && d2 >= canopyRange ** 2 ? levels.far : levels.near;
    }
  };
}

// Moving budgets: pixels, grass distance, then pixels again. A failed recovery
// doubles the time spent at the lower tier before the next probe.
export class WalkResolution {
  private last = 0;
  private frames = 0;
  private elapsed = 0;
  private tier = 0;
  private slow = 0;
  private fastMs = 0;
  private wait = 2000;
  private probing = false;
  scale = 1;
  range = 18;
  sample(now: number, moving: boolean) {
    const dt = now - this.last,
      previous = this.scale;
    if (!moving || !this.last || dt <= 0 || dt > 500) {
      this.frames = this.elapsed = this.fastMs = this.slow = 0;
    } else {
      this.frames++;
      this.elapsed += dt;
      if (this.frames >= 6 && this.elapsed >= 420) {
        const ms = this.elapsed / this.frames;
        this.slow = ms > 34 ? this.slow + 1 : 0;
        this.fastMs = ms < 22 ? this.fastMs + this.elapsed : 0;
        if (this.slow >= 2) {
          if (this.probing) this.wait = Math.min(32000, this.wait * 2);
          this.probing = false;
          this.tier = Math.min(3, this.tier + 1);
          this.slow = 0;
        } else if (this.fastMs >= this.wait) {
          if (this.tier > 0) {
            this.tier--;
            this.probing = true;
          } else {
            this.wait = 2000;
            this.probing = false;
          }
          this.fastMs = 0;
        }
        this.frames = this.elapsed = 0;
      }
    }
    this.last = moving ? now : 0;
    this.scale = !moving || this.tier === 0 ? 1 : this.tier === 3 ? 0.7 : 0.84;
    const target = this.tier >= 2 ? 12 : 18;
    this.range +=
      (target - this.range) *
      (1 - Math.exp(-Math.min(Math.max(dt, 0), 60) * 0.006));
    return this.scale !== previous;
  }
}
