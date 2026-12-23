import type { HouseFile } from '../../schema/house-file';
import { createPortalView } from './portals';
import { behindWall, solidPanels } from './occlusion';
import {
  Box3,
  Frustum,
  Group,
  Matrix4,
  Mesh,
  Vector3,
  type Camera,
} from 'three';
import type { Object3D, Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Batch small opaque parts. Keep glass and animated doors independent.
// Only compact modes combine contact strips. On High their individual
// depth order matters where glass railings overlap wall corners.
export function createWalkBatches(
  model: Object3D,
  house?: HouseFile,
  compact = false,
) {
  const bins = new Map<string, Mesh[]>();
  const combined = new Group();
  const originals: Mesh[] = [];
  const boxes = new Map<Mesh, Box3>();
  const walls = house ? solidPanels(house) : [];
  const portals = house && createPortalView(house, walls);
  // Keep the supplemental per-box checks bounded, even in large designs.
  const panels = walls.slice(0, 48);
  function visible(box: Box3, camera: Camera) {
    return (
      (!portals || portals.visible(box)) &&
      !behindWall(box, camera.position, panels)
    );
  }
  const frustum = new Frustum(),
    matrix = new Matrix4();
  const hidden: Mesh[] = [];
  function track(node: Mesh) {
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
    boxes.set(
      node,
      node.geometry.boundingBox!.clone().applyMatrix4(node.matrixWorld),
    );
  }
  const center = new Vector3();
  model.updateWorldMatrix(true, true);
  model.traverseVisible((node) => {
    if (
      !(node instanceof Mesh) ||
      'isInstancedMesh' in node ||
      'isSkinnedMesh' in node ||
      node.children.length ||
      node.matrixWorld.determinant() <= 0
    )
      return;
    for (let parent: Object3D | null = node; parent; parent = parent.parent)
      if (parent.name === 'sliding-panel') return;
    track(node);
    if (
      Array.isArray(node.material) ||
      (node.material.transparent &&
        !(compact && node.material.name === 'wall-crease'))
    )
      return;
    const geometry = node.geometry;
    if (
      !geometry.attributes.position ||
      geometry.attributes.position.count > 2500 ||
      geometry.drawRange.count !== Infinity ||
      Object.keys(geometry.morphAttributes).length
    )
      return;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    center.copy(geometry.boundingSphere.center).applyMatrix4(node.matrixWorld);
    // Keep thin trims on either side of the same facade together.
    // Split larger furnishings more finely for occlusion inside rooms.
    const cell = geometry.attributes.position.count < 240 ? 10 : 6;
    const key = [
      node.material.uuid,
      node.castShadow,
      node.receiveShadow,
      node.renderOrder,
      node.layers.mask,
      Boolean(geometry.index),
      Object.keys(geometry.attributes).sort().join('/'),
      Math.floor(center.y / 3),
      Math.floor((center.z + 0.35) / cell),
      Math.floor((center.x + 0.35) / cell),
    ].join(':');
    const group = bins.get(key) ?? [];
    group.push(node);
    bins.set(key, group);
  });
  for (const meshes of bins.values()) {
    if (meshes.length < 2) continue;
    const source = meshes[0]!;
    const parts = meshes.map((mesh) =>
      mesh.geometry.clone().applyMatrix4(mesh.matrixWorld),
    );
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    if (!geometry) continue;
    const batch = new Mesh(geometry, source.material);
    batch.castShadow = source.castShadow;
    batch.receiveShadow = source.receiveShadow;
    batch.renderOrder = source.renderOrder;
    batch.layers.mask = source.layers.mask;
    combined.add(batch);
    track(batch);
    for (const node of meshes) boxes.delete(node);
    originals.push(...meshes);
  }
  return {
    visible,
    draw(scene: Scene, render: () => void, camera?: Camera) {
      if (camera) {
        camera.updateMatrixWorld();
        portals?.update(camera);
        frustum.setFromProjectionMatrix(
          matrix.multiplyMatrices(
            camera.projectionMatrix,
            camera.matrixWorldInverse,
          ),
        );
        for (const [mesh, bounds] of boxes) {
          if (
            mesh.visible &&
            (!frustum.intersectsBox(bounds) || !visible(bounds, camera))
          ) {
            mesh.visible = false;
            hidden.push(mesh);
          }
        }
      }
      // Keep the editable scene intact for the camera, measuring and picking.
      for (const node of originals) node.visible = false;
      scene.add(combined);
      try {
        render();
      } finally {
        scene.remove(combined);
        for (const node of hidden) node.visible = true;
        hidden.length = 0;
        for (const node of originals) node.visible = true;
      }
    },
    dispose() {
      for (const node of combined.children)
        if (node instanceof Mesh) node.geometry.dispose();
      combined.clear();
      boxes.clear();
      originals.length = 0;
    },
  };
}
