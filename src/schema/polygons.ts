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
  const a = edges(first),
    b = edges(second);
  const levels = new Set([...first, ...second].map((p) => p[1]));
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
