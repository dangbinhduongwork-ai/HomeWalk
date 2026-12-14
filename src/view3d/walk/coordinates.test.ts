import { describe, expect, it } from 'vitest';
import { walkAxes, walkPoint } from './coordinates';

describe('walkthrough touch coordinates', () => {
  const bounds = { left: 12, top: 48, width: 390, height: 844 };

  it('preserves unrotated touch coordinates relative to the scene', () => {
    expect(walkAxes(50, -20, false)).toEqual([50, -20]);
    expect(walkPoint(bounds, { clientX: 22, clientY: 60 }, false)).toEqual({
      x: 10,
      y: 12,
      width: 390,
      height: 844,
    });
  });

  it('matches the rotated corners and centre of the laser overlay', () => {
    for (const [x, y] of [
      [0, 0],
      [844, 390],
      [422, 195],
      [80.5, 96.25],
    ] as const) {
      expect(
        walkPoint(bounds, { clientX: 402 - y, clientY: 48 + x }, true),
      ).toEqual({ x, y, width: 844, height: 390 });
    }
  });

  it('keeps look and stick directions aligned even outside the captured area', () => {
    expect(walkAxes(15, 20, true)).toEqual([20, -15]);
    const stick = { left: 10, top: 20, width: 96, height: 96 };
    expect(walkPoint(stick, { clientX: 118, clientY: 68 }, true)).toEqual({
      x: 48,
      y: -12,
      width: 96,
      height: 96,
    });
  });
});
