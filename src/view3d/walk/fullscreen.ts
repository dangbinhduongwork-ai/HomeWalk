import { mobileLayout } from '../../ui/mobile';

type MobileOrientation = ScreenOrientation & {
  lock?: (orientation: 'landscape') => Promise<void>;
};

const ENTER_ICON = 'M3 9V4h6m6 0h6v5M3 15v5h6m6 0h6v-5';
const EXIT_ICON = 'M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5';

export function mountWalkFullscreen(
  viewport: HTMLElement,
  hud: HTMLElement,
  canToggle: () => boolean = () => true,
  onSwitchMode?: () => void,
  isWalking: () => boolean = () => true,
) {
  // Keep the native fullscreen element upright. Its child can rotate even
  // when the device or browser refuses to change the screen orientation.
  const preview = viewport.parentElement!;
  const portrait = window.matchMedia('(orientation: portrait)');
  const layout = mobileLayout();
  const orientation: MobileOrientation | undefined = screen.orientation;
  const events = new AbortController();
  const { signal } = events;
  const perspective = hud.querySelector('.walk-perspective')!;
  let modeButton: HTMLButtonElement | undefined;
  if (onSwitchMode) {
    modeButton = document.createElement('button');
    modeButton.type = 'button';
    modeButton.className = 'walk-mode-switch';
    modeButton.setAttribute('data-toggle-orbit', '');
    modeButton.title = 'Xem tổng thể 3D';
    modeButton.textContent = 'Tổng thể';
    modeButton.addEventListener(
      'click',
      () => {
        onSwitchMode();
        viewport.querySelector('canvas')?.focus({ preventScroll: true });
      },
      { signal },
    );
    perspective.append(modeButton);
  }
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'walk-fullscreen';
  button.innerHTML = `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path/></svg><span></span><kbd>F</kbd>`;
  const icon = button.querySelector('path')!;
  const label = button.querySelector('span')!;
  perspective.append(button);
  const triggers: Array<{
    button: HTMLButtonElement;
    icon: SVGPathElement | null;
  }> = [];

  let immersive = false;
  let locked = false;
  function render() {
    const turn = immersive && portrait.matches && layout.matches && isWalking();
    const hint = portrait.matches && layout.matches && isWalking();
    preview.toggleAttribute('data-immersive', immersive);
    viewport.toggleAttribute('data-turned', turn);
    label.textContent = immersive
      ? 'Thoát'
      : hint
        ? 'Xoay ngang'
        : 'Toàn màn hình';
    const title = immersive
      ? 'Thoát toàn màn hình (F)'
      : hint
        ? 'Xoay ngang toàn màn hình (F)'
        : 'Toàn màn hình (F)';
    button.title = title;
    button.setAttribute('aria-label', title);
    button.setAttribute('aria-pressed', String(immersive));
    icon.setAttribute('d', immersive ? EXIT_ICON : ENTER_ICON);
    const extraTitle = immersive
      ? 'Thoát toàn màn hình (F)'
      : 'Toàn màn hình (F)';
    for (const trigger of triggers) {
      trigger.button.title = extraTitle;
      trigger.button.setAttribute('aria-label', extraTitle);
      trigger.button.setAttribute('aria-pressed', String(immersive));
      trigger.icon?.setAttribute('d', immersive ? EXIT_ICON : ENTER_ICON);
    }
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
    if (!canToggle()) return;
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

  function toggle() {
    if (immersive) exit();
    else void enter();
  }

  function focusCanvas() {
    viewport.querySelector('canvas')?.focus({ preventScroll: true });
  }

  function bindTrigger(extra: HTMLButtonElement) {
    triggers.push({ button: extra, icon: extra.querySelector('path') });
    extra.addEventListener(
      'click',
      () => {
        toggle();
        focusCanvas();
      },
      { signal },
    );
    render();
  }

  button.addEventListener(
    'click',
    () => {
      toggle();
      focusCanvas();
    },
    { signal },
  );
  portrait.addEventListener('change', render, { signal });
  layout.addEventListener('change', render, { signal });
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
      ) {
        exit();
        return;
      }
      if (
        event.code === 'KeyF' &&
        !event.repeat &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.defaultPrevented &&
        canToggle() &&
        !document.querySelector('dialog[open]')
      ) {
        const target = event.target;
        if (
          target instanceof HTMLElement &&
          (target.isContentEditable ||
            /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName))
        )
          return;
        const live = preview.closest('#editor-live');
        if (
          !immersive &&
          live &&
          !live.contains(document.activeElement) &&
          document.pointerLockElement !== viewport.querySelector('canvas')
        )
          return;
        event.preventDefault();
        toggle();
        focusCanvas();
      }
    },
    { signal },
  );
  window.addEventListener('pagehide', exit, { signal });
  render();
  return {
    enter,
    exit,
    toggle,
    sync: render,
    isImmersive: () => immersive,
    bindTrigger,
    state: () => ({ immersive, locked }),
    restore(state: { immersive: boolean; locked: boolean }) {
      immersive = state.immersive;
      locked = state.locked;
      render();
    },
    dispose(transfer = false) {
      events.abort();
      if (!transfer) exit();
      modeButton?.remove();
      button.remove();
    },
  };
}
