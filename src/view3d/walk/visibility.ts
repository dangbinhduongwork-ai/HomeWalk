import {
  Vector3,
  Box3,
  Frustum,
  InstancedMesh,
  Matrix4,
  type Camera,
  type Group,
} from 'three';

// Three tests the bounds of a whole InstancedMesh. A fifty-metre grove
// intersects every indoor view, even when most trees are behind the camera.
export function visibleInstances(group: Group) {
  const frustum = new Frustum();
  const eye = new Vector3();
  const transform = new Matrix4();
  const batches = group.children.flatMap((mesh) => {
    if (!(mesh instanceof InstancedMesh) || mesh.count < 4) return [];
    const source = mesh.instanceMatrix.array.slice();
    const tint = mesh.instanceColor?.array.slice();
    mesh.computeBoundingSphere(); // keep the full extent through all compactions
    mesh.geometry.computeBoundingBox();
    const bounds = Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, transform);
      return new Box3()
        .copy(mesh.geometry.boundingBox!)
        .applyMatrix4(transform);
    });
    const order = bounds.map((_, i) => i);
    return [{ mesh, source, tint, bounds, order }];
  });
  let compacted = false;
  return (camera?: Camera) => {
    if (!camera && !compacted) return;
    compacted = !!camera;
    if (camera) {
      camera.updateMatrixWorld();
      group.updateWorldMatrix(true, false);
      eye
        .copy(camera.position)
        .applyMatrix4(transform.copy(group.matrixWorld).invert());
      transform
        .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        .multiply(group.matrixWorld);
      frustum.setFromProjectionMatrix(transform);
    }
    for (const { mesh, source, tint, bounds, order } of batches) {
      let visible = 0,
        dirty = false;
      for (let i = 0; i < bounds.length; i++) {
        const b = bounds[i]!;
        if (
          camera &&
          mesh.name === 'grass-clumps' &&
          (eye.x - b.min.x) ** 2 + (eye.z - b.min.z) ** 2 > 18 ** 2
        )
          continue;
        if (camera && !frustum.intersectsBox(b)) continue;
        if (order[visible] !== i) {
          order[visible] = i;
          dirty = true;
          for (let j = 0; j < 16; j++)
            mesh.instanceMatrix.array[16 * visible + j] = source[16 * i + j]!;
          if (tint && mesh.instanceColor)
            for (let j = 0; j < 3; j++)
              mesh.instanceColor.array[3 * visible + j] = tint[3 * i + j]!;
        }
        visible++;
      }
      mesh.count = visible;
      mesh.visible = visible > 0;
      if (dirty) {
        const matrix = mesh.instanceMatrix,
          color = mesh.instanceColor;
        matrix.clearUpdateRanges();
        matrix.addUpdateRange(0, visible * 16);
        matrix.needsUpdate = true;
        if (color) {
          color.clearUpdateRanges();
          color.addUpdateRange(0, visible * 3);
          color.needsUpdate = true;
        }
      }
    }
  };
}

// React to sustained motion, not initial shader compilation or a paused tab.
// Keep the last moving budget across short stops. Restore detail at rest.
export class WalkResolution {
  private last = 0;
  private frames = 0;
  private elapsed = 0;
  private tier = 0;
  scale = 1;
  sample(now: number, moving: boolean) {
    const dt = now - this.last;
    const previous = this.scale;
    if (!moving || !this.last || dt <= 0 || dt > 350) {
      this.frames = this.elapsed = 0;
    } else {
      this.frames++;
      this.elapsed += dt;
      if (this.frames >= 10 && this.elapsed >= 420) {
        const ms = this.elapsed / this.frames;
        if (ms > 34) this.tier = Math.min(2, this.tier + 1);
        else if (ms < 21 && this.elapsed >= 1100)
          this.tier = Math.max(0, this.tier - 1);
        if (ms >= 21 || this.elapsed >= 1100) this.frames = this.elapsed = 0;
      }
    }
    this.last = moving ? now : 0;
    this.scale = moving ? [1, 0.84, 0.7][this.tier]! : 1;
    return this.scale !== previous;
  }
}
