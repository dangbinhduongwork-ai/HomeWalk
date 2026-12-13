import {
  CylinderGeometry,
  LatheGeometry,
  Quaternion,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { box, joinBoxes, mesh } from './meshes';

// Each pair is the radius and height fraction of a turned timber profile.
// The post has a square plinth, double collars and a lotus-bud finial.
const spindle = [
  [0, 0],
  [0.85, 0],
  [0.85, 0.09],
  [1, 0.105],
  [1, 0.125],
  [0.69, 0.14],
  [0.56, 0.19],
  [0.55, 0.28],
  [0.78, 0.32],
  [0.99, 0.375],
  [1, 0.41],
  [0.85, 0.45],
  [0.64, 0.48],
  [0.67, 0.5],
  [0.85, 0.51],
  [0.85, 0.54],
  [0.61, 0.55],
  [0.48, 0.6],
  [0.46, 0.7],
  [0.56, 0.78],
  [0.78, 0.82],
  [0.9, 0.83],
  [0.9, 0.85],
  [0.69, 0.86],
  [0.72, 0.9],
  [0.78, 0.91],
  [0.78, 1],
  [0, 1],
] as const;
const post = [
  [0.78, 0],
  [0.96, 0.02],
  [1, 0.05],
  [0.97, 0.075],
  [0.74, 0.1],
  [0.65, 0.16],
  [0.65, 0.29],
  [0.83, 0.35],
  [0.94, 0.42],
  [0.92, 0.47],
  [0.79, 0.52],
  [0.66, 0.56],
  [0.83, 0.58],
  [0.83, 0.61],
  [0.63, 0.63],
  [0.55, 0.68],
  [0.54, 0.79],
  [0.66, 0.84],
  [0.91, 0.86],
  [0.95, 0.9],
  [0.84, 0.93],
  [0.7, 0.94],
  [0.7, 1],
] as const;
const bud = [
  [0.67, 0],
  [0.9, 0.05],
  [0.97, 0.13],
  [0.94, 0.18],
  [0.63, 0.22],
  [0.58, 0.27],
  [0.85, 0.34],
  [1, 0.48],
  [0.95, 0.61],
  [0.75, 0.73],
  [0.41, 0.83],
  [0.22, 0.87],
  [0, 1],
] as const;

function turned(
  profile: readonly (readonly [number, number])[],
  radius: number,
  height: number,
  at: Vector3,
  base: number,
  segments: number,
) {
  const geometry = new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r * radius, y * height)),
    segments,
  );
  // Grain should follow the shaft, independent of the spacing of the collars.
  const uv = geometry.getAttribute('uv'),
    positions = geometry.getAttribute('position');
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, positions.getY(i) + base, uv.getX(i) * 2 * Math.PI * radius);
  return geometry.translate(at.x, at.y + base, at.z);
}

function newel(pieces: BufferGeometry[], foot: Vector3, h: number, r: number) {
  const square = (size: number, bottom: number, thickness: number) =>
    pieces.push(
      box(
        size,
        thickness * h,
        size,
        foot.x,
        foot.y + (bottom + thickness / 2) * h,
        foot.z,
      ),
    );
  square(r * 2, 0, 0.055);
  square(r * 1.75, 0.055, 0.155);
  square(r * 2, 0.21, 0.035);
  pieces.push(turned(post, r, 0.62 * h, foot, 0.245 * h, 16));
  square(r * 1.65, 0.865, 0.17);
  square(r * 2, 1.035, 0.03);
  pieces.push(turned(bud, r, 0.155 * h, foot, 1.065 * h, 20));
}

const up = new Vector3(0, 1, 0);
function grip(a: Vector3, b: Vector3, radius: number) {
  const axis = b.clone().sub(a);
  const center = a.clone().lerp(b, 0.5);
  // Oval section, overlapping ends avoid a seam where the pitch changes.
  const length = axis.length() + 0.012;
  const shape = new CylinderGeometry(radius, radius, length, 16);
  const uv = shape.getAttribute('uv');
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, uv.getY(i) * length, uv.getX(i) * 2 * Math.PI * radius);
  return shape
    .scale(1, 1, 0.86)
    .applyQuaternion(new Quaternion().setFromUnitVectors(up, axis.normalize()))
    .translate(center.x, center.y, center.z);
}

export function turnedRail(
  paths: Vector3[][],
  height: number,
  material: Material,
  radius = 0.074,
) {
  const parts: BufferGeometry[] = [];
  for (const path of paths) {
    for (const [index, foot] of path.entries()) {
      const prev = path[index - 1],
        next = path[index + 1];
      const corner =
        prev &&
        next &&
        Math.abs(
          (foot.x - prev.x) * (next.z - foot.z) -
            (foot.z - prev.z) * (next.x - foot.x),
        ) > 1e-6;
      if (
        !prev ||
        !next ||
        (corner && (prev.x === foot.x || prev.z === foot.z))
      )
        newel(parts, foot, height, radius);
      else parts.push(turned(spindle, radius * 0.51, height, foot, 0, 12));
      if (!next) continue;
      const start = foot.clone().addScaledVector(up, height);
      const end = next.clone().addScaledVector(up, height);
      if (start.distanceToSquared(end) < 1e-12) continue;
      parts.push(grip(start, end, radius * 0.64));
      // Extra spindles on deep steps and along the level landing. Locate
      // their feet on the tread, not on an imaginary sloped surface.
      const span = Math.hypot(next.x - foot.x, next.z - foot.z);
      const count = Math.min(48, Math.ceil(span / 0.18));
      for (let j = 1; j < count; j++) {
        const t =
          j === count / 2 && foot.y !== next.y ? 0.5 - 0.035 / span : j / count;
        const p = foot.clone().lerp(next, t);
        const top = p.y + height;
        p.y = t < 0.5 ? foot.y : next.y;
        if (top > p.y)
          parts.push(turned(spindle, radius * 0.46, top - p.y, p, 0, 12));
      }
    }
  }
  if (!parts.length) return;
  return mesh(joinBoxes(parts), material);
}

// A freestanding run on a porch, on a balcony or around a stair opening.
export function landingRail(
  width: number,
  depth: number,
  height: number,
  material: Material,
) {
  const radius = Math.min(0.075, depth / 2, width / 4);
  const end = width / 2 - radius;
  return turnedRail(
    [[new Vector3(-end, 0, 0), new Vector3(end, 0, 0)]],
    height / 1.22,
    material,
    radius,
  )!;
}
