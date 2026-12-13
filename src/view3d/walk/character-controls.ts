import type { PlayerAction } from './player';

export type WalkAction = PlayerAction | 'view';

const icons = {
  view: '<circle cx="9" cy="6" r="3"/><path d="M3 20v-4a6 6 0 0 1 12 0v4M17 7h5m-2-2 2 2-2 2m2 5h-5m2-2-2 2 2 2"/>',
  crouch:
    '<circle cx="13" cy="4" r="2.3"/><path d="m11 8-5 6 8 1-3 6h5M10 9l4 3 6-1M6 14l-2 5h3"/>',
  prone:
    '<circle cx="19.5" cy="10" r="2.3"/><path d="M2 14h6l3-2h5l-2 4h7M2 18h20"/>',
  jump: '<circle cx="12" cy="4" r="2.2"/><path d="m3 5 6 4h6l6-4m-9 4v5l-6 1 3 5m3-6 5 3 3-3M3 21h2m10 0h6"/>',
};
function button(action: WalkAction, label: string, key: string) {
  return `<button type="button" data-action="${action}" aria-keyshortcuts="${key}" aria-label="${label}" title="${label} (${key})">
    <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8">${icons[action]}</svg>
    <span>${label}</span><kbd>${key}</kbd></button>`;
}
export function mountCharacterControls(
  hud: HTMLElement,
  canvas: HTMLCanvasElement,
  act: (action: WalkAction) => void,
) {
  const controls = document.createElement('div');
  controls.className = 'walk-character';
  controls.innerHTML = `<div class="walk-perspective">${button('view', 'Toàn thân', 'V')}</div>
    <div class="walk-poses" role="group" aria-label="Điều khiển nhân vật">
      ${button('crouch', 'Ngồi', 'C')}${button('prone', 'Nằm', 'Z')}${button('jump', 'Nhảy', 'Space')}
    </div><output class="walk-notice" hidden></output>`;
  hud.append(controls);
  const find = (key: WalkAction) =>
    controls.querySelector<HTMLButtonElement>(`[data-action="${key}"]`)!;
  const view = find('view'),
    crouch = find('crouch'),
    prone = find('prone'),
    jump = find('jump');
  const notice = controls.querySelector('output')!;
  let timer: number | undefined;
  for (const key of ['crouch', 'prone', 'jump', 'view'] as const) {
    find(key).addEventListener('click', () => {
      canvas.focus({ preventScroll: true });
      act(key);
    });
  }
  return {
    view(third: boolean) {
      const label = third ? 'Góc nhìn thứ ba' : 'Góc nhìn thứ nhất';
      view.querySelector('span')!.textContent = third
        ? 'Toàn thân'
        : 'Thứ nhất';
      view.title = third
        ? 'Đổi sang góc nhìn thứ nhất (V)'
        : 'Đổi sang góc nhìn thứ ba (V)';
      view.setAttribute('aria-label', view.title);
      view.setAttribute('aria-pressed', String(third));
      canvas.setAttribute('aria-label', label);
    },
    pose(stance: number, airborne: boolean) {
      crouch.setAttribute('aria-pressed', String(stance === 1));
      prone.setAttribute('aria-pressed', String(stance === 2));
      jump.toggleAttribute('data-airborne', airborne);
    },
    message(reason?: string) {
      window.clearTimeout(timer);
      notice.hidden = !reason;
      if (reason) {
        notice.textContent = reason;
        timer = window.setTimeout(() => (notice.hidden = true), 2100);
      }
    },
    dispose() {
      window.clearTimeout(timer);
      controls.remove();
    },
  };
}
