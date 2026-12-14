import { expect, it } from 'vitest';
import source from '../../public/samples/nha-6x20-loi-vao-tang-2.json';
import { parseHouseFile } from '../schema/house-file';
import { measureHouse } from './quantities';
import { getLinePrice, saveLinePrice } from './prices';

it('keeps edits to different rows independent, including zero and deleting a migrated price', () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
  };
  const legacy = new Map([['frame', 5]]);
  expect(getLinePrice(storage, 'frame', legacy)).toBe(5);
  saveLinePrice(storage, 'paint', 0);
  saveLinePrice(storage, 'frame', 12);
  expect(getLinePrice(storage, 'paint', legacy)).toBe(0);
  saveLinePrice(storage, 'frame', undefined);
  expect(getLinePrice(storage, 'frame', legacy)).toBeUndefined();
  expect(() => saveLinePrice(storage, 'frame', -1)).toThrow();
});
it('separates frame, glass, open passages and paintable ceilings', () => {
  const house = parseHouseFile(source);
  const { lines } = measureHouse(house);
  const doors = lines.filter(
    (l) => l.item === 'door' && l.detail.includes('1,18 × 2,5 m'),
  );
  expect(doors.map((d) => d.total).sort()).toEqual([1, 2]);
  expect(doors.find((d) => d.detail.includes('Kính lùa'))?.total).toBe(1);
  expect(lines.find((l) => l.item === 'ceilingPaint')!.total).toBeCloseTo(
    184.223,
    3,
  );
  const changed = measureHouse({
    ...house,
    rooms: house.rooms.map((r) => ({ ...r, paintCeiling: true })),
    openings: house.openings.map((o) =>
      o.id === 't2-cua-chinh' ? { ...o, doorStyle: 'passage' } : o,
    ),
  });
  expect(
    changed.lines.find((l) => l.item === 'ceilingPaint')!.total,
  ).toBeCloseTo(211.663, 3);
  expect(changed.lines.find((l) => l.item === 'passage')?.rate).toBe(false);
});

it('prices sloped ground and optional furniture but includes a roof only once', () => {
  const house = parseHouseFile(source);
  const site = house.site![0]!;
  const model = {
    ...house,
    site: [
      {
        ...site,
        kind: 'ramp' as const,
        start: [0, 0] as [number, number],
        end: [3, 0] as [number, number],
        startHeight: 0,
        endHeight: 4,
        width: 2,
      },
    ],
    walls: house.walls.map((w) => ({ ...w, paintSides: 1 as const })),
  };
  const { lines } = measureHouse(model);
  const qty = (kind: string) =>
    lines.find((l) => l.item === kind && !l.detail)?.total;
  expect(qty('wallPaint')).toBeCloseTo(qty('wallArea')!);
  expect(qty('site')).toBe(10);
  const roofs = lines.filter((l) => l.item === 'roof');
  expect(roofs).toHaveLength(2);
  expect(roofs.every((l) => !l.rate)).toBe(true);
  expect(roofs.find((l) => l.detail === 'Mái tre')?.total).toBeCloseTo(27.44);
  expect(roofs.find((l) => l.detail === 'Mái bằng')?.total).toBeCloseTo(8.99);
  expect(lines.some((l) => l.item === 'furniture' && l.rate)).toBe(false);
  expect(
    measureHouse(model, true).lines.some(
      (l) => l.item === 'furniture' && l.rate,
    ),
  ).toBe(true);
});
