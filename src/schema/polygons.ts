import {
  GEOMETRY_TOLERANCE as EPS,
  pointsCoincide,
  wallLength,
} from './geometry';
import type { Point2D, Wall } from './house-file';

type Segment = Pick<Wall, 'start' | 'end'>;
const cross = (a: Point2D, b: Point2D, c: Point2D) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

// Interval covered by b on the axis of a, in meters. End contact has no length.
export function sharedSpan(
  a: Segment,
  b: Segment,
): [number, number] | undefined {
  const length = wallLength(a);
  if (
    length <= EPS ||
    Math.abs(cross(a.start, a.end, b.start)) > EPS * length ||
    Math.abs(cross(a.start, a.end, b.end)) > EPS * length
  )
    return;
  const along = ([x, y]: Point2D) =>
    ((x - a.start[0]) * (a.end[0] - a.start[0]) +
      (y - a.start[1]) * (a.end[1] - a.start[1])) /
    length;
  const first = along(b.start),
    last = along(b.end);
  const left = Math.max(0, Math.min(first, last)),
    right = Math.min(length, Math.max(first, last));
  return right - left > EPS ? [left, right] : undefined;
}

function edges(polygon: Point2D[]): Segment[] {
  return polygon
    .slice(0, -1)
    .map((start, i) => ({ start, end: polygon[i + 1]! }));
}

function meets(a: Segment, b: Segment) {
  for (const axis of [0, 1] as const) {
    if (
      Math.max(a.start[axis], a.end[axis]) + EPS <
        Math.min(b.start[axis], b.end[axis]) ||
      Math.min(a.start[axis], a.end[axis]) - EPS >
        Math.max(b.start[axis], b.end[axis])
    )
      return false;
  }
  const straddles = (u: Segment, v: Segment) => {
    const t = EPS * wallLength(u);
    const x = cross(u.start, u.end, v.start),
      y = cross(u.start, u.end, v.end);
    return Math.min(x, y) <= t && Math.max(x, y) >= -t;
  };
  return straddles(a, b) && straddles(b, a);
}

export function isSimpleRoom(polygon: Point2D[]) {
  if (polygon.length < 4 || !pointsCoincide(polygon[0]!, polygon.at(-1)!))
    return false;
  const sides = edges(polygon);
  for (const [i, a] of sides.entries()) {
    if (wallLength(a) <= EPS) return false;
    for (let j = 0; j < i; j++) {
      const b = sides[j]!;
      const neighbours = i === j + 1 || (j === 0 && i === sides.length - 1);
      if (neighbours ? sharedSpan(a, b) : meets(a, b)) return false;
    }
  }
  return true;
}

function spans(sides: Segment[], height: number) {
  const xs: number[] = [];
  for (const {
    start: [x, y],
    end: [u, v],
  } of sides) {
    if (y > height !== v > height)
      xs.push(x + ((height - y) * (u - x)) / (v - y));
  }
  return xs.sort((a, b) => a - b);
}

// Between successive vertices and crossings the overlap width is linear.
// Its midpoint therefore gives the exact area of each horizontal strip.
export function overlapArea(first: Point2D[], second: Point2D[]): number {
  return regionOverlap({ polygon: first }, { polygon: second });
}

// A closed outline without the enclosed voids. Even-odd spans handle both.
export type Region = { polygon: Point2D[]; holes?: Point2D[][] };

export function regionOverlap(first: Region, second: Region): number {
  const ringsA = [first.polygon, ...(first.holes ?? [])],
    ringsB = [second.polygon, ...(second.holes ?? [])];
  const a = ringsA.flatMap(edges),
    b = ringsB.flatMap(edges);
  const levels = new Set([...ringsA, ...ringsB].flat().map((p) => p[1]));
  for (const s of a) {
    for (const t of b) {
      if (!meets(s, t)) continue;
      const h0 = cross(s.start, s.end, t.start),
        h1 = cross(s.start, s.end, t.end);
      if ((h0 > 0 && h1 < 0) || (h0 < 0 && h1 > 0))
        levels.add(t.start[1] + ((t.end[1] - t.start[1]) * h0) / (h0 - h1));
    }
  }
  const rows = [...levels].sort((x, y) => x - y);
  let area = 0;
  for (let i = 1; i < rows.length; i++) {
    const low = rows[i - 1]!,
      high = rows[i]!;
    if (high - low <= EPS) continue;
    const y = low + (high - low) / 2,
      xs = spans(a, y),
      ys = spans(b, y);
    let j = 0,
      k = 0;
    while (j + 1 < xs.length && k + 1 < ys.length) {
      const rightA = xs[j + 1]!,
        rightB = ys[k + 1]!;
      const width = Math.min(rightA, rightB) - Math.max(xs[j]!, ys[k]!);
      if (width > EPS) area += width * (high - low);
      if (rightA < rightB) j += 2;
      else k += 2;
    }
  }
  return area;
}

// Broad phase only. Touching edges still go through the exact polygon test.
export function polygonBounds(polygon: readonly Point2D[]) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const [x, y] of polygon) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, right, top, bottom };
}
export function boundsIntersect(
  a: ReturnType<typeof polygonBounds>,
  b: ReturnType<typeof polygonBounds>,
) {
  return (
    a.left <= b.right &&
    a.right >= b.left &&
    a.top <= b.bottom &&
    a.bottom >= b.top
  );
}

// Pure ear-clipping triangulator for simple 2D open contours (no repeated last vertex).
// Returns flat triangle vertex-index triples into `contour`.
export function triangulatePolygon(contour: readonly Point2D[]): number[] {
  const n = contour.length;
  if (n < 3) return [];

  let signed = 0;
  for (let i = 0; i < n; i++) {
    const a = contour[i]!;
    const b = contour[(i + 1) % n]!;
    signed += a[0] * b[1] - a[1] * b[0];
  }
  if (!Number.isFinite(signed) || Math.abs(signed) <= EPS * EPS) return [];

  const ring = Array.from({ length: n }, (_, i) =>
    signed < 0 ? n - 1 - i : i,
  );
  const triangles: number[] = [];

  // Remove consecutive coincident vertices first.
  for (let i = ring.length - 1; i >= 0 && ring.length > 3; i--) {
    const curr = contour[ring[i]!]!;
    const next = contour[ring[(i + 1) % ring.length]!]!;
    if (pointsCoincide(curr, next)) ring.splice(i, 1);
  }

  const inTriangle = (p: Point2D, a: Point2D, b: Point2D, c: Point2D) =>
    cross(a, b, p) >= -EPS * EPS &&
    cross(b, c, p) >= -EPS * EPS &&
    cross(c, a, p) >= -EPS * EPS;

  let guard = ring.length * ring.length + 10;
  while (ring.length > 3 && guard-- > 0) {
    const len = ring.length;
    let clipped = false;
    for (let i = 0; i < len; i++) {
      const pi = ring[(i - 1 + len) % len]!;
      const ci = ring[i]!;
      const ni = ring[(i + 1) % len]!;
      const a = contour[pi]!;
      const b = contour[ci]!;
      const c = contour[ni]!;
      if (cross(a, b, c) <= EPS * EPS) continue;
      let containsVertex = false;
      for (let j = 0; j < len; j++) {
        const idx = ring[j]!;
        if (idx === pi || idx === ci || idx === ni) continue;
        if (inTriangle(contour[idx]!, a, b, c)) {
          containsVertex = true;
          break;
        }
      }
      if (containsVertex) continue;
      triangles.push(pi, ci, ni);
      ring.splice(i, 1);
      clipped = true;
      break;
    }
    if (clipped) continue;
    // Remove collinear vertices if no strict ear was found due to T/edge stops.
    for (let i = 0; i < len; i++) {
      const pi = ring[(i - 1 + len) % len]!;
      const ci = ring[i]!;
      const ni = ring[(i + 1) % len]!;
      const a = contour[pi]!;
      const b = contour[ci]!;
      const c = contour[ni]!;
      if (Math.abs(cross(a, b, c)) <= EPS * EPS) {
        ring.splice(i, 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) break;
  }
  if (ring.length === 3) {
    const [i0, i1, i2] = [ring[0]!, ring[1]!, ring[2]!];
    if (Math.abs(cross(contour[i0]!, contour[i1]!, contour[i2]!)) > EPS * EPS) {
      triangles.push(i0, i1, i2);
    }
  }
  return triangles;
}
