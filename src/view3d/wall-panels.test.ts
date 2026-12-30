import { expect, it } from 'vitest';
import { openingCut, wallPanels } from '../schema/wall-panels';

it('builds solid panels around overlapping openings without counting their overlap twice', () => {
  const openings = [
    {
      id: '1',
      wallId: 'wall',
      type: 'door',
      width: 1,
      offset: 1,
      height: 2,
      sillHeight: 0,
    },
    {
      id: '2',
      wallId: 'wall',
      type: 'window',
      width: 1,
      offset: 1.5,
      height: 1,
      sillHeight: 1,
    },
  ] as const;
  const panels = wallPanels(
    4,
    3,
    openings.map((opening) => openingCut(4, 3, opening)),
  );
  const area = panels.reduce(
    (sum, panel) => sum + (panel.right - panel.left) * (panel.high - panel.low),
    0,
  );
  expect(area).toBeCloseTo(9.5);
  expect(wallPanels(0, 3, [])).toEqual([]);
});

it('clips an opening within floating-point tolerance of the wall perimeter', () => {
  const cut = openingCut(0.3, 2, {
    id: 'full',
    wallId: 'wall',
    type: 'door',
    offset: 0.15,
    width: 0.1 + 0.2,
    height: 2 + 1e-10,
    sillHeight: 0,
  });
  expect(cut).toEqual({ left: 0, right: 0.3, low: 0, high: 2 });
  expect(wallPanels(0.3, 2, [cut])).toEqual([]);
  expect(wallPanels(4, 0, [])).toEqual([]);
});
