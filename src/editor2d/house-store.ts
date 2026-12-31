import type { ImportResult } from './import-worker';
import { upgradeLegacyHouse } from '../schema/house';
import { houseFileSchema, parseHouseFile } from '../schema/house-file';
import type { HouseFile } from '../schema/house-file';

const HISTORY_LIMIT = 100;
const RECOVERY_KEY = 'homewalk.recovery.v1';
const RECOVERY_LIMIT = 10;
export type Recovery = { date: number; json: string };
function readRecovery(raw: string | null): Recovery[] {
  if (!raw) return [];
  const values: unknown = JSON.parse(raw);
  if (!Array.isArray(values)) throw new Error('Invalid recovery data');
  return values.filter(
    (v: unknown): v is Recovery =>
      typeof v === 'object' &&
      v !== null &&
      'date' in v &&
      typeof v.date === 'number' &&
      'json' in v &&
      typeof v.json === 'string',
  );
}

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
  #encoded: string;
  #initialized = false;
  #past: HouseFile[] = [];
  #future: HouseFile[] = [];
  #listeners = new Set<(change: Change) => void>();
  #storage?: Storage;
  #storageBlocked = false;
  #saveStatus: 'idle' | 'saved' | 'failed' | 'conflict' = 'idle';
  #lastRaw: string | null = null;
  #invalidSource = false;
  #lastError = '';
  get lastError() {
    return this.#lastError;
  }
  get recovery() {
    try {
      return readRecovery(this.#storage?.getItem(RECOVERY_KEY) ?? null);
    } catch {
      return [];
    }
  }
  removeRecovery(date: number, json: string): boolean {
    if (!this.#storage || this.#storageBlocked) return false;
    try {
      const next = this.recovery.filter(
        (entry) => !(entry.date === date && entry.json === json),
      );
      this.#storage.setItem(RECOVERY_KEY, JSON.stringify(next));
      return true;
    } catch {
      return false;
    }
  }
  get invalidSource() {
    return this.#invalidSource ? this.#lastRaw : null;
  }

  constructor(storage?: Storage, initialHouse?: HouseFile) {
    this.#storage = storage;
    this.#house = initialHouse ?? emptyHouse();
    this.#initialized = !!initialHouse;
    try {
      const saved = storage?.getItem(AUTOSAVE_KEY);
      if (saved !== null && saved !== undefined) {
        this.#lastRaw = saved;
        this.#house = parseHouseFile(upgradeLegacyHouse(JSON.parse(saved)));
        this.#saveStatus = 'saved';
      }
    } catch {
      if (this.#lastRaw !== null) this.#invalidSource = true;
      else this.#storageBlocked = true;
      this.#saveStatus = 'failed';
    }
    this.#encoded = encodeHouse(this.#house);
    freeze(this.#house);
  }

  // Loading the initial sample is not an edit. A blocked storage read has
  // no raw value, while an invalid saved design must remain recoverable.
  get canLoadSample() {
    return !this.#initialized && this.#lastRaw === null;
  }

  initializeSample(sample: HouseFile, persist = true): void {
    if (!this.canLoadSample) return;
    if (!persist) {
      const next = parseHouseFile(sample);
      this.#initialized = true;
      freeze(next);
      this.#house = next;
      this.#encoded = encodeHouse(next);
      for (const listener of this.#listeners) listener('replace');
      return;
    }
    this.#publish(parseHouseFile(sample), 'replace');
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

  subscribe(listener: (change: Change) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  commit(candidate: unknown, change: 'edit' | 'replace' = 'edit'): boolean {
    const parsed = houseFileSchema.safeParse(
      change === 'replace' ? upgradeLegacyHouse(candidate) : candidate,
    );
    this.#lastError = '';
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      if (issue?.code === 'custom') this.#lastError = issue.message;
      return false;
    }
    return this.#accept(parsed.data, change);
  }

  async importFile(file: File, stillCurrent: () => boolean) {
    const previous = this.house;
    const fresh = () => stillCurrent() && previous === this.house;
    if (file.size < 256 * 1024 || typeof Worker === 'undefined') {
      const raw = await file.text();
      return fresh() && this.commit(JSON.parse(raw), 'replace');
    }
    // Only data validated by the dedicated parser reaches #accept.
    const worker = new Worker(new URL('./import-worker.ts', import.meta.url), {
      type: 'module',
    });
    try {
      const parsed = await new Promise<ImportResult>((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<ImportResult>) =>
          resolve(data);
        worker.onerror = worker.onmessageerror = () =>
          reject(new Error('Không đọc được tệp.'));
        worker.postMessage(file);
      });
      if (!fresh()) return false;
      if ('error' in parsed) {
        this.#lastError = parsed.error;
        return false;
      }
      this.#lastError = '';
      return this.#accept(parsed.house, 'replace');
    } finally {
      worker.terminate();
    }
  }

  #accept(house: HouseFile, change: 'replace' | 'edit') {
    const nextEncoded = encodeHouse(house);
    if (nextEncoded === this.#encoded) {
      if (
        this.#invalidSource ||
        (this.#storage && !this.#storageBlocked && this.#saveStatus !== 'saved')
      ) {
        this.#publish(this.#house, change, this.#encoded);
      }
      return true;
    }

    if (change === 'replace' && !this.#backup()) return false;
    this.#past.push(this.#house);
    if (this.#past.length > HISTORY_LIMIT) this.#past.shift();
    this.#future = [];
    this.#publish(house, change, nextEncoded);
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

  // Another tab saved a newer version. Open it here and keep this tab's
  // version as a recovery copy and as the previous undo step.
  loadSaved(): boolean {
    if (this.#saveStatus !== 'conflict' || !this.#storage) return false;
    this.#lastError = '';
    let raw: string | null;
    let saved: HouseFile;
    try {
      raw = this.#storage.getItem(AUTOSAVE_KEY);
      if (raw === null) throw new Error('missing');
      saved = parseHouseFile(upgradeLegacyHouse(JSON.parse(raw)));
    } catch {
      this.#lastError = 'Không đọc được bản mà tab khác đã lưu.';
      return false;
    }
    if (!this.#keep(JSON.stringify(this.#house))) return false;
    this.#invalidSource = false;
    this.#lastRaw = raw;
    this.#past.push(this.#house);
    if (this.#past.length > HISTORY_LIMIT) this.#past.shift();
    this.#future = [];
    this.#publish(saved, 'replace');
    return true;
  }

  // Save this tab's version instead. The other version stays recoverable.
  overwriteSaved(): boolean {
    if (this.#saveStatus !== 'conflict' || !this.#storage) return false;
    this.#lastError = '';
    try {
      const raw = this.#storage.getItem(AUTOSAVE_KEY);
      if (raw !== null && !this.#keep(raw)) return false;
      this.#lastRaw = raw;
    } catch {
      this.#lastError = 'Trình duyệt không cho phép lưu.';
      return false;
    }
    this.#invalidSource = false;
    this.#publish(this.#house, 'edit', this.#encoded);
    return this.saveStatus === 'saved';
  }

  #backup(): boolean {
    if (
      !this.#storage ||
      this.#storageBlocked ||
      (!this.#invalidSource && this.#encoded === encodeHouse(emptyHouse()))
    )
      return true;
    return this.#keep(this.invalidSource ?? JSON.stringify(this.#house));
  }

  #keep(json: string): boolean {
    if (!this.#storage) return true;
    let previous: Recovery[];
    try {
      previous = readRecovery(this.#storage.getItem(RECOVERY_KEY));
    } catch {
      previous = [];
    }
    const candidates = [
      { date: Date.now(), json },
      ...previous.filter((entry) => entry.json !== json),
    ].slice(0, RECOVERY_LIMIT);
    for (let keep = candidates.length; keep >= 1; keep--) {
      try {
        this.#storage.setItem(
          RECOVERY_KEY,
          JSON.stringify(candidates.slice(0, keep)),
        );
        this.#invalidSource = false;
        return true;
      } catch {
        // Retry by evicting the oldest recovery entries when quota is tight.
      }
    }
    this.#lastError =
      'Không thể sao lưu bản hiện tại. Hãy xuất JSON rồi kiểm tra dung lượng trình duyệt.';
    return false;
  }

  #publish(
    house: HouseFile,
    change: Change,
    encoded: string = encodeHouse(house),
  ): void {
    this.#initialized = true;
    freeze(house);
    this.#house = house;
    this.#encoded = encoded;
    try {
      if (this.#storageBlocked) {
        this.#saveStatus = 'failed';
      } else if (
        this.#storage &&
        this.#storage.getItem(AUTOSAVE_KEY) !== this.#lastRaw
      ) {
        this.#saveStatus = 'conflict';
      } else if (this.#storage && (!this.#invalidSource || this.#backup())) {
        this.#storage.setItem(AUTOSAVE_KEY, encoded);
        this.#lastRaw = encoded;
        this.#saveStatus = 'saved';
      } else this.#saveStatus = 'failed';
    } catch {
      this.#saveStatus = 'failed';
    }
    for (const listener of this.#listeners) listener(change);
  }
}
