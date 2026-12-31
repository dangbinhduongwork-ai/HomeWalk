import { describe, expect, it } from 'vitest';
import sample from '../../public/samples/nha-ong-5x20.json';
import { upgradeLegacyHouse } from '../schema/house';
import { parseHouseFile } from '../schema/house-file';
import { generateFittingSheets, generateSheets } from './sheets';
import type { SheetOptions } from './sheets';

const house = parseHouseFile(sample);
const options: SheetOptions = { paper: 'A3', scale: 100, date: '04/12/2026' };
const sheets = generateSheets(house, options);
const roomHouse = (name: string, width: number, depth: number) =>
  parseHouseFile(
    upgradeLegacyHouse({ name, units: 'm', width, depth, height: 3 }),
  );

describe('sample house drawing set', () => {
  it.each(sheets)('matches the SVG snapshot for $id', ({ svg }) => {
    expect(svg.replaceAll('><', '>\n<')).toMatchSnapshot();
  });

  it('shows both exterior spans, individual opening chains and areas on the plans', () => {
    const [ground, upper] = sheets;
    for (const plan of [ground, upper]) {
      expect(plan?.svg).toContain('data-dimension="5000">5000');
      expect(plan?.svg).toContain('data-dimension="20000">20000');
      expect(plan?.svg).toContain('data-dimension="19800">19800');
      expect(plan?.svg).toContain(' m²');
    }
    const chain = ground?.svg.match(
      /data-wall-chain="t1-mat-tien".*?<\/g>/,
    )?.[0];
    expect(
      [...(chain?.matchAll(/data-dimension="(\d+)"/g) ?? [])].map(
        (match) => match[1],
      ),
    ).toEqual(['1500', '1800', '1500']);
    expect(ground?.svg).toContain('26,22 m²');
    expect(upper?.svg).toContain('aria-label="Hướng Bắc"');
  });

  it('annotates the modeled floor and ceiling heights on every profile', () => {
    expect(sheets).toHaveLength(9);
    const profiles = sheets.filter(
      (s) =>
        s.id.startsWith('elevation:') ||
        s.id === 'section' ||
        s.id === 'section-b',
    );
    expect(profiles).toHaveLength(6);
    for (const { svg } of profiles) {
      for (const level of ['+0', '+3200', '+3400', '+6400'])
        expect(svg).toContain(`data-elevation="${level}">${level}`);
      expect(svg).toContain('Đỉnh mái');
      expect(svg).toContain('data-profile-dim=');
    }
  });

  it('includes furniture, grid axes, opening tags, stair notes, cross section, schedule and page numbers', () => {
    const [ground] = sheets;
    expect(ground?.svg).toContain('data-plan-furniture=');
    expect(ground?.svg).toContain('data-grid-axis="1"');
    expect(ground?.svg).toContain('data-opening-tag="D1"');
    expect(ground?.svg).toContain('data-stair-note="LÊN · 19 bậc"');
    expect(ground?.svg).toContain('data-floor-cos=');
    expect(ground?.svg).toContain('Tờ 1/9');
    expect(sheets.find((s) => s.id === 'section-b')?.title).toBe('Mặt cắt B–B');
    const schedule = sheets.find((s) => s.id === 'schedule');
    expect(schedule?.svg).toContain('data-schedule="openings"');
    expect(schedule?.svg).toContain('data-schedule="areas"');
    expect(schedule?.svg).toContain('Tờ 9/9');
  });

  it('preserves the actual paper size and scale including when a sheet exceeds its page', () => {
    for (const sheet of generateSheets(house, { ...options, paper: 'A4' })) {
      expect([sheet.width, sheet.height].sort((a, b) => a - b)).toEqual([
        210, 297,
      ]);
      expect(sheet.fits).toBe(true);
    }
    const plans = generateSheets(house, {
      ...options,
      paper: 'A4',
      scale: 50,
    }).slice(0, 2);
    for (const plan of plans) {
      expect(plan.fits).toBe(false);
      expect(plan.plan?.scale).toBe(20);
      expect(plan.svg).toContain('Tỷ lệ 1:50');
      expect(plan.svg).toContain('data-dimension="20000">20000');
    }
  });

  it('picks the largest standard scale that fits a big plot on the paper', () => {
    const { date } = options;
    expect(generateFittingSheets(house, { paper: 'A3', date }).scale).toBe(100);
    for (const [w, d, scale] of [
      [25, 28, 125],
      [30, 30, 150],
      [40, 40, 200],
    ] as const) {
      const large = roomHouse('Nhà lớn', w, d);
      const result = generateFittingSheets(large, { paper: 'A3', date });
      expect(result.scale).toBe(scale);
      expect(result.sheets.every(({ fits }) => fits)).toBe(true);
      expect(result.sheets[0]?.svg).toContain(`Tỷ lệ 1:${scale}`);
    }
    // Too big even at 1:200: small sheets can still be exported.
    const huge = generateFittingSheets(roomHouse('Rất lớn', 90, 90), {
      paper: 'A4',
      date,
    });
    expect(huge.sheets.some(({ fits }) => fits)).toBe(true);
    expect(huge.sheets.some(({ fits }) => !fits)).toBe(true);
  });

  it('changes the section geometry when a custom cut is moved', () => {
    const changed = generateSheets(house, {
      ...options,
      cut: [
        [0, 10],
        [5, 10],
      ],
    });
    const across = changed.find((s) => s.id === 'section');
    const original = sheets.find((s) => s.id === 'section');
    expect(across?.id).toBe('section');
    expect(across?.svg).toContain('fill="url(#cut-hatch)"');
    expect(across?.svg).not.toBe(original?.svg);
    expect(changed.slice(2, 6)).toEqual(sheets.slice(2, 6));
  });
});

it('draws the actual stair style in both plan and section and annotates net areas', () => {
  const drawings = (style: 'straight' | 'l-shape' | 'u-shape' | 'spiral') =>
    generateSheets(
      {
        ...house,
        rooms: [],
        walls: [],
        openings: [],
        stairs: [{ ...house.stairs[0]!, style, width: 2.2, length: 3.2 }],
      },
      options,
    );
  const sets = (['straight', 'l-shape', 'u-shape', 'spiral'] as const).map(
    drawings,
  );
  expect(new Set(sets.map((s) => s[0]!.svg)).size).toBe(4);
  expect(
    new Set(sets.map((s) => s.find((x) => x.id === 'section')!.svg)).size,
  ).toBe(4);
  expect(sheets[1]?.svg).toContain('22,78 m²');
});
