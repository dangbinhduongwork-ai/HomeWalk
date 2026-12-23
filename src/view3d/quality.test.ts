import { it, expect, vi } from 'vitest';
import {
  qualityGuard,
  lower,
  preference,
  marker,
  recommended,
} from './quality';
import { frameStats, gardenRoute } from './benchmark';
import { PerspectiveCamera } from 'three';
import { parseHouseFile } from '../schema/house-file';
import sample from '../../public/samples/nha-6x20-loi-vao-tang-2.json';
import { streetEntry } from '../schema/street-entry';
import { lockMouse, MouseLook } from './walk/look';
import { previewPixelRatio } from './view-controls';

function memory(): Storage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
    get length() {
      return values.size;
    },
    key: (i) => [...values.keys()][i] ?? null,
    clear: () => values.clear(),
  };
}
it('chooses conservative defaults and respects a valid saved override', () => {
  expect(recommended(false, 4)).toBe('low');
  expect(recommended(true, 8)).toBe('medium');
  expect(recommended(true)).toBe('medium');
  expect(recommended(false, 8)).toBe('high');
  expect(lower('low')).toBe('low');
  expect(
    previewPixelRatio(1280, 720, 3, true, true) ** 2 * 1280 * 720,
  ).toBeCloseTo(420000);
  const store = memory();
  store.setItem(preference, 'invalid');
  expect(qualityGuard('medium', store, store).quality).toBe('medium');
  qualityGuard('medium', store, store).save('high');
  expect(qualityGuard('low', store, store).quality).toBe('high');
});
it('downgrades a failed startup once and waits 15 seconds after the first rendered frame', () => {
  vi.useFakeTimers();
  try {
    const store = memory();
    qualityGuard('high', store, store).start('high');
    const other = qualityGuard('high', store, memory());
    expect(other.quality).toBe('high');
    other.clear();
    const guard = qualityGuard('high', store, store);
    expect(guard.quality).toBe('medium');
    expect(store.getItem(preference)).toBe('medium');
    guard.start(guard.quality);
    vi.advanceTimersByTime(20000);
    expect(store.getItem(marker)).toBe('medium');
    guard.rendered();
    vi.advanceTimersByTime(14999);
    guard.rendered();
    expect(store.getItem(marker)).toBe('medium');
    vi.advanceTimersByTime(1);
    expect(store.getItem(marker)).toBeNull();
    guard.start('medium');
    guard.clear();
    expect(qualityGuard('high', store, store).quality).toBe('medium');
  } finally {
    vi.useRealTimers();
  }
});
it('saves a lower tier on loss and stops a loop at the minimum setting', () => {
  const store = memory(),
    q = qualityGuard('high', store, store);
  q.start('high');
  expect(q.lost('high', 1000)).toBe(true);
  expect(store.getItem(marker)).toBeNull();
  expect(store.getItem(preference)).toBe('medium');
  expect(q.lost('medium', 2000)).toBe(true);
  expect(store.getItem(preference)).toBe('low');
  expect(q.lost('low', 3000)).toBe(true);
  expect(q.lost('low', 4000)).toBe(false);
  expect(q.lost('low', 20000)).toBe(true);
});
it('keeps graphics usable when storage is blocked', () => {
  const blocked = memory();
  blocked.setItem =
    blocked.removeItem =
    blocked.getItem =
      () => {
        throw new Error('blocked');
      };
  const guard = qualityGuard('low', blocked, blocked);
  guard.start('low');
  guard.save('medium');
  guard.clear();
  expect(guard.quality).toBe('low');
});
it('integrates mouse impulses consistently and drains the remaining motion', () => {
  const turn = (n: number, seconds: number) => {
    const filter = new MouseLook();
    let total = 0;
    filter.add(120, -60);
    for (let i = 0; i < n; i++)
      filter.tick(seconds / n, (dx, dy) => {
        total += dx;
        expect(dx).toBeCloseTo(-2 * dy);
      });
    return total;
  };
  expect(turn(3, 0.1)).toBeCloseTo(turn(14, 0.1), 8);
  expect(turn(6, 0.1)).toBeLessThan(120);
  expect(turn(60, 1)).toBeCloseTo(120, 8);
});
it('only retries standard pointer lock when raw movement is unsupported', async () => {
  const canvas = documentStub();
  const request = vi.spyOn(canvas, 'requestPointerLock');
  request.mockRejectedValueOnce(new DOMException('raw', 'NotSupportedError'));
  await lockMouse(canvas);
  expect(request.mock.calls).toEqual([[{ unadjustedMovement: true }], []]);
  request.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
  await expect(lockMouse(canvas)).rejects.toMatchObject({
    name: 'NotAllowedError',
  });
  expect(request).toHaveBeenCalledTimes(3);
  function documentStub() {
    return { requestPointerLock: async () => {} } as HTMLCanvasElement;
  }
});
it('samples a repeatable path from street to living room and turns back to the garden', () => {
  const house = parseHouseFile(sample);
  const entry = streetEntry(house)!;
  const route = gardenRoute(house)!,
    view = new PerspectiveCamera();
  route(view, 0);
  expect([view.position.x, view.position.z]).toEqual(entry.point);
  const start = view.position.clone(),
    forward = view.rotation.y;
  route(view, 1);
  expect(view.position.y).toBeGreaterThan(start.y);
  expect(view.rotation.y - forward).toBeCloseTo(-Math.PI);
  const inside = house.rooms.find((room) => room.id === 't2-khach')!;
  const xs = inside.polygon.map((p) => p[0]),
    zs = inside.polygon.map((p) => p[1]);
  expect(view.position.x).toBeGreaterThan(Math.min(...xs));
  expect(view.position.x).toBeLessThan(Math.max(...xs));
  expect(view.position.z).toBeGreaterThan(Math.min(...zs));
  expect(view.position.z).toBeLessThan(Math.max(...zs));
  expect(gardenRoute({ ...house, stairs: [] })).toBeUndefined();
  expect(frameStats([10, 10, 40])).toEqual({
    frames: 3,
    fps: 50,
    worst: 40,
    p99: 40,
    late: 1,
  });
});
