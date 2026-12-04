import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseHouseFile } from '../schema/house-file';
import { takeoffCsv } from './csv';
import { estimateCost, readPrices } from './prices';
import { measureHouse, quantityKey } from './quantities';

const path = new URL('../../public/samples/nha-ong-5x20.json', import.meta.url);
const sample = parseHouseFile(JSON.parse(readFileSync(path, 'utf8')));
const report = measureHouse(sample);

describe('rough cost estimate', () => {
  it('starts with no rates and distinguishes an explicit price of zero', () => {
    expect(readPrices(null).size).toBe(0);
    expect(estimateCost(report, readPrices(null)).total).toMatchObject({
      priced: 0,
      amount: 0,
    });
    expect(
      estimateCost(report, new Map([[quantityKey('stair'), 0]])).total,
    ).toMatchObject({ priced: 1, amount: 0 });
  });

  it('matches hand priced material, paint, and openings without double-counting subtotals', () => {
    const prices = new Map([
      [quantityKey('wallVolume', 'gach'), 100_000],
      [quantityKey('paint'), 20_000],
      [quantityKey('door', '0,9 × 2,1 m'), 750_000],
      [quantityKey('wallArea', 'gach'), 99_999],
    ]);
    const estimate = estimateCost(report, prices);
    expect(estimate.levels).toMatchObject([
      { amount: 14_744_600, priced: 3 }, // 40.886 × 100,000 + 495.30 × 20,000 + 750,000.
      { amount: 14_438_000, priced: 3 }, // 37.328 × 100,000 + 460.26 × 20,000 + 1,500,000.
    ]);
    expect(estimate.total).toMatchObject({ amount: 29_182_600, priced: 3 });
    expect(estimate.total.items).toBeGreaterThan(estimate.total.priced);
  });

  it('rounds priced quantities per level and rolls up the rounded values', () => {
    const paint = quantityKey('paint');
    const estimate = estimateCost(report, new Map([[paint, 2]]));
    expect(estimate.lines.get(paint)).toEqual({
      levels: [991, 921],
      total: 1912,
    });
    expect(estimate.total.amount).toBe(1912);
  });

  it('reads valid stored prices while discarding invalid entries', () => {
    expect(
      readPrices(
        JSON.stringify([
          ['brick', 0],
          ['floor', 123],
          ['negative', -1],
          ['text', '5'],
          ['fraction', 2.5],
          ['huge', Number.MAX_SAFE_INTEGER + 1],
          null,
        ]),
      ),
    ).toEqual(
      new Map([
        ['brick', 0],
        ['floor', 123],
      ]),
    );
  });
});

it('exports quantities, blank prices, priced totals, room measurements, and stair details', () => {
  const csv = takeoffCsv(report, new Map([[quantityKey('stair'), 12_000]]));
  expect(csv.startsWith('\uFEFF')).toBe(true);
  expect(csv).toContain('"Toàn nhà",,,"Cầu thang","","","bộ",1,12000,12000');
  expect(csv).toContain(
    '"Toàn nhà",,,"Thể tích tường","","gach","m³",78.214,,',
  );
  expect(csv).toContain('"Toàn nhà",,,"Cửa đi","","0,9 × 2,1 m","cái",3,,\r\n');
  expect(csv).toContain(
    '"Ước tính sơ bộ","","1/15 hạng mục có đơn giá","VND",,,12000',
  );
  expect(csv).toContain(
    '"Theo phòng","tang-1","Tầng 1","Diện tích sàn","Phòng khách"',
  );
  expect(csv).toContain(
    '"Theo cầu thang","tang-1","Tầng 1","Chênh cao cầu thang","cau-thang-chinh","Tầng 2","m",3.4,,',
  );
});

it('preserves CSV delimiters and quotes in model names and treats formulas as text', () => {
  const [first, second] = sample.levels;
  const modified = {
    ...sample,
    levels: [{ ...first!, name: '=2+2,"Tầng 1"' }, second!],
  };
  const csv = takeoffCsv(measureHouse(modified), new Map());
  expect(csv).toContain('"\u0027=2+2,""Tầng 1"""');
});
