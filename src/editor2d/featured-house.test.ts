import { expect, it, vi } from 'vitest';
import { AUTOSAVE_KEY, emptyHouse, HouseStore } from './house-store';
import { featuredHouse, featuredId, loadSample } from './samples';

it('ships a fresh, populated copy of the upstairs-entry house with the app', async () => {
  const house = featuredHouse();
  expect(house.meta.name).toContain('6 × 20 m');
  expect(house.levels).toHaveLength(2);
  expect(house.stairs.some((stair) => stair.id === 'thang-mat-tien')).toBe(
    true,
  );
  expect(house.rooms.length).toBeGreaterThan(0);
  expect(house.furniture.length).toBeGreaterThan(0);
  const copy = await loadSample(featuredId);
  expect(copy).toEqual(house);
  expect(copy.levels).not.toBe(house.levels);
});

it('opens the featured house without adding undo history or writing a draft', () => {
  const storage = { getItem: () => null, setItem: vi.fn() };
  const house = featuredHouse();
  const store = new HouseStore(storage, house);
  expect(store.house).toBe(house);
  expect(store.canUndo).toBe(false);
  expect(store.canLoadSample).toBe(false);
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(store.commit(emptyHouse(), 'replace')).toBe(true);
  expect(storage.setItem).toHaveBeenCalledWith(
    AUTOSAVE_KEY,
    expect.any(String),
  );
  expect(store.undo()).toBe(true);
  expect(store.house).toBe(house);
});

it('retains an intentionally empty or corrupt autosave when resuming the editor', () => {
  const saved = emptyHouse();
  const storage = { getItem: () => JSON.stringify(saved), setItem: vi.fn() };
  expect(new HouseStore(storage, featuredHouse()).house).toEqual(saved);
  storage.getItem = () => '{';
  const broken = new HouseStore(storage, featuredHouse());
  expect(broken.invalidSource).toBe('{');
  expect(storage.setItem).not.toHaveBeenCalled();
});
