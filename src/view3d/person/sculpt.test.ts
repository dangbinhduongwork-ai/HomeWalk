import { describe, expect, it } from 'vitest';
import {
  carve,
  ellipsoid,
  gradient,
  join,
  limb,
  polygonize,
  smoothstep,
  trim,
  type Field,
  type Surface,
} from './sculpt';

const ball: Field = (x, y, z) => Math.hypot(x, y, z) - 0.05;
const around = {
  min: [-0.07, -0.07, -0.07] as [number, number, number],
  max: [0.07, 0.07, 0.07] as [number, number, number],
};

// Edges used by one triangle only, in the direction of that triangle.
function openEdges({ faces }: Surface) {
  const edges = new Set<string>();
  for (let f = 0; f < faces.length; f += 3)
    for (let n = 0; n < 3; n++)
      edges.add(faces[f + n] + ':' + faces[f + ((n + 1) % 3)]);
  return [...edges].filter(
    (edge) => !edges.has(edge.split(':').reverse().join(':')),
  );
}
function measure({ points, faces }: Surface) {
  let area = 0,
    volume = 0;
  for (let f = 0; f < faces.length; f += 3) {
    const [a, b, c] = [0, 1, 2].map((n) =>
      points.slice(faces[f + n]! * 3, faces[f + n]! * 3 + 3),
    ) as [number[], number[], number[]];
    const u = b.map((v, i) => v - a[i]!),
      v = c.map((v, i) => v - a[i]!);
    const cross = [
      u[1]! * v[2]! - u[2]! * v[1]!,
      u[2]! * v[0]! - u[0]! * v[2]!,
      u[0]! * v[1]! - u[1]! * v[0]!,
    ];
    area += Math.hypot(...cross) / 2;
    volume += cross.reduce((sum, value, i) => sum + value * a[i]!, 0) / 6;
  }
  return { area, volume };
}

describe('sculpting fields', () => {
  it('measures limbs, including one without length', () => {
    expect(limb(0.03, 0.05, 0, [0, 0, 0, 0.01], [0, 0.1, 0, 0.02])).toBeCloseTo(
      0.015,
      9,
    );
    expect(limb(0.03, 0, 0, [0, 0, 0, 0.01], [0, 0, 0, 0.01])).toBeCloseTo(
      0.02,
      9,
    );
  });
  it('measures ellipsoids at the surface and at the centre', () => {
    expect(ellipsoid(0, 0.02, 0, 0.01, 0.02, 0.03)).toBeCloseTo(0, 9);
    expect(ellipsoid(0, 0, 0, 0.01, 0.02, 0.03)).toBe(-0.01);
    expect(ellipsoid(0.05, 0, 0, 0.02, 0.02, 0.02)).toBeCloseTo(0.03, 9);
  });
  it('blends only near the seam', () => {
    expect(join(0.01, 0.5, 0.02)).toBe(0.01);
    expect(join(0.01, 0.01, 0.02)).toBeCloseTo(0.005, 9);
    expect(carve(-0.1, 0.3, 0.02)).toBe(-0.1);
    expect(carve(-0.1, -0.02, 0.01)).toBeCloseTo(0.02, 9);
  });
  it('steps smoothly in both directions', () => {
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(smoothstep(1, 0, 0.25)).toBe(1 - smoothstep(0, 1, 0.25));
  });
});

describe('polygonize', () => {
  it('closes a sphere with the right size and outward faces', () => {
    const surface = polygonize(ball, around, 0.005);
    expect(openEdges(surface)).toEqual([]);
    const { area, volume } = measure(surface);
    expect(area / (4 * Math.PI * 0.05 ** 2)).toBeCloseTo(1, 1);
    expect(volume / ((4 / 3) * Math.PI * 0.05 ** 3)).toBeCloseTo(1, 1);
    for (let i = 0; i < surface.points.length; i += 3) {
      expect(
        ball(...(surface.points.slice(i, i + 3) as [number, number, number])),
      ).toBeCloseTo(0, 5);
    }
  });
  it('points normals away from the surface', () => {
    const [x, y, z] = gradient(ball, 0, 0.05, 0);
    expect(x).toBeCloseTo(0, 6);
    expect(y).toBeCloseTo(1, 6);
    expect(z).toBeCloseTo(0, 6);
  });
  it('finds separate parts and returns nothing for an empty box', () => {
    const pair: Field = (x, y, z) =>
      Math.hypot(Math.abs(x) - 0.04, y, z) - 0.02;
    const { area } = measure(polygonize(pair, around, 0.004));
    expect(area / (8 * Math.PI * 0.02 ** 2)).toBeCloseTo(1, 1);
    expect(polygonize(() => 1, around, 0.005).faces).toEqual([]);
  });
});

describe('trim', () => {
  const surface = polygonize(ball, around, 0.005);
  it('cuts exactly on the line', () => {
    const half = trim(surface, (_x, y) => y - 0.0123);
    const used = new Set(half.faces);
    let low = Infinity;
    for (const i of used) low = Math.min(low, half.points[i * 3 + 1]!);
    expect(low).toBeCloseTo(0.0123, 6);
    const edges = openEdges(half);
    expect(edges.length).toBeGreaterThan(20);
    for (const edge of edges)
      expect(half.points[Number(edge.split(':')[0]) * 3 + 1]).toBeCloseTo(
        0.0123,
        6,
      );
  });
  it('keeps or removes everything when the line misses', () => {
    expect(trim(surface, () => 1).faces).toHaveLength(surface.faces.length);
    expect(trim(surface, () => -1).faces).toEqual([]);
  });
  it('adds a rim that faces away from the kept part', () => {
    const half = trim(surface, (_x, y) => y, 0.004);
    const first = trim(surface, (_x, y) => y).points.length / 3;
    expect(half.points.length / 3).toBeGreaterThan(first);
    for (let i = first; i < half.points.length / 3; i++)
      expect(half.normals[i * 3 + 1]).toBeLessThan(-0.99);
  });
});
