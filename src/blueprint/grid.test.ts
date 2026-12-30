import { describe, expect, it } from 'vitest';
import type { Wall } from '../schema/house-file';
import { drawGridAxes, extractStructuralGrid } from './grid';

const wall = (
  id: string,
  start: [number, number],
  end: [number, number],
  material = 'gach',
): Wall => ({
  id,
  levelId: 't1',
  start,
  end,
  thickness: 0.2,
  material,
});

describe('structural grid extraction', () => {
  it('clusters nearly-collinear walls and skips short or glass-railing walls', () => {
    const walls = [
      wall('v1', [0, 0], [0, 5]),
      wall('v1-near', [0.08, 5], [0.08, 10]),
      wall('v2', [5, 0], [5, 10]),
      wall('v-short', [2.5, 0], [2.5, 0.3]),
      wall('v-rail', [3, 0], [3, 5], 'glass-railing'),
      wall('v-zero', [1, 1], [1, 1]),
      wall('h1', [0, 0], [5, 0]),
      wall('h2', [0, 4], [5, 4]),
      wall('h3', [0, 10], [5, 10]),
      wall('diag', [0, 0], [5, 5]),
    ];
    const grid = extractStructuralGrid(walls);
    expect(grid.vertical.map((a) => a.label)).toEqual(['1', '2']);
    expect(grid.vertical[0]!.coord).toBeCloseTo(0.04, 2);
    expect(grid.vertical[1]!.coord).toBeCloseTo(5, 2);
    expect(grid.horizontal.map((a) => a.label)).toEqual(['A', 'B', 'C']);
    expect(grid.horizontal.map((a) => a.coord)).toEqual([0, 4, 10]);
  });

  it('returns empty axes when fewer than two walls align in a direction', () => {
    const grid = extractStructuralGrid([wall('single', [0, 0], [4, 0])]);
    expect(grid.vertical).toEqual([]);
    expect(grid.horizontal).toEqual([]);
  });

  it('renders grid axis bubbles and bounds cleanly', () => {
    const grid = extractStructuralGrid([
      wall('v1', [0, 0], [0, 10]),
      wall('v2', [5, 0], [5, 10]),
      wall('h1', [0, 0], [5, 0]),
      wall('h2', [0, 10], [5, 10]),
    ]);
    const result = drawGridAxes(
      grid,
      { left: 0, top: 0, width: 5, height: 10 },
      10,
      {
        topBubbleY: -18,
        leftBubbleX: -12,
        bottomEndY: 105,
        rightEndX: 64,
      },
    );
    expect(result.content).toContain('data-grid-axis="1"');
    expect(result.content).toContain('data-grid-axis="2"');
    expect(result.content).toContain('data-grid-axis="A"');
    expect(result.content).toContain('data-grid-axis="B"');
    expect(result.bounds.top).toBeLessThan(-19);
    expect(result.bounds.left).toBeLessThan(-13);
  });
});
