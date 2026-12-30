import { describe, expect, it } from 'vitest';
import sample from '../../public/samples/nha-ong-5x20.json';
import { parseHouseFile } from '../schema/house-file';
import type { HouseFile } from '../schema/house-file';
import {
  buildAreaSummary,
  buildOpeningCatalog,
  drawScheduleSheet,
} from './schedules';

const house = parseHouseFile(sample);

describe('blueprint schedules', () => {
  it('groups identical doors and windows deterministically and skips passages', () => {
    const withPassage: HouseFile = {
      ...house,
      openings: [
        ...house.openings,
        {
          id: 'passage-test',
          wallId: house.walls[0]!.id,
          type: 'door',
          doorStyle: 'passage',
          offset: 0.5,
          width: 0.9,
          height: 2.1,
          sillHeight: 0,
        },
      ],
    };
    const { byId, rows } = buildOpeningCatalog(withPassage);
    expect(byId.has('passage-test')).toBe(false);
    expect(rows.some((r) => r.code === 'D1')).toBe(true);
    const doorTotal = rows
      .filter((r) => r.code.startsWith('D'))
      .reduce((s, r) => s + r.total, 0);
    const expectedDoors = house.openings.filter(
      (o) => o.type === 'door' && o.doorStyle !== 'passage',
    ).length;
    expect(doorTotal).toBe(expectedDoors);
    for (const row of rows) {
      const sumByLevel = [...row.byLevel.values()].reduce((s, n) => s + n, 0);
      expect(sumByLevel).toBe(row.total);
    }
  });

  it('summarizes room areas per level and grand total', () => {
    const summary = buildAreaSummary(house);
    expect(summary.levels).toHaveLength(house.levels.length);
    const recomputed = summary.levels.reduce(
      (s, lvl) => s + lvl.rooms.reduce((rs, r) => rs + r.floorArea, 0),
      0,
    );
    expect(summary.grandTotal).toBeCloseTo(recomputed, 5);
    expect(summary.grandTotal).toBeGreaterThan(0);
  });

  it('renders a compact schedule sheet that fits A4 landscape', () => {
    const drawing = drawScheduleSheet(house);
    const w = drawing.bounds.right - drawing.bounds.left;
    const h = drawing.bounds.bottom - drawing.bounds.top;
    expect(w).toBeLessThanOrEqual(275);
    expect(h).toBeLessThanOrEqual(156);
    expect(drawing.content).toContain('data-schedule="openings"');
    expect(drawing.content).toContain('data-schedule="areas"');
    expect(drawing.content).toContain('data-schedule="legend"');
    expect(drawing.content).toContain('D1');
    expect(drawing.content).toContain('>T1</text>');
    expect(drawing.content).toContain('>T2</text>');
    expect(drawing.content).toContain('>Tổng</text>');
  });

  it('handles an empty house cleanly', () => {
    const empty: HouseFile = {
      version: 1,
      meta: { name: 'Trống', northAngleDeg: 0 },
      levels: [],
      walls: [],
      openings: [],
      rooms: [],
      stairs: [],
      furniture: [],
    };
    const drawing = drawScheduleSheet(empty);
    expect(drawing.content).toContain('Chưa có cửa');
    expect(drawing.content).toContain('Chưa có phòng');
  });
});
