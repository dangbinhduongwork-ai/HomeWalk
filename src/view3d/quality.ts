export const qualityNames = { high: 'Cao', medium: 'Vừa', low: 'Thấp' };
export type Quality = keyof typeof qualityNames;
export const preference = 'homewalk.graphics.v1';
export const marker = 'homewalk.graphics.starting';
export const lower = (level: Quality): Quality =>
  level === 'high' ? 'medium' : 'low';
export const isQuality = (s: unknown): s is Quality =>
  s === 'low' || s === 'medium' || s === 'high';

export function recommended(coarse: boolean, memory?: number): Quality {
  if (memory && memory <= 4) return 'low';
  return coarse || (memory && memory < 8) ? 'medium' : 'high';
}
function storage(kind: 'localStorage' | 'sessionStorage') {
  try {
    return window[kind];
  } catch {
    return undefined;
  }
}
function read(store: Storage | undefined, key: string) {
  try {
    return store?.getItem(key);
  } catch {
    return undefined;
  }
}
function write(store: Storage | undefined, key: string, value?: string) {
  try {
    if (value) store?.setItem(key, value);
    else store?.removeItem(key);
  } catch {
    /* Private browsing may deny storage. */
  }
}

// Only the tab holding the Web Lock can interpret an unfinished startup in
// localStorage. Concurrent tabs and browsers without locks use a per-tab flag.
export function qualityGuard(
  fallback: Quality,
  settings?: Storage,
  sentinel?: Storage,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let armed = false;
  let lastLowLoss = -Infinity;
  const save = (q: Quality) => write(settings, preference, q);
  const saved = read(settings, preference),
    failed = read(sentinel, marker);
  let quality = isQuality(saved) ? saved : fallback;
  if (isQuality(failed)) {
    quality = lower(failed);
    save(quality);
    write(sentinel, marker);
  }
  function clear() {
    if (armed) write(sentinel, marker);
    armed = false;
    clearTimeout(timer);
    timer = undefined;
  }
  return {
    quality,
    save,
    clear,
    lost(level: Quality, now: number) {
      clear();
      save(lower(level));
      // A driver can immediately lose every new context. At the minimum
      // setting only allow one automatic retry per stability window.
      const retry = level !== 'low' || now - lastLowLoss >= 15000;
      if (level === 'low') lastLowLoss = now;
      return retry;
    },
    start(level: Quality) {
      clear();
      armed = true;
      write(sentinel, marker, level);
    },
    rendered() {
      if (armed && timer === undefined) timer = setTimeout(clear, 15000);
    },
  };
}

export async function graphicsSession() {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const fallback = recommended(
    matchMedia('(pointer: coarse)').matches,
    nav.deviceMemory,
  );
  const prefs = storage('localStorage');
  let release: (() => void) | undefined;
  if (navigator.locks && prefs) {
    await new Promise<void>((ready) => {
      void navigator.locks
        .request(marker, { ifAvailable: true }, (lock) => {
          if (!lock) {
            ready();
            return;
          }
          return new Promise<void>((done) => {
            release = done;
            ready();
          });
        })
        .catch(() => ready());
    });
  }
  const guard = qualityGuard(
    fallback,
    prefs,
    release ? prefs : storage('sessionStorage'),
  );
  const hide = () => {
    guard.clear();
    release?.();
    release = undefined;
  };
  window.addEventListener('pagehide', hide);
  return {
    ...guard,
    dispose() {
      window.removeEventListener('pagehide', hide);
      hide();
    },
  };
}
