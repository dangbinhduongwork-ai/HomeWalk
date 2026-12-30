type MobileOrientation = ScreenOrientation & {
  lock?: (orientation: 'landscape') => Promise<void>;
};

export function mountWalkFullscreen(viewport: HTMLElement, hud: HTMLElement) {
  // Keep the native fullscreen element upright. Its child can rotate even
  // when the device or browser refuses to change the screen orientation.
  const preview = viewport.parentElement!;
  const portrait = window.matchMedia('(orientation: portrait)');
  const orientation: MobileOrientation | undefined = screen.orientation;
  const events = new AbortController();
  const { signal } = events;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'walk-fullscreen';
  button.innerHTML = `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path/></svg><span></span>`;
  const icon = button.querySelector('path')!;
  const label = button.querySelector('span')!;
  hud.querySelector('.walk-perspective')!.append(button);

  let immersive = false;
  let locked = false;
  function render() {
    preview.toggleAttribute('data-immersive', immersive);
    viewport.toggleAttribute('data-turned', immersive && portrait.matches);
    label.textContent = immersive
      ? 'Thoát'
      : portrait.matches
        ? 'Xoay ngang'
        : 'Toàn màn hình';
    button.title = immersive
      ? 'Thoát toàn màn hình'
      : portrait.matches
        ? 'Xoay ngang toàn màn hình'
        : 'Toàn màn hình';
    button.setAttribute('aria-label', button.title);
    icon.setAttribute(
      'd',
      immersive
        ? 'M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5'
        : 'M3 9V4h6m6 0h6v5M3 15v5h6m6 0h6v-5',
    );
  }

  function unlock() {
    if (!locked) return;
    locked = false;
    try {
      orientation?.unlock();
    } catch {
      // The browser may already have released the lock on fullscreen exit.
    }
  }

  function exit() {
    if (!immersive) return;
    immersive = false;
    unlock();
    render();
    if (document.fullscreenElement === preview)
      void document.exitFullscreen().catch(() => {});
  }

  async function enter() {
    immersive = true;
    render();
    if (!preview.requestFullscreen || document.fullscreenElement) return;
    try {
      await preview.requestFullscreen({ navigationUI: 'hide' });
      if (document.fullscreenElement !== preview) return;
      if (!immersive) {
        await document.exitFullscreen();
        return;
      }
      if (orientation?.lock) {
        await orientation.lock('landscape');
        locked = true;
        if (!immersive) unlock();
      }
    } catch {
      // The fixed viewport and portrait rotation work without either API.
    }
  }

  button.addEventListener(
    'click',
    () => {
      if (immersive) exit();
      else void enter();
      viewport.querySelector('canvas')?.focus({ preventScroll: true });
    },
    { signal },
  );
  portrait.addEventListener('change', render, { signal });
  document.addEventListener(
    'fullscreenchange',
    () => {
      if (document.fullscreenElement !== preview) exit();
    },
    { signal },
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !document.fullscreenElement
      )
        exit();
    },
    { signal },
  );
  window.addEventListener('pagehide', exit, { signal });
  render();
  return {
    exit,
    state: () => ({ immersive, locked }),
    restore(state: { immersive: boolean; locked: boolean }) {
      immersive = state.immersive;
      locked = state.locked;
      render();
    },
    dispose(transfer = false) {
      events.abort();
      if (!transfer) exit();
      button.remove();
    },
  };
}
