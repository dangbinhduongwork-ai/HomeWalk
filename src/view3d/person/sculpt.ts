import { Color } from 'three';

// Signed distance in metres: negative inside the body.
export type Field = (x: number, y: number, z: number) => number;
export type Vec3 = [number, number, number];
export type Box = { min: Vec3; max: Vec3 };
export type Weights = [bone: number, weight: number][];

export const clamp = (value: number, low = 0, high = 1) =>
  Math.min(high, Math.max(low, value));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export function smoothstep(low: number, high: number, value: number) {
  const t = clamp((value - low) / (high - low));
  return t * t * (3 - 2 * t);
}

// Smooth union and subtraction. `k` is the width of the blended seam.
export function join(a: number, b: number, k: number) {
  const h = k - Math.abs(a - b);
  return h <= 0 ? Math.min(a, b) : Math.min(a, b) - (h * h) / (4 * k);
}
export const carve = (a: number, b: number, k: number) => -join(-a, b, k);

// Math.hypot guards against overflow, which costs too much in these loops.
export const norm = (x: number, y: number, z: number) =>
  Math.sqrt(x * x + y * y + z * z);

export function ellipsoid(
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
) {
  const a = norm(x / rx, y / ry, z / rz);
  if (a < 1e-6) return -Math.min(rx, ry, rz);
  return (a * (a - 1)) / norm(x / rx ** 2, y / ry ** 2, z / rz ** 2);
}

// A limb segment whose radius changes from one end to the other.
export function limb(
  x: number,
  y: number,
  z: number,
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2];
  const px = x - a[0],
    py = y - a[1],
    pz = z - a[2];
  const t = clamp(
    (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz || 1),
  );
  return norm(px - dx * t, py - dy * t, pz - dz * t) - mix(a[3], b[3], t);
}

function hash(x: number, y: number, z: number) {
  let n =
    Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 144269);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
}
// Smooth value noise between -1 and 1.
export function noise(x: number, y: number, z: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  const u = smoothstep(0, 1, x - i),
    v = smoothstep(0, 1, y - j),
    w = smoothstep(0, 1, z - k);
  const row = (b: number, c: number) =>
    mix(hash(i, j + b, k + c), hash(i + 1, j + b, k + c), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
}

export const rgb = (hex: number): Vec3 => {
  const { r, g, b } = new Color(hex);
  return [r, g, b];
};
export const blend = (a: Vec3, b: Vec3, t: number): Vec3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];

export type Surface = { points: number[]; normals: number[]; faces: number[] };

export function gradient(field: Field, x: number, y: number, z: number): Vec3 {
  const e = 0.0006;
  // Four samples on a tetrahedron are enough for a central difference.
  const a = field(x + e, y - e, z - e),
    b = field(x - e, y - e, z + e),
    c = field(x - e, y + e, z - e),
    d = field(x + e, y + e, z + e);
  const gx = a - b - c + d,
    gy = c + d - a - b,
    gz = b + d - a - c;
  const length = norm(gx, gy, gz) || 1;
  return [gx / length, gy / length, gz / length];
}

// Surface nets that follow the surface from cell to cell. Only cells beside it
// are sampled, so the cost follows the area of the body and not its volume.
// A part must be at least three cells high to be found by the search lines.
export function polygonize(field: Field, { min, max }: Box, cell: number) {
  const size = min.map((low, i) => Math.ceil((max[i]! - low) / cell) + 1);
  const [nx, ny, nz] = size as Vec3;
  const values = new Float32Array(nx * ny * nz).fill(NaN);
  const vertex = new Int32Array(nx * ny * nz).fill(-1);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const sample = (i: number, j: number, k: number) => {
    const index = at(i, j, k);
    let value = values[index]!;
    if (Number.isNaN(value)) {
      value = field(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
      values[index] = value;
    }
    return value;
  };
  const surface: Surface = { points: [], normals: [], faces: [] };
  const cells: Vec3[] = [];
  const seen = new Uint8Array(nx * ny * nz);
  const queue: number[] = [];
  function visit(i: number, j: number, k: number) {
    if (i < 0 || j < 0 || k < 0 || i > nx - 2 || j > ny - 2 || k > nz - 2)
      return;
    const index = at(i, j, k);
    if (seen[index]) return;
    seen[index] = 1;
    queue.push(i, j, k);
  }
  const stride = 3;
  for (let k = 1; k < nz - 1; k += stride)
    for (let j = 1; j < ny - 1; j += stride) {
      let before = sample(0, j, k) < 0;
      for (let i = stride; i < nx + stride - 1; i += stride) {
        const next = Math.min(i, nx - 1);
        const inside = sample(next, j, k) < 0;
        if (inside !== before)
          for (let n = next - 1; n >= Math.max(0, i - stride); n--)
            if (sample(n, j, k) < 0 !== inside) {
              visit(n, j, k);
              break;
            }
        before = inside;
      }
    }
  while (queue.length) {
    const k = queue.pop()!,
      j = queue.pop()!,
      i = queue.pop()!;
    const mask = addVertex(i, j, k);
    // Continue through every face that the surface crosses.
    const crosses = (corners: number) =>
      (mask & corners) !== 0 && (mask & corners) !== corners;
    if (crosses(0x55)) visit(i - 1, j, k);
    if (crosses(0xaa)) visit(i + 1, j, k);
    if (crosses(0x33)) visit(i, j - 1, k);
    if (crosses(0xcc)) visit(i, j + 1, k);
    if (crosses(0x0f)) visit(i, j, k - 1);
    if (crosses(0xf0)) visit(i, j, k + 1);
  }

  function addVertex(i: number, j: number, k: number) {
    let mask = 0;
    const corner: number[] = [];
    for (let n = 0; n < 8; n++) {
      const value = sample(i + (n & 1), j + ((n >> 1) & 1), k + (n >> 2));
      corner.push(value);
      if (value < 0) mask |= 1 << n;
    }
    if (mask === 0 || mask === 255) return mask;
    let x = 0,
      y = 0,
      z = 0,
      count = 0;
    for (let n = 0; n < 8; n++)
      for (const axis of [1, 2, 4]) {
        if (n & axis) continue;
        const p = corner[n]!,
          q = corner[n | axis]!;
        if (p < 0 === q < 0) continue;
        const t = p / (p - q);
        x += (n & 1) + (axis === 1 ? t : 0);
        y += ((n >> 1) & 1) + (axis === 2 ? t : 0);
        z += (n >> 2) + (axis === 4 ? t : 0);
        count++;
      }
    let px = min[0] + (i + x / count) * cell,
      py = min[1] + (j + y / count) * cell,
      pz = min[2] + (k + z / count) * cell;
    // Move onto the exact surface so neighbouring patches meet without a step.
    const normal = gradient(field, px, py, pz);
    const d = clamp(field(px, py, pz), -cell / 2, cell / 2);
    px -= d * normal[0];
    py -= d * normal[1];
    pz -= d * normal[2];
    vertex[at(i, j, k)] = surface.points.length / 3;
    surface.points.push(px, py, pz);
    surface.normals.push(...normal);
    cells.push([i, j, k]);
    return mask;
  }

  const strides = [1, nx, nx * ny] as const;
  for (const place of cells) {
    const [i, j, k] = place;
    const here = at(i, j, k);
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3,
        v = (axis + 2) % 3;
      if (!place[u] || !place[v]) continue;
      const inside = values[here]! < 0;
      if (inside === values[here + strides[axis]!]! < 0) continue;
      const a = vertex[here]!,
        b = vertex[here - strides[u]!]!,
        c = vertex[here - strides[u]! - strides[v]!]!,
        d = vertex[here - strides[v]!]!;
      if (Math.min(a, b, c, d) < 0) continue;
      if (inside) surface.faces.push(a, b, c, a, c, d);
      else surface.faces.push(a, c, b, a, d, c);
    }
  }
  return surface;
}

// Cut a surface along a smooth curve instead of along its triangles. The
// `rim` turns the open edge inwards, which gives cloth a visible thickness.
export function trim(surface: Surface, keep: Field, rim = 0): Surface {
  const { points, normals } = surface;
  const out: Surface = {
    points: [...points],
    normals: [...normals],
    faces: [],
  };
  const value = (i: number) =>
    keep(points[i * 3]!, points[i * 3 + 1]!, points[i * 3 + 2]!);
  const values = Array.from({ length: points.length / 3 }, (_, i) => value(i));
  const cuts = new Map<string, number>();
  function cut(a: number, b: number) {
    const key = a < b ? a + ':' + b : b + ':' + a;
    const known = cuts.get(key);
    if (known !== undefined) return known;
    const t = values[a]! / (values[a]! - values[b]!);
    for (const list of [out.points, out.normals])
      for (let n = 0; n < 3; n++)
        list.push(mix(list[a * 3 + n]!, list[b * 3 + n]!, t));
    const index = out.points.length / 3 - 1;
    cuts.set(key, index);
    return index;
  }
  const edges: [number, number][] = [];
  for (let f = 0; f < surface.faces.length; f += 3) {
    const triangle = surface.faces.slice(f, f + 3);
    const ring: number[] = [];
    const ends: number[] = [];
    for (let n = 0; n < 3; n++) {
      const a = triangle[n]!,
        b = triangle[(n + 1) % 3]!;
      if (values[a]! >= 0) ring.push(a);
      if (values[a]! >= 0 !== values[b]! >= 0) {
        const c = cut(a, b);
        ring.push(c);
        // The kept part ends where the outline leaves it.
        if (values[a]! >= 0) ends[0] = c;
        else ends[1] = c;
      }
    }
    for (let n = 2; n < ring.length; n++)
      out.faces.push(ring[0]!, ring[n - 1]!, ring[n]!);
    if (ends.length === 2) edges.push([ends[0]!, ends[1]!]);
  }
  if (rim > 0) {
    // The rim has its own vertices, facing away from the kept part.
    const strip = new Map<number, number>();
    const turn = (index: number, side: Vec3) => {
      let first = strip.get(index);
      if (first === undefined) {
        first = out.points.length / 3;
        strip.set(index, first);
        for (const depth of [0, rim])
          for (let n = 0; n < 3; n++) {
            const at = index * 3 + n;
            out.points.push(out.points[at]! - out.normals[at]! * depth);
            out.normals.push(0);
          }
      }
      for (let n = 0; n < 6; n++) out.normals[first * 3 + n]! += side[n % 3]!;
      return first;
    };
    const start = out.points.length;
    for (const [a, b] of edges) {
      const [ex, ey, ez] = [0, 1, 2].map(
        (n) => out.points[b * 3 + n]! - out.points[a * 3 + n]!,
      ) as Vec3;
      const [nx, ny, nz] = out.normals.slice(a * 3, a * 3 + 3) as Vec3;
      const side: Vec3 = [
        ey * nz - ez * ny,
        ez * nx - ex * nz,
        ex * ny - ey * nx,
      ];
      const c = turn(a, side),
        d = turn(b, side);
      out.faces.push(d, c, c + 1, d, c + 1, d + 1);
    }
    for (let i = start; i < out.normals.length; i += 3) {
      const length = norm(
        out.normals[i]!,
        out.normals[i + 1]!,
        out.normals[i + 2]!,
      );
      for (let n = 0; n < 3; n++) out.normals[i + n]! /= length || 1;
    }
  }
  return out;
}

export type Paint = (x: number, y: number, z: number, normal: Vec3) => Vec3;
export type Bind = (x: number, y: number, z: number) => Weights;

// Collects painted and skinned pieces that share one material.
export class Sculpture {
  readonly points: number[] = [];
  readonly normals: number[] = [];
  readonly colors: number[] = [];
  readonly bones: number[] = [];
  readonly weights: number[] = [];
  readonly faces: number[] = [];

  vertex(point: Vec3, normal: Vec3, color: Vec3, weights: Weights) {
    this.points.push(...point);
    this.normals.push(...normal);
    this.colors.push(...color);
    const strongest = weights
      .filter(([, weight]) => weight > 0.001)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const total = strongest.reduce((sum, [, weight]) => sum + weight, 0) || 1;
    for (let n = 0; n < 4; n++) {
      this.bones.push(strongest[n]?.[0] ?? 0);
      this.weights.push((strongest[n]?.[1] ?? 0) / total);
    }
    return this.points.length / 3 - 1;
  }

  // Pieces on one side are sculpted once and mirrored.
  add(surface: Surface, paint: Paint, bind: Bind, mirrored = false) {
    const { points, normals, faces } = surface;
    const colors = new Map<number, Vec3>();
    for (const flip of mirrored ? [1, -1] : [1]) {
      const used = new Int32Array(points.length / 3).fill(-1);
      const copy = (index: number) => {
        if (used[index]! >= 0) return used[index]!;
        const at = index * 3;
        const x = points[at]!,
          y = points[at + 1]!,
          z = points[at + 2]!;
        const normal: Vec3 = [normals[at]!, normals[at + 1]!, normals[at + 2]!];
        let color = colors.get(index);
        if (!color) colors.set(index, (color = paint(x, y, z, normal)));
        normal[0] *= flip;
        return (used[index] = this.vertex(
          [flip * x, y, z],
          normal,
          color,
          bind(flip * x, y, z),
        ));
      };
      for (let f = 0; f < faces.length; f += 3) {
        const a = copy(faces[f]!),
          b = copy(faces[f + 1]!),
          c = copy(faces[f + 2]!);
        if (flip > 0) this.faces.push(a, b, c);
        else this.faces.push(c, b, a);
      }
    }
  }
}
