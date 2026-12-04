import { GEOMETRY_TOLERANCE } from '../schema/geometry';
import type { Opening } from '../schema/house-file';

export function wallPanels(
  length: number,
  height: number,
  openings: Opening[],
) {
  const cuts = openings.map(
    ({ offset, width, sillHeight, height: openingHeight }) => ({
      left: Math.max(0, offset - width / 2),
      right: Math.min(length, offset + width / 2),
      low: sillHeight,
      high: Math.min(height, sillHeight + openingHeight),
    }),
  );
  const stops = [
    ...new Set([
      0,
      length,
      ...cuts.flatMap(({ left, right }) => [left, right]),
    ]),
  ].sort((a, b) => a - b);
  const panels: { left: number; right: number; low: number; high: number }[] =
    [];
  let left = 0;
  for (const right of stops.slice(1)) {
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
  return panels.filter(({ left, right }) => right - left > GEOMETRY_TOLERANCE);
}
