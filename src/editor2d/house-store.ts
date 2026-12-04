import { houseFileSchema, parseHouseFile } from '../schema/house-file';
import type { HouseFile } from '../schema/house-file';

const HISTORY_LIMIT = 100;
export const AUTOSAVE_KEY = 'homewalk.house.v1';

export function emptyHouse(): HouseFile {
  return {
    version: 1,
    meta: { name: 'Nhà mới', northAngleDeg: 90 },
    levels: [
      {
        id: 'tang-1',
        name: 'Tầng 1',
        elevation: 0,
        height: 3.2,
        floorThickness: 0.2,
      },
      {
        id: 'tang-2',
        name: 'Tầng 2',
        elevation: 3.4,
        height: 3,
        floorThickness: 0.2,
      },
    ],
    walls: [],
    openings: [],
    rooms: [],
    stairs: [],
    furniture: [],
  };
}

function freeze(value: unknown): void {
  if (typeof value !== 'object' || value === null) return;
  for (const child of Object.values(value) as unknown[]) freeze(child);
  Object.freeze(value);
}

export function encodeHouse(house: HouseFile): string {
  return JSON.stringify(house, null, 2) + '\n';
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;
type Change = 'edit' | 'replace' | 'history';

export class HouseStore {
  #house: HouseFile;
  #past: HouseFile[] = [];
  #future: HouseFile[] = [];
  #listeners = new Set<(change: Change) => void>();
  #storage?: Storage;
  #saveStatus: 'idle' | 'saved' | 'failed' = 'idle';

  constructor(storage?: Storage) {
    this.#storage = storage;
    this.#house = emptyHouse();
    try {
      const saved = storage?.getItem(AUTOSAVE_KEY);
      if (saved !== null && saved !== undefined) {
        this.#house = parseHouseFile(JSON.parse(saved));
        this.#saveStatus = 'saved';
      }
    } catch {
      this.#saveStatus = 'failed';
    }
    freeze(this.#house);
  }

  get house(): HouseFile {
    return this.#house;
  }

  get saveStatus() {
    return this.#saveStatus;
  }

  get canUndo(): boolean {
    return this.#past.length > 0;
  }

  get canRedo(): boolean {
    return this.#future.length > 0;
  }

  subscribe(listener: (change: Change) => void): void {
    this.#listeners.add(listener);
  }

  commit(candidate: unknown, change: 'edit' | 'replace' = 'edit'): boolean {
    const parsed = houseFileSchema.safeParse(candidate);
    if (!parsed.success) return false;
    if (encodeHouse(parsed.data) === encodeHouse(this.#house)) return true;

    this.#past.push(this.#house);
    if (this.#past.length > HISTORY_LIMIT) this.#past.shift();
    this.#future = [];
    this.#publish(parsed.data, change);
    return true;
  }

  undo(): boolean {
    const previous = this.#past.pop();
    if (!previous) return false;
    this.#future.push(this.#house);
    this.#publish(previous, 'history');
    return true;
  }

  redo(): boolean {
    const next = this.#future.pop();
    if (!next) return false;
    this.#past.push(this.#house);
    this.#publish(next, 'history');
    return true;
  }

  #publish(house: HouseFile, change: Change): void {
    freeze(house);
    this.#house = house;
    try {
      this.#storage?.setItem(AUTOSAVE_KEY, encodeHouse(house));
      this.#saveStatus = this.#storage ? 'saved' : 'failed';
    } catch {
      this.#saveStatus = 'failed';
    }
    for (const listener of this.#listeners) listener(change);
  }
}
