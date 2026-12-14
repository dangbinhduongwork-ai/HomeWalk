import { Group, Mesh, Vector3 } from 'three';
import type { Object3D, Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Only small opaque parts in the same area are batched. Keep glass in the
// transparent sort, and animated doors and large meshes individually culled.
export function createWalkBatches(model: Object3D) {
  const bins = new Map<string, Mesh[]>();
  const combined = new Group();
  const originals: Mesh[] = [];
  const center = new Vector3();
  model.updateWorldMatrix(true, true);
  model.traverseVisible((node) => {
    if (
      !(node instanceof Mesh) ||
      'isInstancedMesh' in node ||
      'isSkinnedMesh' in node ||
      node.children.length ||
      Array.isArray(node.material) ||
      node.material.transparent ||
      node.matrixWorld.determinant() <= 0
    )
      return;
    for (let parent: Object3D | null = node; parent; parent = parent.parent)
      if (parent.name === 'sliding-panel') return;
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
    const key = [
      node.material.uuid,
      node.castShadow,
      node.receiveShadow,
      node.renderOrder,
      node.layers.mask,
      Boolean(geometry.index),
      Object.keys(geometry.attributes).sort().join('/'),
      Math.floor(center.y / 3),
      Math.floor(center.z / 6),
      Math.floor(center.x / 6),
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
    originals.push(...meshes);
  }
  return {
    draw(scene: Scene, render: () => void) {
      // Keep the editable scene intact for the camera, measuring and picking.
      for (const node of originals) node.visible = false;
      scene.add(combined);
      try {
        render();
      } finally {
        scene.remove(combined);
        for (const node of originals) node.visible = true;
      }
    },
    dispose() {
      for (const node of combined.children)
        if (node instanceof Mesh) node.geometry.dispose();
      combined.clear();
      originals.length = 0;
    },
  };
}
