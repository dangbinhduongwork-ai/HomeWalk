import { describe, expect, it } from 'vitest';
import source from '../../public/samples/nha-6x20-loi-vao-tang-2.json';
import { parseHouseFile, type Stair } from '../schema/house-file';
import { streetEntry } from '../schema/street-entry';
import { newStair } from './edits';
import { HouseStore, encodeHouse } from './house-store';
import {
  stairPivotPoint,
  rotationHandle,
  rotateStair,
  draggedAngle,
} from './stair-rotation';
import { railFields, stairDetails } from './design-fields';

const house = parseHouseFile(source);
const front = streetEntry(house)!.stair;

describe('rotating a stair on the plan', () => {
  it.each(['straight', 'l-shape', 'u-shape', 'spiral'] as const)(
    'keeps the chosen landing or centre stationary for %s',
    (style) => {
      for (const level of house.levels) {
        const input = newStair(house, level.id, [1.5, 5], { style })!;
        expect(input.railing).toBe('traditional');
        for (const mirrored of [true, false]) {
          const stair = { ...input, mirrored, rotationDeg: -24.25 };
          for (const mode of ['from', 'to', 'center'] as const) {
            const point = stairPivotPoint(stair, mode, house.levels);
            const rotated = rotateStair(stair, 397.5, point);
            expect(rotated.rotationDeg).toBe(37.5);
            const next = stairPivotPoint(rotated, mode, house.levels);
            expect(next).toEqual(point.map((x) => expect.closeTo(x, 8)));
            const restored = rotateStair(rotated, stair.rotationDeg, next);
            expect(restored.position).toEqual(
              stair.position.map((x) => expect.closeTo(x, 8)),
            );
            expect(stair.rotationDeg).toBe(-24.25);
          }
        }
      }
    },
  );
  it('measures angle changes at any zoom and snaps across 360 degrees', () => {
    const rotated = rotateStair(front, -30);
    for (const scale of [6, 35, 180]) {
      const p = rotationHandle(rotated, scale);
      const [x, y] = rotated.position;
      expect(
        (Math.hypot(p[0] - x, p[1] - y) - rotated.width / 2) * scale,
      ).toBeCloseTo(34);
      expect(draggedAngle(330, [x, y], p, [x + 1, y + 1])).toBe(45);
    }
    expect(draggedAngle(0, [0, 0], [1, 0], [2, -1])).toBeCloseTo(333.4);
    expect(draggedAngle(0, [0, 0], [1, 0], [2, -1], 15)).toBe(330);
    expect(draggedAngle(0, [0, 0], [1, 0], [2, -1], 45)).toBe(315);
    expect(draggedAngle(30, [1, 2], [1, 3], [1, 2])).toBe(30);
  });
  it('holds the upper porch at the real stair exit and restores road access with one undo', () => {
    const store = new HouseStore();
    expect(store.commit(house)).toBe(true);
    const pivot = stairPivotPoint(front, 'to', house.levels);
    expect(pivot).toEqual([4.55, expect.closeTo(-1.4)]);
    const turned = rotateStair(front, 90, pivot);
    expect(turned.position).toEqual([6.35, -1.4]);
    expect(
      store.commit({
        ...house,
        stairs: house.stairs.map((s) => (s.id === front.id ? turned : s)),
      }),
    ).toBe(true);
    expect(streetEntry(store.house)).toBeUndefined();
    expect(store.undo()).toBe(true);
    expect(streetEntry(store.house)?.stair).toEqual(front);
    expect(store.redo()).toBe(true);
    expect(
      parseHouseFile(JSON.parse(encodeHouse(store.house))).stairs,
    ).toContainEqual(turned);
  });
  it('preserves the selected timber shade when applying another property', () => {
    for (const railColor of ['#914724', '#60341f', '#a03040']) {
      const stair: Stair = { ...front, railing: 'traditional', railColor };
      const fields = railFields(stair);
      const field = fields.find((f) => f.name === 'railColor')!;
      expect(field.options?.some((f) => f.value === railColor)).toBe(true);
      const values = Object.fromEntries(fields.map((f) => [f.name, f.value]));
      expect(stairDetails(stair, values, 12).railColor).toBe(railColor);
    }
  });
});
