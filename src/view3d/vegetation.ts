import {
  Color,
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { joinBoxes, mesh } from './meshes';

export function seededRandom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Normalised local plant, scaled to the selected footprint and height.
export function plant(
  kind: string,
  foliage: Material,
  wood: Material,
  pot: Material,
  seed = 9,
  compact = false,
) {
  const root = new Group(),
    rand = seededRandom(seed);
  const tree = kind === 'tree',
    potted = kind === 'planter';
  const branches: CylinderGeometry[] = [];
  const leaves: BufferGeometry[] = [];
  const tips: number[] = [],
    hues: number[] = [],
    uvs: number[] = [];
  const buds = seededRandom(seed + 131);
  const up = new Vector3(0, 1, 0);
  function branch(a: Vector3, b: Vector3, r: number) {
    const axis = b.clone().sub(a),
      mid = a.clone().lerp(b, 0.5);
    branches.push(
      new CylinderGeometry(r * 0.54, r, axis.length(), compact ? 5 : 8)
        .applyQuaternion(
          new Quaternion().setFromUnitVectors(up, axis.normalize()),
        )
        .translate(mid.x, mid.y, mid.z),
    );
  }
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
  const base = potted ? 0.38 : 0;
  branch(
    new Vector3(0, base, 0),
    new Vector3(0, 0.76, 0),
    tree ? 0.044 : 0.065,
  );
  const start = tree ? 0.36 : potted ? 0.38 : 0.04;
  const count = tree ? 32 : 18;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1),
      a = i * 2.39996 + rand() * 0.5;
    const radius = (0.25 + 0.07 * rand()) * Math.sqrt(1 - t);
    const x = radius * Math.cos(a),
      z = radius * Math.sin(a);
    const y = start + (1 - start) * (0.24 + 0.54 * t);
    if (i % 3 === 0)
      branch(
        new Vector3(0, start + (y - start) * 0.38, 0),
        new Vector3(x, y, z),
        tree ? 0.015 : 0.022,
      );
    const geo = new IcosahedronGeometry(1, compact ? 0 : 1);
    const attr = geo.getAttribute('position');
    const colors: number[] = [];
    const tone = 0.55 + rand() * 0.54 + 0.26 * t;
    for (let j = 0; j < attr.count; j++) {
      const vx = attr.getX(j),
        vy = attr.getY(j),
        vz = attr.getZ(j);
      const n = 0.91 + 0.16 * Math.sin(vx * 19 + vy * 27 + vz * 17 + i);
      attr.setXYZ(
        j,
        x + vx * 0.185 * n,
        y + vy * (1 - start) * 0.22 * n,
        z + vz * 0.185 * n,
      );
      const light = tone * (0.88 + vy * 0.23);
      colors.push(light * 1.04, light, light * 0.84);
      // Small tufts break up the profile of each larger mass of foliage.
      if (j % 6 === 0) {
        const x = attr.getX(j),
          y = attr.getY(j),
          z = attr.getZ(j);
        const yaw = buds() * Math.PI * 2,
          dx = Math.cos(yaw) * 0.023,
          dz = Math.sin(yaw) * 0.023;
        const lift = 0.012 + buds() * 0.035;
        for (const side of [-1, 1]) {
          tips.push(
            x - dx * side,
            y,
            z - dz * side,
            x + dx * side,
            y,
            z + dz * side,
            x + vx * 0.05,
            y + vy * 0.038 + lift,
            z + vz * 0.05,
          );
          const k = light * (0.78 + buds() * 0.45);
          hues.push(
            k * 0.92,
            k,
            k * 0.72,
            k,
            k * 0.84,
            k * 0.61,
            k * 1.36,
            k * 1.28,
            k * 0.9,
          );
          uvs.push(0, 0, 1, 0, 0.5, 1);
        }
      }
    }
    geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    leaves.push(geo);
  }
  root.add(mesh(joinBoxes(branches), wood));
  const sprays = new BufferGeometry();
  sprays.setAttribute('position', new Float32BufferAttribute(tips, 3));
  sprays.setAttribute('color', new Float32BufferAttribute(hues, 3));
  sprays.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  sprays.computeVertexNormals();
  leaves.push(sprays);
  const crown = joinBoxes(leaves);
  crown.computeBoundingBox();
  const bounds = crown.boundingBox!;
  const center = bounds.getCenter(new Vector3()),
    size = bounds.getSize(new Vector3());
  crown
    .translate(-center.x, -bounds.min.y, -center.z)
    .scale(1 / size.x, (1 - start) / size.y, 1 / size.z)
    .translate(0, start, 0);
  root.add(mesh(crown, foliage));
  return root;
}

export const leafColor = new Color(0x54853e);
