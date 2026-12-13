import { GEOMETRY_TOLERANCE } from '../schema/geometry';
import type { Opening } from '../schema/house-file';

export type WallPanel = {
  left: number;
  right: number;
  low: number;
  high: number;
};

export function openingFrameRail(width: number, height: number): number {
  return Math.min(0.055, width / 5, height / 5);
}

// Local coordinates relative to the middle of an opening. With the leaf
// fully open its inside face lines up with the clear edge of the jamb.
export function doorLeafDimensions(width: number, height: number) {
  const rail = openingFrameRail(width, height);
  const depth = Math.min(0.042, rail * 0.85);
  const bottom = Math.min(0.012, height * 0.04);
  return {
    width: width - 2 * rail,
    height: height - rail - bottom,
    depth,
    bottom,
    hingeX: -width / 2 + rail - depth / 2,
  };
}

export function openingCut(
  length: number,
  height: number,
  { offset, width, sillHeight, height: openingHeight }: Opening,
): WallPanel {
  return {
    left: Math.max(0, offset - width / 2),
    right: Math.min(length, offset + width / 2),
    low: sillHeight,
    high: Math.min(height, sillHeight + openingHeight),
  };
}

export function wallPanels(
  length: number,
  height: number,
  cuts: readonly WallPanel[],
) {
  if (length <= GEOMETRY_TOLERANCE || height <= GEOMETRY_TOLERANCE) return [];
  const stops = [
    ...new Set([
      0,
      length,
      ...cuts.flatMap(({ left, right }) => [left, right]),
    ]),
  ].sort((a, b) => a - b);
  const panels: WallPanel[] = [];
  let left = 0;
  for (const right of stops.slice(1)) {
    if (right - left <= GEOMETRY_TOLERANCE) {
      left = right;
      continue;
    }
    const middle = left + (right - left) / 2;
    const active = cuts
      .filter((cut) => cut.left < middle && cut.right > middle)
      .sort((a, b) => a.low - b.low);
    let low = 0;
    for (const cut of active) {
      if (cut.low - low > GEOMETRY_TOLERANCE)
        panels.push({ left, right, low, high: cut.low });
      low = Math.max(low, cut.high);
    }
    if (height - low > GEOMETRY_TOLERANCE)
      panels.push({ left, right, low, high: height });
    left = right;
  }
  return panels;
}
