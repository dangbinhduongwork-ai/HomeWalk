import { CylinderGeometry, Group, Vector3, type Material } from 'three';
import { mesh } from './meshes';
import { broadleaf } from './garden-trees';

// Normalised local plant, scaled to the selected footprint and height.
export function plant(
  kind: string,
  foliage: Material,
  wood: Material,
  pot: Material,
  seed = 9,
  compact = false,
) {
  const root = new Group();
  const potted = kind === 'planter';
  if (potted) {
    root.add(
      mesh(
        new CylinderGeometry(0.38, 0.26, 0.38, 24).translate(0, 0.19, 0),
        pot,
      ),
    );
    root.add(
      mesh(
        new CylinderGeometry(0.41, 0.41, 0.06, 24).translate(0, 0.36, 0),
        pot,
      ),
    );
  }
  const { canopy, wood: stem } = broadleaf(seed, compact, kind !== 'tree');
  const base = potted ? 0.38 : 0;
  stem.computeBoundingBox();
  const bounds = canopy.boundingBox!.clone().union(stem.boundingBox!);
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  const min = Math.min(bounds.min.y, 0);
  const scale = (1 - base) / (bounds.max.y - min);
  for (const geo of [canopy, stem]) {
    geo
      .translate(-center.x, -min, -center.z)
      .scale(1 / size.x, scale, 1 / size.z)
      .translate(0, base, 0);
  }
  root.add(mesh(stem, wood), mesh(canopy, foliage));
  return root;
}
