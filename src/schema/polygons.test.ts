import { describe, expect, it } from 'vitest';
import { roomArea } from './geometry';
import type { Point2D } from './house-file';
import { triangulatePolygon } from './polygons';

function trianglesArea(contour: readonly Point2D[], indices: number[]) {
  let total = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = contour[indices[i]!]!;
    const b = contour[indices[i + 1]!]!;
    const c = contour[indices[i + 2]!]!;
    total += roomArea({ polygon: [a, b, c, a] });
  }
  return total;
}

describe('triangulatePolygon', () => {
  it('handles degenerate contours and simple convex polygons', () => {
    expect(triangulatePolygon([])).toEqual([]);
    expect(
      triangulatePolygon([
        [0, 0],
        [2, 0],
      ]),
    ).toEqual([]);
    const rect: Point2D[] = [
      [0, 0],
      [4, 0],
      [4, 3],
      [0, 3],
    ];
    const indices = triangulatePolygon(rect);
    expect(indices).toHaveLength(6);
    expect(trianglesArea(rect, indices)).toBeCloseTo(12, 9);
  });

  it('matches area for concave L-shape and U-shape polygons in both windings', () => {
    const lShape: Point2D[] = [
      [0, 0],
      [4, 0],
      [4, 1],
      [1, 1],
      [1, 4],
      [0, 4],
    ];
    const uShape: Point2D[] = [
      [0, 0],
      [6, 0],
      [6, 5],
      [4, 5],
      [4, 2],
      [2, 2],
      [2, 5],
      [0, 5],
    ];
    for (const contour of [
      lShape,
      [...lShape].reverse(),
      uShape,
      [...uShape].reverse(),
    ]) {
      const indices = triangulatePolygon(contour);
      expect(indices).toHaveLength((contour.length - 2) * 3);
      expect(trianglesArea(contour, indices)).toBeCloseTo(
        roomArea({ polygon: [...contour, contour[0]!] }),
        9,
      );
    }
  });

  it('handles collinear edge vertices cleanly', () => {
    const contour: Point2D[] = [
      [0, 0],
      [2, 0],
      [4, 0],
      [4, 3],
      [2, 3],
      [0, 3],
    ];
    const indices = triangulatePolygon(contour);
    expect(trianglesArea(contour, indices)).toBeCloseTo(12, 9);
  });

  it('validates degeneracy and normalizes winding for 3-vertex triangles', () => {
    expect(
      triangulatePolygon([
        [0, 0],
        [1, 0],
        [2, 0],
      ]),
    ).toEqual([]);
    expect(
      triangulatePolygon([
        [0, 0],
        [Number.NaN, 0],
        [0, 2],
      ]),
    ).toEqual([]);
    // CW triangle in XY should be normalized to CCW.
    expect(
      triangulatePolygon([
        [0, 0],
        [0, 2],
        [2, 0],
      ]),
    ).toEqual([2, 1, 0]);
  });
});
