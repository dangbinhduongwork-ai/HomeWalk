import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseHouseFile } from '../schema/house-file';
import type { HouseFile, Opening, Wall } from '../schema/house-file';
import { takeoffCsv } from './csv';
import { measureHouse, netWallArea, quantityKey } from './quantities';

const sampleFile = new URL(
  '../../public/samples/nha-ong-5x20.json',
  import.meta.url,
);
const sample = parseHouseFile(JSON.parse(readFileSync(sampleFile, 'utf8')));
const report = measureHouse(sample);

function expectQuantities(
  item: Parameters<typeof quantityKey>[0],
  detail: Parameters<typeof quantityKey>[1],
  first: number,
  second: number,
  total: number,
) {
  const line = report.lines.find(
    ({ key }) => key === quantityKey(item, detail),
  );
  expect(line?.quantities[0]).toBeCloseTo(first, 8);
  expect(line?.quantities[1]).toBeCloseTo(second, 8);
  expect(line?.total).toBeCloseTo(total, 8);
}

describe('5 × 20 m sample takeoff', () => {
  it('matches hand-calculated walls and paint per level and overall', () => {
    // T1: (49.2 + 14.4 + 5) × 3.2 − (4.32 + 1.92 + 3.08 + 2.20 + 1.89 + 1.68).
    // T2: (49.2 + 9.6 + 1.9 + 5) × 3 − (3.08 + 1.92 + 1.89 + 1.89 + 1.68).
    expectQuantities('wallArea', 'gach', 204.43, 186.64, 391.07);
    expectQuantities('wallVolume', 'gach', 40.886, 37.328, 78.214);
    expectQuantities('wallArea', undefined, 204.43, 186.64, 391.07);
    expectQuantities('wallVolume', undefined, 40.886, 37.328, 78.214);
    expectQuantities('wallPaint', undefined, 408.86, 373.28, 782.14);
    expectQuantities('ceilingPaint', undefined, 82.84, 86.98, 169.82);
    expectQuantities('paint', undefined, 491.7, 460.26, 951.96);
  });

  it('matches the floor and ceiling measurements of every room', () => {
    // Rectangles use the clear dimensions in the room polygons. The upstairs hall is
    // L-shaped: 4.6 × 2.8 + 2.7 × 5.0 = 26.38 m².
    const handMeasured = new Map([
      ['khach', 26.22],
      ['bep', 22.08],
      ['sanh-t1', 12.96],
      ['tam-1', 8.16],
      ['ngu-1', 17.02],
      ['ngu-2', 40.02],
      ['sanh-t2', 26.38],
      ['tam-2', 8.16],
      ['ngu-3', 12.42],
    ]);
    expect(report.rooms).toHaveLength(handMeasured.size);
    for (const { room, floorArea, ceilingArea } of report.rooms) {
      expect(floorArea).toBeCloseTo(
        handMeasured.get(room.id)! - (room.id === 'sanh-t2' ? 3.6 : 0),
        8,
      );
      expect(ceilingArea).toBeCloseTo(
        handMeasured.get(room.id)! - (room.id === 'sanh-t1' ? 3.6 : 0),
        8,
      );
    }
    expectQuantities('floor', undefined, 86.44, 83.38, 169.82);
    expectQuantities('floor', 'gach-men', 61.26, 22.78, 84.04);
    expectQuantities('floor', 'gach-chong-truot', 8.16, 8.16, 16.32);
    expectQuantities('floor', 'go', 17.02, 52.44, 69.46);
    expectQuantities('ceiling', undefined, 82.84, 86.98, 169.82);
    expectQuantities('ceiling', 'thach-cao', 26.22, 0, 26.22);
    expectQuantities('ceiling', null, 56.62, 86.98, 143.6);
  });

  it('counts each opening by kind and nominal size and assigns stairs once', () => {
    expectQuantities('door', undefined, 5, 3, 8);
    expectQuantities('door', '1,8 × 2,4 m', 1, 0, 1);
    expectQuantities('door', '1,4 × 2,2 m', 1, 0, 1);
    expectQuantities('door', '1 × 2,2 m', 1, 0, 1);
    expectQuantities('door', '0,9 × 2,1 m', 1, 2, 3);
    expectQuantities('door', '0,8 × 2,1 m', 1, 1, 2);
    expectQuantities('window', undefined, 1, 2, 3);
    expectQuantities('window', '1,6 × 1,2 m', 1, 1, 2);
    expectQuantities('window', '2,2 × 1,4 m', 0, 1, 1);
    expectQuantities('stair', undefined, 1, 0, 1);
    expectQuantities('stairFootprint', undefined, 3.6, 0, 3.6);
    expect(report.stairs).toMatchObject([
      {
        from: { id: 'tang-1' },
        to: { id: 'tang-2' },
        footprint: 3.6,
        rise: 3.4,
      },
    ]);
  });
});

describe('net wall area', () => {
  const wall: Wall = {
    id: 'wall',
    levelId: 'level',
    start: [0, 0],
    end: [3, 4],
    thickness: 0.2,
    material: 'brick',
    height: 4,
  };
  const opening: Opening = {
    id: 'door',
    wallId: 'wall',
    type: 'door',
    offset: 2,
    width: 2,
    height: 2,
    sillHeight: 0,
  };

  it('uses Euclidean length, honors overrides, and deducts overlapping openings once', () => {
    // Gross = 5 × 4. Two 2 × 2 cuts intersect over a 1 × 1 area.
    expect(
      netWallArea(wall, 3, [
        opening,
        { ...opening, id: 'window', type: 'window', offset: 3, sillHeight: 1 },
      ]),
    ).toBe(13);
    expect(netWallArea({ ...wall, height: undefined }, 3, [])).toBe(15);
  });

  it('clips floating-point overrun at the wall edges and never yields negative area', () => {
    expect(
      netWallArea({ ...wall, end: [0.3, 0], height: 0.3 }, 3, [
        { ...opening, offset: 0.15, width: 0.3 + 1e-10, height: 0.3 + 1e-10 },
      ]),
    ).toBe(0);
    expect(netWallArea({ ...wall, end: wall.start }, 3, [opening])).toBe(0);
  });

  it('weights each wall by its own thickness before totaling materials', () => {
    const house = {
      ...sample,
      walls: [
        { ...wall, levelId: 'tang-1' },
        { ...wall, id: 'thin', levelId: 'tang-1', thickness: 0.1 },
        {
          ...wall,
          id: 'upper',
          levelId: 'tang-2',
          material: 'wood',
          thickness: 0.3,
        },
      ],
      openings: [opening],
      rooms: [],
      stairs: [],
    };
    const measured = measureHouse(house);
    const totals = new Map(
      measured.lines.map(({ key, total }) => [key, total]),
    );
    expect(totals.get(quantityKey('wallVolume', 'brick'))).toBeCloseTo(
      16 * 0.2 + 20 * 0.1,
    );
    expect(totals.get(quantityKey('wallVolume', 'wood'))).toBeCloseTo(20 * 0.3);
    expect(totals.get(quantityKey('wallVolume'))).toBeCloseTo(11.2);
  });

  it('normalizes furniture kinds and omits stale unit prices on zero-quantity CSV lines', () => {
    const house: HouseFile = {
      ...sample,
      walls: [{ ...sample.walls[0]!, paintSides: 0 }],
      rooms: [],
      openings: [],
      stairs: [],
      furniture: [
        {
          id: 'p1',
          levelId: 'tang-1',
          kind: ' Person ',
          position: [1, 1],
          rotationDeg: 0,
          size: [0.48, 0.32, 1.65],
        },
        {
          id: 'g1',
          levelId: 'tang-1',
          kind: 'Glass-Railing',
          position: [2, 1],
          rotationDeg: 0,
          size: [2, 0.1, 1],
        },
        {
          id: 's1',
          levelId: 'tang-1',
          kind: ' Sofa ',
          position: [3, 1],
          rotationDeg: 0,
          size: [2, 0.9, 0.8],
        },
      ],
    };
    const measured = measureHouse(house);
    const totals = new Map(measured.lines.map((l) => [l.key, l.total]));
    expect(totals.get(quantityKey('glassRail', 'Đoạn rời'))).toBeCloseTo(2);
    expect(totals.get(quantityKey('furniture'))).toBe(1);
    expect(
      measured.lines.some(
        (l) => l.item === 'furniture' && l.detail.startsWith('Ghế sofa'),
      ),
    ).toBe(true);
    const csv = takeoffCsv(measured, new Map([[quantityKey('paint'), 50000]]));
    expect(csv).not.toContain('50000');
  });
});
