import { describe, expect, it } from 'vitest';
import { houseFileSchema } from '../schema/house-file';
import type { Wall } from '../schema/house-file';
import { changeWalls, newOpening, removeSelection } from './edits';
import { AUTOSAVE_KEY, encodeHouse, HouseStore } from './house-store';

function createStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  };
}

describe('HouseStore', () => {
  it('retains at least 50 valid steps, restores autosave, and clears redo after a new edit', () => {
    const storage = createStorage();
    const store = new HouseStore(storage);
    for (let index = 1; index <= 60; index++) {
      expect(
        store.commit({
          ...store.house,
          meta: { ...store.house.meta, name: String(index) },
        }),
      ).toBe(true);
    }
    for (let index = 0; index < 60; index++) expect(store.undo()).toBe(true);
    expect(store.house.meta.name).toBe('Nhà mới');
    for (let index = 0; index < 60; index++) expect(store.redo()).toBe(true);
    expect(store.house.meta.name).toBe('60');
    expect(new HouseStore(storage).house).toEqual(store.house);
    store.undo();
    store.commit({
      ...store.house,
      meta: { ...store.house.meta, name: 'Nhà khác' },
    });
    expect(store.canRedo).toBe(false);
  });

  it('keeps the last good state when an import or autosave is invalid', () => {
    const storage = createStorage();
    storage.setItem(AUTOSAVE_KEY, '{');
    const store = new HouseStore(storage);
    const before = store.house;
    expect(store.commit({ version: 1 }, 'replace')).toBe(false);
    expect(store.house).toBe(before);
    expect(store.canUndo).toBe(false);
    expect(houseFileSchema.safeParse(store.house).success).toBe(true);
  });

  it('records a room and its two openings, round-trips JSON, and undoes a cascading delete', () => {
    const store = new HouseStore();
    const walls: Wall[] = [
      { id: 'a', start: [0, 0], end: [4, 0] },
      { id: 'b', start: [4, 0], end: [4, 3] },
      { id: 'c', start: [4, 3], end: [0, 3] },
      { id: 'd', start: [0, 3], end: [0, 0] },
    ].map<Wall>(({ id, start, end }) => ({
      id,
      start: [start[0] ?? 0, start[1] ?? 0],
      end: [end[0] ?? 0, end[1] ?? 0],
      levelId: 'tang-1',
      thickness: 0.2,
      material: 'gach',
    }));
    for (const wall of walls) {
      expect(
        store.commit(
          changeWalls(store.house, [...store.house.walls, wall], wall.levelId),
        ),
      ).toBe(true);
    }
    expect(store.house.rooms).toHaveLength(1);
    const wall = store.house.walls[0];
    if (!wall) throw new Error('Expected a wall');
    for (const [type, offset] of [
      ['door', 1],
      ['window', 3],
    ] as const) {
      const opening = newOpening(store.house, wall, type, offset);
      if (!opening) throw new Error('Expected an opening');
      expect(
        store.commit({
          ...store.house,
          openings: [...store.house.openings, opening],
        }),
      ).toBe(true);
    }
    const json = encodeHouse(store.house);
    const imported = new HouseStore();
    expect(imported.commit(JSON.parse(json), 'replace')).toBe(true);
    expect(encodeHouse(imported.house)).toBe(json);
    expect(
      store.commit(
        removeSelection(store.house, { kind: 'walls', id: wall.id }),
      ),
    ).toBe(true);
    expect(store.house.openings).toHaveLength(0);
    expect(store.house.rooms).toHaveLength(0);
    expect(store.undo()).toBe(true);
    expect(encodeHouse(store.house)).toBe(json);
  });
});
