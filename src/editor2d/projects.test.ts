import { describe, expect, it, vi } from 'vitest';
import { accessProjectsDb, isDesign, summarizeHouseJson } from './projects';

type MockRequest<T = unknown> = {
  result: T;
  error: DOMException | Error | null;
  onerror: ((ev: Event) => void) | null;
};

type MockOpenRequest = {
  result: MockDb;
  error: DOMException | Error | null;
  onupgradeneeded: ((ev: IDBVersionChangeEvent) => void) | null;
  onsuccess: ((ev: Event) => void) | null;
  onerror: ((ev: Event) => void) | null;
  onblocked: ((ev: Event) => void) | null;
};

type MockTx = {
  error: DOMException | Error | null;
  oncomplete: ((ev: Event) => void) | null;
  onabort: ((ev: Event) => void) | null;
  onerror: ((ev: Event) => void) | null;
  objectStore: (name: string) => IDBObjectStore;
};

type MockDb = {
  objectStoreNames: { contains: (name: string) => boolean };
  createObjectStore: ReturnType<typeof vi.fn>;
  transaction: (name: string, mode: IDBTransactionMode) => MockTx;
  close: ReturnType<typeof vi.fn>;
};

function createHarness(options?: { hasStore?: boolean }) {
  const storeNames = new Set<string>(options?.hasStore ? ['designs'] : []);
  const tx: MockTx = {
    error: null,
    oncomplete: null,
    onabort: null,
    onerror: null,
    objectStore: () => ({}) as IDBObjectStore,
  };
  const db: MockDb = {
    objectStoreNames: {
      contains: (name: string) => storeNames.has(name),
    },
    createObjectStore: vi.fn((name: string) => {
      storeNames.add(name);
      return {} as IDBObjectStore;
    }),
    transaction: () => tx,
    close: vi.fn(),
  };
  const openReq: MockOpenRequest = {
    result: db,
    error: null,
    onupgradeneeded: null,
    onsuccess: null,
    onerror: null,
    onblocked: null,
  };
  const factory = {
    open: vi.fn(() => openReq),
  } as unknown as IDBFactory;
  return { factory, openReq, db, tx, storeNames };
}

function createRequest<T>(result: T): MockRequest<T> {
  return { result, error: null, onerror: null };
}

describe('accessProjectsDb', () => {
  it('rejects cleanly when IndexedDB factory is unavailable', async () => {
    await expect(
      accessProjectsDb('readonly', (s) => s.getAll(), undefined),
    ).rejects.toThrow('IndexedDB is unavailable');
  });

  it('creates designs store only when missing, resolves result, and closes db', async () => {
    const h = createHarness({ hasStore: false });
    const req = createRequest(['a', 'b']);
    const promise = accessProjectsDb(
      'readonly',
      () => req as unknown as IDBRequest<string[]>,
      h.factory,
    );

    h.openReq.onupgradeneeded?.({} as IDBVersionChangeEvent);
    h.openReq.onsuccess?.(new Event('success'));
    await Promise.resolve();
    h.tx.oncomplete?.(new Event('complete'));

    await expect(promise).resolves.toEqual(['a', 'b']);
    expect(h.db.createObjectStore).toHaveBeenCalledTimes(1);
    expect(h.db.createObjectStore).toHaveBeenCalledWith('designs', {
      keyPath: 'id',
    });
    expect(h.db.close).toHaveBeenCalledTimes(1);

    const existing = createHarness({ hasStore: true });
    const req2 = createRequest<string[]>([]);
    const p2 = accessProjectsDb(
      'readonly',
      () => req2 as unknown as IDBRequest<string[]>,
      existing.factory,
    );
    existing.openReq.onupgradeneeded?.({} as IDBVersionChangeEvent);
    existing.openReq.onsuccess?.(new Event('success'));
    await Promise.resolve();
    existing.tx.oncomplete?.(new Event('complete'));

    await expect(p2).resolves.toEqual([]);
    expect(existing.db.createObjectStore).not.toHaveBeenCalled();
    expect(existing.db.close).toHaveBeenCalledTimes(1);
  });

  it('rejects on open error with and without request.error', async () => {
    const withErr = createHarness();
    const p1 = accessProjectsDb(
      'readonly',
      () => createRequest(1) as unknown as IDBRequest<number>,
      withErr.factory,
    );
    withErr.openReq.error = new Error('Quota exceeded');
    withErr.openReq.onerror?.(new Event('error'));
    await expect(p1).rejects.toThrow('Quota exceeded');

    const withoutErr = createHarness();
    const p2 = accessProjectsDb(
      'readonly',
      () => createRequest(1) as unknown as IDBRequest<number>,
      withoutErr.factory,
    );
    withoutErr.openReq.error = null;
    withoutErr.openReq.onerror?.(new Event('error'));
    await expect(p2).rejects.toThrow('Failed to open IndexedDB');
  });

  it('rejects on open onblocked instead of hanging', async () => {
    const h = createHarness();
    const promise = accessProjectsDb(
      'readonly',
      () => createRequest(1) as unknown as IDBRequest<number>,
      h.factory,
    );
    h.openReq.onblocked?.(new Event('blocked'));
    await expect(promise).rejects.toThrow(
      'IndexedDB upgrade blocked by another tab',
    );
  });

  it('rejects on transaction abort even when tx.error is null and closes db', async () => {
    const h = createHarness({ hasStore: true });
    const req = createRequest(1);
    const promise = accessProjectsDb(
      'readwrite',
      () => req as unknown as IDBRequest<number>,
      h.factory,
    );
    h.openReq.onsuccess?.(new Event('success'));
    await Promise.resolve();
    h.tx.error = null;
    h.tx.onabort?.(new Event('abort'));
    await expect(promise).rejects.toThrow('IndexedDB transaction aborted');
    expect(h.db.close).toHaveBeenCalledTimes(1);
  });

  it('rejects on transaction error and closes db', async () => {
    const h = createHarness({ hasStore: true });
    const req = createRequest(1);
    const promise = accessProjectsDb(
      'readwrite',
      () => req as unknown as IDBRequest<number>,
      h.factory,
    );
    h.openReq.onsuccess?.(new Event('success'));
    await Promise.resolve();
    h.tx.error = new Error('ConstraintError');
    h.tx.onerror?.(new Event('error'));
    await expect(promise).rejects.toThrow('ConstraintError');
    expect(h.db.close).toHaveBeenCalledTimes(1);
  });

  it('rejects on request error and closes db', async () => {
    const h = createHarness({ hasStore: true });
    const req = createRequest(1);
    const promise = accessProjectsDb(
      'readwrite',
      () => req as unknown as IDBRequest<number>,
      h.factory,
    );
    h.openReq.onsuccess?.(new Event('success'));
    await Promise.resolve();
    req.error = new Error('Key already exists');
    req.onerror?.(new Event('error'));
    await expect(promise).rejects.toThrow('Key already exists');
    expect(h.db.close).toHaveBeenCalledTimes(1);
  });

  it('rejects when operation throws synchronously and closes db', async () => {
    const h = createHarness({ hasStore: true });
    const promise = accessProjectsDb(
      'readwrite',
      () => {
        throw new Error('Sync failure');
      },
      h.factory,
    );
    h.openReq.onsuccess?.(new Event('success'));
    await expect(promise).rejects.toThrow('Sync failure');
    expect(h.db.close).toHaveBeenCalledTimes(1);
  });
});

describe('isDesign and summarizeHouseJson', () => {
  it('validates design records with optional numeric counts', () => {
    expect(
      isDesign({
        id: '1',
        name: 'Nhà A',
        date: 100,
        json: '{}',
        levels: 2,
        rooms: 5,
      }),
    ).toBe(true);
    expect(
      isDesign({
        id: '1',
        name: 'Nhà A',
        date: 100,
        json: '{}',
      }),
    ).toBe(true);
    expect(
      isDesign({
        id: '1',
        name: 'Nhà A',
        date: 100,
        json: '{}',
        levels: '2',
      }),
    ).toBe(false);
    expect(isDesign(null)).toBe(false);
    expect(isDesign({ id: 1, name: 'x', date: 0, json: '{}' })).toBe(false);
  });

  it('summarizes valid house JSON and rejects malformed payloads', () => {
    expect(
      summarizeHouseJson(
        JSON.stringify({
          meta: { name: 'Mẫu 6x20' },
          levels: [{}, {}],
          rooms: [{}, {}, {}],
        }),
      ),
    ).toEqual({ name: 'Mẫu 6x20', levels: 2, rooms: 3 });

    expect(
      summarizeHouseJson(JSON.stringify({ meta: {}, levels: [], rooms: [] })),
    ).toEqual({ name: undefined, levels: 0, rooms: 0 });

    expect(summarizeHouseJson('not-json')).toBeUndefined();
    expect(summarizeHouseJson('null')).toBeUndefined();
    expect(
      summarizeHouseJson(JSON.stringify({ levels: [], rooms: [] })),
    ).toBeUndefined();
    expect(
      summarizeHouseJson(JSON.stringify({ meta: {}, levels: {}, rooms: [] })),
    ).toBeUndefined();
  });
});
