// Move the existing controls, preserving their listeners and unsaved form values.
export function mobileLayout() {
  return window.matchMedia(
    '(max-width: 56rem), (max-width: 64rem) and (max-height: 32rem), (max-width: 64rem) and (pointer: coarse)',
  );
}

export function moveOnMobile(
  layout: MediaQueryList,
  slot: HTMLElement,
  ...items: HTMLElement[]
) {
  const markers = items.map(() => document.createComment('Desktop position'));
  function sync() {
    items.forEach((item, index) => {
      const marker = markers[index]!;
      if (layout.matches) {
        item.before(marker);
        slot.append(item);
      } else if (marker.parentNode) marker.replaceWith(item);
    });
  }
  sync();
  layout.addEventListener('change', sync);
  return () => layout.removeEventListener('change', sync);
}

export function mobileSheet(
  layout: MediaQueryList,
  host: HTMLElement,
  trigger: HTMLButtonElement,
  title: string,
  items: HTMLElement[],
  dismissOn?: string,
) {
  const dialog = document.createElement('dialog');
  dialog.className = 'mobile-sheet';
  dialog.id = trigger.id + '-sheet';
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `<header><strong></strong>
    <button type="button" aria-label="Đóng" autofocus>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg>
    </button></header><div class="sheet-body"></div>`;
  dialog.querySelector('strong')!.textContent = title;
  host.append(dialog);
  const body = dialog.querySelector<HTMLElement>('.sheet-body')!;
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', dialog.id);
  const close = () => dialog.close();
  function show() {
    if (!layout.matches || dialog.open) return;
    dialog.showModal();
    body.scrollTop = 0;
  }
  trigger.addEventListener('click', show);
  dialog.querySelector('button')!.addEventListener('click', close);
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const { left, top, right, bottom } = dialog.getBoundingClientRect();
    if (
      event.clientY < top ||
      event.clientY > bottom ||
      event.clientX < left ||
      event.clientX > right
    )
      close();
  });
  if (dismissOn) {
    body.addEventListener(
      'click',
      (event) => {
        if (event.target instanceof Element && event.target.closest(dismissOn))
          close();
      },
      true,
    );
  }
  layout.addEventListener('change', close);
  const unbind = moveOnMobile(layout, body, ...items);
  return {
    show,
    close,
    body,
    dispose() {
      layout.removeEventListener('change', close);
      unbind();
      close();
      dialog.remove();
    },
  };
}
