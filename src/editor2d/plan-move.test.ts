import { describe, expect, it } from 'vitest';
import sample from '../../public/samples/nha-ong-5x20.json';
import { parseHouseFile, type Point2D } from '../schema/house-file';
import { roomArea, wallLength } from '../schema/geometry';
import { emptyHouse, HouseStore } from './house-store';
import { planBounds } from './geometry';
import { boxSelection, movePlan, regionBetween } from './plan-move';
import { newFurniture } from './edits';

const house = parseHouseFile(sample);
const level = house.levels[0]!.id;
const other = house.levels[1]!.id;
describe('2D marquee', () => {
  it('recognizes a complete plan regardless of drag direction and includes yard objects', () => {
    const { left, top, width, height } = planBounds(house, level, true)!;
    const a: Point2D = [left, top],
      b: Point2D = [left + width, top + height];
    for (const box of [
      regionBetween(a, b),
      regionBetween(b, a),
      regionBetween([b[0], a[1]], [a[0], b[1]]),
    ]) {
      expect(boxSelection(house, level, box)).toBe('house');
    }
    expect(
      boxSelection(house, level, regionBetween([left, top + 0.1], b)),
    ).not.toBe('house');
    expect(
      boxSelection(house, level, regionBetween([left, top + 0.1], b), 0.11),
    ).toBe('house');
    expect(
      boxSelection(emptyHouse(), level, regionBetween(a, b)),
    ).toBeUndefined();
  });
  it('uses the full rotated furniture footprint for a partial marquee', () => {
    const item = {
      ...newFurniture(house, level, 'block', [1, 1]),
      rotationDeg: 90,
      size: [1.6, 0.4, 1] as [number, number, number],
    };
    const withPieces = {
      ...house,
      furniture: [
        item,
        { ...item, id: 'upper', elevation: 1 },
        { ...item, id: 'other', levelId: other },
      ],
    };
    expect(
      boxSelection(withPieces, level, regionBetween([0.7, 0], [1.3, 2])),
    ).toEqual({ kind: 'furniture', id: item.id, others: ['upper'] });
    expect(
      boxSelection(withPieces, level, regionBetween([0.7, 0.5], [1.3, 1.5])),
    ).toBeUndefined();
  });
});

describe('rigid plan moves', () => {
  it('keeps both floors, stair holes, doors, cabinet groups and all room sizes aligned', () => {
    const moved = movePlan(house, level, 'house', [-3.515, 7.02]);
    expect(parseHouseFile(moved)).toEqual(moved);
    expect(moved.openings).toBe(house.openings);
    expect(moved.meta).toBe(house.meta);
    expect(moved.levels).toBe(house.levels);
    moved.walls.forEach((w, i) => {
      expect(wallLength(w)).toBeCloseTo(wallLength(house.walls[i]!), 9);
      expect(w.start[0]).toBeCloseTo(house.walls[i]!.start[0] - 3.515, 9);
    });
    moved.rooms.forEach((r, i) => {
      expect(roomArea(r)).toBeCloseTo(roomArea(house.rooms[i]!), 9);
      expect(r.polygon[0]).toEqual(r.polygon.at(-1));
    });
    moved.stairs.forEach((s, i) =>
      expect(s.position[1]).toBeCloseTo(house.stairs[i]!.position[1] + 7.02, 9),
    );
    moved.furniture.forEach((f, i) => {
      expect(f.position[0]).toBeCloseTo(
        house.furniture[i]!.position[0] - 3.515,
        9,
      );
      expect(f.groupId).toBe(house.furniture[i]!.groupId);
    });
    const returned = movePlan(moved, level, 'house', [3.515, -7.02]);
    expect(returned.walls).toEqual(house.walls);
    expect(returned.rooms).toEqual(house.rooms);
    expect(returned.stairs).toEqual(house.stairs);
    returned.furniture.forEach((item, i) =>
      item.position.forEach((value, k) =>
        expect(value).toBeCloseTo(house.furniture[i]!.position[k]!, 9),
      ),
    );
    expect(house).toEqual(sample);
  });
  it('limits a level move to the displayed elements including stairs arriving from below', () => {
    const moved = movePlan(house, other, 'level', [1, 2]);
    for (const items of ['walls', 'rooms', 'furniture'] as const) {
      moved[items].forEach((item, i) =>
        expect(item === house[items][i]).toBe(item.levelId !== other),
      );
    }
    expect(moved.stairs[0]!.position[1]).toBeCloseTo(
      house.stairs[0]!.position[1] + 2,
    );
    expect(movePlan(house, level, 'house', [0, 0])).toBe(house);
    expect(movePlan(house, 'missing', 'level', [1, 2])).toBe(house);
  });
  it('uses one undo step for the complete move and preserves the redo result', () => {
    const store = new HouseStore();
    store.commit(house);
    const moved = movePlan(store.house, level, 'house', [2.5, -0.01]);
    expect(store.commit(moved)).toBe(true);
    store.undo();
    expect(store.house).toEqual(house);
    store.redo();
    expect(store.house).toEqual(moved);
  });
});
