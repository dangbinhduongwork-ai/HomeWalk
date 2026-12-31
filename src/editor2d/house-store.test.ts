import { describe, expect, it } from 'vitest';
import legacy from '../../public/samples/house.json';
import { roomArea } from '../schema/geometry';
import { planBounds } from './geometry';
import { houseFileSchema } from '../schema/house-file';
import type { Wall } from '../schema/house-file';
import {
  addLevel,
  addRoomBox,
  applyColorToLevelRooms,
  applyColorToLevelWalls,
  changeWalls,
  duplicateLevel,
  duplicateSelection,
  translateFurniture,
  furnitureSelection,
  pasteFurniture,
  selectedIds,
  moveOpeningOnWall,
  moveWallEndpoint,
  newFurniture,
  newOpening,
  newStair,
  removeLevel,
  removeSelection,
  splitWall,
  updateLevel,
} from './edits';
import { AUTOSAVE_KEY, encodeHouse, HouseStore } from './house-store';

function createStorage(): {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
} {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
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

  it('adds, edits, shifts and removes levels, stairs, and batch level colors', () => {
    const store = new HouseStore();
    const added = addLevel(store.house);
    expect(added.level.elevation).toBe(6.6);
    expect(store.commit(added.house)).toBe(true);
    expect(store.house.levels).toHaveLength(3);

    const stair = newStair(store.house, 'tang-1', [2, 3], {
      color: '#d4a373',
    });
    expect(stair).toMatchObject({
      levelId: 'tang-1',
      toLevelId: 'tang-2',
      position: [2, 3],
      color: '#d4a373',
    });
    if (!stair) return;
    expect(
      store.commit({ ...store.house, stairs: [...store.house.stairs, stair] }),
    ).toBe(true);
    expect(store.house.stairs).toHaveLength(1);

    const wall: Wall = {
      id: 'w1',
      levelId: 'tang-1',
      start: [0, 0],
      end: [4, 0],
      thickness: 0.2,
      material: 'gach',
    };
    const walls4: Wall[] = [
      wall,
      { ...wall, id: 'w2', start: [4, 0], end: [4, 3] },
      { ...wall, id: 'w3', start: [4, 3], end: [0, 3] },
      { ...wall, id: 'w4', start: [0, 3], end: [0, 0] },
    ];
    expect(store.commit(changeWalls(store.house, walls4, 'tang-1'))).toBe(true);
    expect(
      store.commit(applyColorToLevelWalls(store.house, 'tang-1', '#cad2c5')),
    ).toBe(true);
    expect(
      store.commit(applyColorToLevelRooms(store.house, 'tang-1', '#d9cbb8')),
    ).toBe(true);
    expect(store.house.walls.every((w) => w.color === '#cad2c5')).toBe(true);
    expect(store.house.rooms.every((r) => r.floorColor === '#d9cbb8')).toBe(
      true,
    );

    const shifted = updateLevel(
      store.house,
      'tang-1',
      { name: 'Tầng trệt', elevation: 0, height: 3.6, floorThickness: 0.2 },
      true,
    );
    expect(store.commit(shifted)).toBe(true);
    expect(store.house.levels.find((l) => l.id === 'tang-2')?.elevation).toBe(
      3.8,
    );
    expect(
      store.house.levels.find((l) => l.id === added.level.id)?.elevation,
    ).toBe(7);

    const unshifted = updateLevel(
      store.house,
      'tang-1',
      { name: 'Tầng trệt', elevation: 0, height: 3.2, floorThickness: 0.2 },
      false,
    );
    expect(store.commit(unshifted)).toBe(true);
    expect(store.house.levels.find((l) => l.id === 'tang-2')?.elevation).toBe(
      3.8,
    );

    expect(
      store.commit(
        removeSelection(store.house, { kind: 'stairs', id: stair.id }),
      ),
    ).toBe(true);
    expect(store.house.stairs).toHaveLength(0);

    // Put a stair back connected to added.level.id and verify cascading level delete.
    const topStair = newStair(store.house, 'tang-2', [1, 1]);
    expect(topStair?.toLevelId).toBe(added.level.id);
    if (topStair) {
      expect(
        store.commit({
          ...store.house,
          stairs: [topStair],
        }),
      ).toBe(true);
      expect(store.commit(removeLevel(store.house, added.level.id))).toBe(true);
      expect(store.house.levels).toHaveLength(2);
      expect(store.house.stairs).toHaveLength(0);
    }

    const spiral = newStair(store.house, 'tang-1', [3, 4], {
      style: 'spiral',
    });
    expect(spiral?.style).toBe('spiral');
    expect(spiral?.width).toBe(1.8);

    const person = newFurniture(store.house, 'tang-1', 'person', [2, 2]);
    expect(person.kind).toBe('person');
    expect(person.size[2]).toBe(1.65);
    const sofa = newFurniture(store.house, 'tang-1', 'sofa', [1, 1], {
      color: '#52796f',
    });
    expect(
      store.commit({
        ...store.house,
        furniture: [person, sofa],
      }),
    ).toBe(true);
    expect(store.house.furniture).toHaveLength(2);
    expect(
      store.commit(
        removeSelection(store.house, { kind: 'furniture', id: person.id }),
      ),
    ).toBe(true);
    expect(store.house.furniture).toHaveLength(1);
  });

  it('supports room boxes, endpoint dragging, opening sliding, wall splitting, and duplication', () => {
    const store = new HouseStore();
    expect(
      addRoomBox(store.house, 'tang-1', [0, 0], [0, 4], {
        wallThickness: 0.2,
        wallMaterial: 'gach',
      }),
    ).toBeUndefined();

    const boxed = addRoomBox(store.house, 'tang-1', [0, 0], [4, 3], {
      wallThickness: 0.2,
      wallMaterial: 'gach',
      wallColor: '#ece0ce',
      floorMaterial: 'go',
      floorColor: '#9a603a',
    });
    expect(boxed?.roomId).toBeDefined();
    expect(boxed && store.commit(boxed.house)).toBe(true);
    expect(store.house.walls).toHaveLength(4);
    expect(store.house.rooms).toHaveLength(1);

    // Adjacent room box skips shared wall cleanly.
    const adjacent = addRoomBox(store.house, 'tang-1', [4, 0], [7, 3], {
      wallThickness: 0.2,
      wallMaterial: 'gach',
    });
    expect(adjacent && store.commit(adjacent.house)).toBe(true);
    expect(store.house.walls).toHaveLength(7);
    expect(store.house.rooms).toHaveLength(2);

    // Move corner [0, 0] -> [0, -1] stretches both connected walls.
    const stretched = moveWallEndpoint(
      store.house,
      store.house.walls[0]!.id,
      'start',
      [0, -1],
    );
    expect(store.commit(stretched)).toBe(true);
    expect(
      store.house.walls.filter(
        (w) =>
          (w.start[0] === 0 && w.start[1] === -1) ||
          (w.end[0] === 0 && w.end[1] === -1),
      ),
    ).toHaveLength(2);

    // Add an opening, slide it along the wall, and duplicate it.
    const host = store.house.walls[0]!;
    const door = newOpening(store.house, host, 'door', 1);
    expect(door).toBeDefined();
    if (door) {
      expect(store.commit({ ...store.house, openings: [door] })).toBe(true);
      const slid = moveOpeningOnWall(store.house, door.id, 100);
      expect(store.commit(slid)).toBe(true);
      expect(store.house.openings[0]!.offset).toBeGreaterThan(2);

      const dupOpen = duplicateSelection(store.house, {
        kind: 'openings',
        id: door.id,
      });
      expect(dupOpen && store.commit(dupOpen.house)).toBe(true);
      expect(store.house.openings).toHaveLength(2);

      // Split the host wall safely without slicing an opening.
      const split = splitWall(store.house, host.id, 0.5);
      expect(split && store.commit(split.house)).toBe(true);
      expect(store.house.walls).toHaveLength(8);
      expect(store.house.openings).toHaveLength(2);
    }

    // Add furniture, duplicate it, then duplicate the entire level.
    const sofa = newFurniture(store.house, 'tang-1', 'sofa', [2, 2]);
    expect(store.commit({ ...store.house, furniture: [sofa] })).toBe(true);
    const dupFurn = duplicateSelection(store.house, {
      kind: 'furniture',
      id: sofa.id,
    });
    expect(dupFurn && store.commit(dupFurn.house)).toBe(true);
    expect(store.house.furniture).toHaveLength(2);

    const cloned = duplicateLevel(store.house, 'tang-1');
    expect(cloned && store.commit(cloned.house)).toBe(true);
    expect(store.house.levels).toHaveLength(3);
    expect(
      store.house.walls.filter((w) => w.levelId === cloned!.level.id),
    ).toHaveLength(8);
    expect(
      store.house.furniture.filter((f) => f.levelId === cloned!.level.id),
    ).toHaveLength(2);
  });
});

it('restores an independent snapshot after replacing a project and reloading', () => {
  const storage = createStorage();
  const first = new HouseStore(storage);
  const a = {
    ...first.house,
    meta: { ...first.house.meta, name: 'Thiết kế A' },
  };
  expect(first.commit(a)).toBe(true);
  const b = { ...a, meta: { ...a.meta, name: 'Phương án B' } };
  expect(first.commit(b, 'replace')).toBe(true);
  const reload = new HouseStore(storage);
  expect(reload.house).toEqual(b);
  expect(reload.commit(JSON.parse(reload.recovery[0]!.json), 'replace')).toBe(
    true,
  );
  expect(new HouseStore(storage).house).toEqual(a);
  expect(JSON.parse(reload.recovery[0]!.json)).toEqual(b);
});
it('does not silently overwrite a newer tab or discard an invalid autosave', () => {
  const storage = createStorage();
  storage.setItem(AUTOSAVE_KEY, 'broken');
  const a = new HouseStore(storage);
  const b = new HouseStore(storage);
  expect(a.invalidSource).toBe('broken');
  expect(a.commit({ ...a.house, meta: { ...a.house.meta, name: 'A' } })).toBe(
    true,
  );
  expect(a.recovery[0]?.json).toBe('broken');
  b.commit({ ...b.house, meta: { ...b.house.meta, name: 'B' } });
  expect(b.saveStatus).toBe('conflict');
  expect(new HouseStore(storage).house.meta.name).toBe('A');
});
it('lets the user pick a version after two tabs saved different designs', () => {
  const rename = (store: HouseStore, name: string) =>
    store.commit({ ...store.house, meta: { ...store.house.meta, name } });
  const conflict = () => {
    const storage = createStorage();
    const a = new HouseStore(storage);
    const b = new HouseStore(storage);
    expect(b.loadSaved()).toBe(false);
    expect(b.overwriteSaved()).toBe(false);
    rename(a, 'A');
    rename(b, 'B');
    expect(b.saveStatus).toBe('conflict');
    return { storage, a, b };
  };

  const theirs = conflict();
  expect(theirs.b.loadSaved()).toBe(true);
  expect(theirs.b.saveStatus).toBe('saved');
  expect(theirs.b.house.meta.name).toBe('A');
  expect(theirs.b.recovery[0]?.json).toContain('"name":"B"');
  expect(theirs.b.undo()).toBe(true);
  expect(theirs.b.house.meta.name).toBe('B');

  const mine = conflict();
  expect(mine.b.overwriteSaved()).toBe(true);
  expect(mine.b.saveStatus).toBe('saved');
  expect(new HouseStore(mine.storage).house.meta.name).toBe('B');
  expect(JSON.parse(mine.b.recovery[0]!.json)).toMatchObject({
    meta: { name: 'A' },
  });
  // The first tab is told in turn instead of silently replacing B.
  rename(mine.a, 'A2');
  expect(mine.a.saveStatus).toBe('conflict');

  const broken = conflict();
  broken.storage.setItem(AUTOSAVE_KEY, 'broken');
  expect(broken.b.loadSaved()).toBe(false);
  expect(broken.b.house.meta.name).toBe('B');
  expect(broken.b.overwriteSaved()).toBe(true);
  expect(broken.b.recovery[0]?.json).toBe('broken');
});
it('keeps the current house if there is no space for a recovery copy', () => {
  const storage = createStorage();
  const a = new HouseStore(storage);
  a.commit({ ...a.house, meta: { ...a.house.meta, name: 'A' } });
  storage.setItem = () => {
    throw new Error('quota');
  };
  expect(
    a.commit({ ...a.house, meta: { ...a.house.meta, name: 'B' } }, 'replace'),
  ).toBe(false);
  expect(a.house.meta.name).toBe('A');
});

it('upgrades only the original one-room file on import and preserves its clear dimensions', () => {
  const storage = createStorage();
  const store = new HouseStore(storage);
  expect(store.commit(legacy)).toBe(false);
  expect(store.commit(legacy, 'replace')).toBe(true);
  const house = store.house;
  expect(house.levels).toHaveLength(1);
  expect(house.walls).toHaveLength(4);
  expect(house.levels[0]?.height).toBe(2.8);
  expect(roomArea(house.rooms[0]!)).toBeCloseTo(24);
  expect(new HouseStore(storage).house).toEqual(house);
  expect(store.commit({ ...legacy, version: 2 }, 'replace')).toBe(false);
  expect(store.commit({ ...legacy, width: 0 }, 'replace')).toBe(false);
  expect(store.house).toBe(house);
  const resized = moveWallEndpoint(
    house,
    house.walls[0]!.id,
    'end',
    [7.1, -0.1],
  );
  expect(resized.rooms[0]?.name).toBe(legacy.name);
  expect(roomArea(resized.rooms[0]!)).toBeGreaterThan(24);
});

it('keeps slab underside heights fixed when changing thickness and respects manual elevations', () => {
  const h = addLevel(new HouseStore().house).house;
  const second = h.levels[1]!;
  const patch = {
    name: second.name,
    elevation: second.elevation,
    height: second.height,
    floorThickness: 0.3,
  };
  expect(
    updateLevel(h, second.id, patch, true).levels.map((l) => l.elevation),
  ).toEqual([0, 3.5, 6.7]);
  expect(
    updateLevel(h, second.id, patch, false).levels.map((l) => l.elevation),
  ).toEqual([0, 3.4, 6.6]);
  expect(
    updateLevel(h, second.id, { ...patch, elevation: 4 }, true).levels.map(
      (l) => l.elevation,
    ),
  ).toEqual([0, 4, 7.2]);
});

it('moves a selection together, copies it between levels, and undoes a group removal in one step', () => {
  const store = new HouseStore();
  const h = store.house;
  const a = newFurniture(h, 'tang-1', 'sofa', [1, 2]);
  const b = newFurniture({ ...h, furniture: [a] }, 'tang-1', 'desk', [4, 7]);
  const first = { ...h, furniture: [a, b] };
  const selection = furnitureSelection([a.id, b.id])!;
  const moved = translateFurniture(first, selection, [-0.05, 0.01]);
  expect(moved.furniture.map((i) => i.position)).toEqual([
    [0.95, 2.01],
    [3.95, 7.01],
  ]);
  expect(first.furniture[0]!.position).toEqual([1, 2]);
  const copy = pasteFurniture(moved, 'tang-2', moved.furniture, 0)!;
  expect(selectedIds(copy.selection)).toHaveLength(2);
  expect(store.commit(copy.house)).toBe(true);
  expect(store.house.furniture.slice(2).map((i) => i.position)).toEqual(
    moved.furniture.map((i) => i.position),
  );
  expect(planBounds(store.house, 'tang-2')).toBeUndefined();
  expect(planBounds(store.house, 'tang-2', true)).toBeDefined();
  expect(
    duplicateSelection(copy.house, copy.selection)?.house.furniture,
  ).toHaveLength(6);
  expect(store.commit(removeSelection(store.house, copy.selection))).toBe(true);
  expect(store.house).toEqual(moved);
  expect(store.undo()).toBe(true);
  expect(store.house).toEqual(copy.house);
  expect(pasteFurniture(moved, 'unknown', moved.furniture, 0)).toBeUndefined();
});

it('keeps the ten newest distinct automatic backups after reloading', () => {
  const storage = createStorage();
  const store = new HouseStore(storage);
  for (let i = 0; i < 13; i++) {
    expect(
      store.commit(
        { ...store.house, meta: { ...store.house.meta, name: 'A' + i } },
        'replace',
      ),
    ).toBe(true);
  }
  const saved = new HouseStore(storage).recovery;
  expect(saved).toHaveLength(10);
  expect(JSON.parse(saved[0]!.json).meta.name).toBe('A11');
  expect(JSON.parse(saved[9]!.json).meta.name).toBe('A2');
});

it('recovers from corrupted recovery storage and evicts old backups under quota pressure', () => {
  const storage = createStorage();
  storage.setItem('homewalk.recovery.v1', '{not-json');
  const store = new HouseStore(storage);
  const first = { ...store.house, meta: { ...store.house.meta, name: 'A' } };
  expect(store.commit(first)).toBe(true);
  const second = { ...first, meta: { ...first.meta, name: 'B' } };
  expect(store.commit(second, 'replace')).toBe(true);
  expect(store.recovery).toHaveLength(1);
  expect(JSON.parse(store.recovery[0]!.json).meta.name).toBe('A');

  // Seed more backups, then impose a tight quota that fits fewer entries.
  const third = { ...second, meta: { ...second.meta, name: 'C' } };
  expect(store.commit(third, 'replace')).toBe(true);
  expect(store.recovery).toHaveLength(2);
  const originalSet = storage.setItem;
  let quotaBytes = 0;
  storage.setItem = (key: string, value: string) => {
    if (key === 'homewalk.recovery.v1' && value.length > quotaBytes) {
      throw new Error('QuotaExceededError');
    }
    originalSet(key, value);
  };
  const singleEntrySize = JSON.stringify([store.recovery[0]]).length + 60;
  quotaBytes = singleEntrySize;
  const fourth = { ...third, meta: { ...third.meta, name: 'D' } };
  expect(store.commit(fourth, 'replace')).toBe(true);
  expect(store.house.meta.name).toBe('D');
  expect(store.recovery).toHaveLength(1);
  expect(JSON.parse(store.recovery[0]!.json).meta.name).toBe('C');
  const entry = store.recovery[0]!;
  expect(store.removeRecovery(entry.date, entry.json)).toBe(true);
  expect(store.recovery).toHaveLength(0);
});

it('allows replacements when storage access is blocked and clears corrupt autosave with an empty house', () => {
  const blocked = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('SecurityError');
    },
  };
  const blockedStore = new HouseStore(blocked);
  expect(blockedStore.saveStatus).toBe('failed');
  expect(
    blockedStore.commit(
      {
        ...blockedStore.house,
        meta: { ...blockedStore.house.meta, name: 'X' },
      },
      'replace',
    ),
  ).toBe(true);
  expect(blockedStore.house.meta.name).toBe('X');

  const storage = createStorage();
  storage.setItem(AUTOSAVE_KEY, '{broken');
  const store = new HouseStore(storage);
  expect(store.invalidSource).toBe('{broken');
  expect(store.saveStatus).toBe('failed');
  expect(store.commit(store.house, 'replace')).toBe(true);
  expect(store.invalidSource).toBeNull();
  expect(store.saveStatus).toBe('saved');
  expect(store.recovery[0]?.json).toBe('{broken');
});

it('keeps angled-wall opening moves and duplicates inside fractional-mm bounds and supports stacked openings', () => {
  const base = new HouseStore().house;
  const wall: Wall = {
    id: 'w-angle',
    levelId: 'tang-1',
    start: [0, 0],
    end: [2, 3],
    thickness: 0.2,
    material: 'gach',
  };
  const door = {
    id: 'd1',
    wallId: wall.id,
    type: 'door' as const,
    offset: 1.5,
    width: 0.9,
    height: 2.0,
    sillHeight: 0,
    doorSwing: 'inward' as const,
    doorStyle: 'solid' as const,
  };
  const transom = {
    id: 'w1',
    wallId: wall.id,
    type: 'window' as const,
    offset: 1.5,
    width: 0.9,
    height: 0.6,
    sillHeight: 2.2,
  };
  const h = { ...base, walls: [wall], openings: [door, transom] };
  const movedDoor = moveOpeningOnWall(h, door.id, 100);
  expect(houseFileSchema.safeParse(movedDoor).success).toBe(true);
  const dup = duplicateSelection(movedDoor, { kind: 'openings', id: door.id });
  expect(dup && houseFileSchema.safeParse(dup.house).success).toBe(true);
  // Moving the stacked transom horizontally over the door succeeds because heights do not overlap.
  const slidTransom = moveOpeningOnWall(h, transom.id, 1.8);
  expect(slidTransom.openings.find((o) => o.id === transom.id)?.offset).toBe(
    1.8,
  );
  expect(houseFileSchema.safeParse(slidTransom).success).toBe(true);
});

it('unsubscribes cleanly and does not pollute undo/redo on no-op commits', () => {
  const store = new HouseStore(undefined);
  let calls = 0;
  const unsub = store.subscribe(() => {
    calls++;
  });
  const updated = {
    ...store.house,
    meta: { ...store.house.meta, name: 'Nhà thử' },
  };
  expect(store.commit(updated)).toBe(true);
  expect(calls).toBe(1);
  // No-op commit while storage is idle/failed must not push duplicate undo entries or clear redo.
  expect(store.commit(store.house)).toBe(true);
  expect(store.undo()).toBe(true);
  expect(store.canUndo).toBe(false);
  expect(store.canRedo).toBe(true);
  expect(store.commit(store.house)).toBe(true);
  expect(store.canRedo).toBe(true);
  const countBeforeUnsub = calls;
  unsub();
  expect(store.redo()).toBe(true);
  expect(calls).toBe(countBeforeUnsub);
});

it('duplicates sliding doors only to offsets that preserve sliding clearance', () => {
  const store = new HouseStore();
  const base = store.house;
  const wall = {
    id: 'w-slide',
    levelId: 'tang-1',
    start: [0, 0] as [number, number],
    end: [4, 0] as [number, number],
    thickness: 0.2,
    material: 'gach',
  };
  const slider = {
    id: 's1',
    wallId: wall.id,
    type: 'door' as const,
    doorStyle: 'sliding' as const,
    offset: 1.5,
    width: 1.0,
    height: 2.1,
    sillHeight: 0,
  };
  const h = { ...base, walls: [wall], openings: [slider] };
  const dup = duplicateSelection(h, { kind: 'openings', id: slider.id });
  expect(dup).toBeDefined();
  expect(dup && houseFileSchema.safeParse(dup.house).success).toBe(true);
});
