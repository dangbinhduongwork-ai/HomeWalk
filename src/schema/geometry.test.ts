import { describe, expect, it } from 'vitest';
import { pointOnWall, roomArea, wallLength } from './geometry';
import type { Point2D, Wall } from './house-file';

const wall = { start: [-4, 1], end: [-1, 5] } satisfies Pick<
  Wall,
  'start' | 'end'
>;

describe('wallLength', () => {
  it('measures the Euclidean distance in meters', () => {
    expect(wallLength(wall)).toBe(5);
  });

  it('returns zero for coincident endpoints', () => {
    expect(wallLength({ start: wall.start, end: wall.start })).toBe(0);
  });
});

describe('pointOnWall', () => {
  it('locates a point at a distance from the start of a diagonal wall', () => {
    expect(pointOnWall(wall, 2.5)).toEqual([-2.5, 3]);
    expect(pointOnWall({ start: wall.end, end: wall.start }, 1)).toEqual([
      -1.6, 4.2,
    ]);
  });

  it('clamps offsets outside the segment to the nearest endpoint', () => {
    expect(pointOnWall(wall, -1)).toEqual(wall.start);
    expect(pointOnWall(wall, 5 + 1e-10)).toEqual(wall.end);
  });

  it('returns the start for a zero-length wall', () => {
    expect(pointOnWall({ start: wall.start, end: wall.start }, 1)).toEqual(
      wall.start,
    );
  });
});

describe('roomArea', () => {
  const concave: Point2D[] = [
    [0, 0],
    [4, 0],
    [4, 2],
    [2, 2],
    [2, 4],
    [0, 4],
    [0, 0],
  ];

  it('measures a concave polygon in square meters in either winding order', () => {
    expect(roomArea({ polygon: concave })).toBe(12);
    expect(roomArea({ polygon: [...concave].reverse() })).toBe(12);
  });

  it('implicitly closes a sequence of vertices', () => {
    expect(roomArea({ polygon: concave.slice(0, -1) })).toBe(12);
  });

  it('handles fractional dimensions with a far-away origin', () => {
    const origin = 1e9;
    const polygon: Point2D[] = [
      [origin, origin],
      [origin + 2.5, origin],
      [origin + 2.5, origin + 1.25],
      [origin, origin + 1.25],
      [origin, origin],
    ];
    expect(roomArea({ polygon })).toBe(3.125);
  });

  it('returns zero when the polygon has no area', () => {
    expect(roomArea({ polygon: [] })).toBe(0);
    expect(
      roomArea({
        polygon: [
          [0, 0],
          [1, 1],
          [2, 2],
          [0, 0],
        ],
      }),
    ).toBe(0);
  });
});
