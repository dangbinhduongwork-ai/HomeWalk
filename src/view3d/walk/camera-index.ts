import {
  Box3,
  Mesh,
  Vector3,
  type Intersection,
  type Object3D,
  type Raycaster,
} from 'three';

// The shoulder camera casts several short rays from the same pivot. Cache
// stationary world bounds between edits, never the position of a sliding door.
const cellSize = 3;
const cell = (coordinate: number) => Math.floor(coordinate / cellSize);
function bounded(x0: number, x1: number, z0: number, z1: number) {
  return (
    (x1 - x0 + 1) * (z1 - z0 + 1) <= 64 &&
    Number.isSafeInteger(x0) &&
    Number.isSafeInteger(x1) &&
    Number.isSafeInteger(z0) &&
    Number.isSafeInteger(z1)
  );
}
type Entry = { mesh: Mesh; box: Box3; stamp: number };

export function cameraIndex(building: Object3D) {
  building.updateWorldMatrix(true, true);
  const rows = new Map<number, Map<number, Entry[]>>();
  const large: Entry[] = [],
    sliders: Object3D[] = [];
  function index(node: Object3D) {
    if (node.name === 'sliding-panel') {
      sliders.push(node);
      return;
    }
    if (node instanceof Mesh) {
      const box = new Box3().setFromObject(node).expandByScalar(0.0001);
      const entry = { mesh: node, box, stamp: 0 };
      const x0 = cell(box.min.x),
        z0 = cell(box.min.z),
        x1 = cell(box.max.x),
        z1 = cell(box.max.z);
      // Roads and imported outliers should not allocate an unbounded grid.
      if (!bounded(x0, x1, z0, z1)) {
        large.push(entry);
      } else
        for (let x = x0; x <= x1; x++) {
          let row = rows.get(x);
          if (!row) {
            row = new Map();
            rows.set(x, row);
          }
          for (let z = z0; z <= z1; z++) {
            const entries = row.get(z);
            if (entries) entries.push(entry);
            else row.set(z, [entry]);
          }
        }
    }
    for (const child of node.children) index(child);
  }
  index(building);
  const end = new Vector3(),
    hits: Intersection[] = [];
  let stamp = 0;
  function isVisibleInTree(node: Object3D): boolean {
    let cur: Object3D | null = node;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  }
  function test(entries: Entry[], ray: Raycaster) {
    for (const entry of entries) {
      if (entry.stamp === stamp) continue;
      entry.stamp = stamp;
      if (!isVisibleInTree(entry.mesh)) continue;
      if (ray.ray.intersectsBox(entry.box))
        ray.intersectObject(entry.mesh, false, hits);
    }
  }
  return {
    updateDoors() {
      for (const panel of sliders) panel.updateWorldMatrix(true, true);
    },
    nearest(ray: Raycaster) {
      const start = ray.ray.origin;
      ray.ray.at(ray.far, end);
      stamp++;
      hits.length = 0;
      const x0 = cell(Math.min(start.x, end.x)),
        x1 = cell(Math.max(start.x, end.x));
      const z0 = cell(Math.min(start.z, end.z)),
        z1 = cell(Math.max(start.z, end.z));
      if (!bounded(x0, x1, z0, z1))
        return ray.intersectObject(building, true, hits)[0]?.distance;
      for (let x = x0; x <= x1; x++) {
        const row = rows.get(x);
        if (!row) continue;
        for (let z = z0; z <= z1; z++) {
          const entries = row.get(z);
          if (entries) test(entries, ray);
        }
      }
      test(large, ray);
      for (const panel of sliders) ray.intersectObject(panel, true, hits);
      return hits[0]?.distance;
    },
  };
}
