import { expect, it } from 'vitest';
import { wallPanels } from './wall-panels';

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
  const panels = wallPanels(4, 3, [...openings]);
  const area = panels.reduce(
    (sum, panel) => sum + (panel.right - panel.left) * (panel.high - panel.low),
    0,
  );
  expect(area).toBeCloseTo(9.5);
  expect(wallPanels(0, 3, [])).toEqual([]);
});
