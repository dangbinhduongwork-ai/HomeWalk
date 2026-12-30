import type { CameraMode } from './view-controls';

export function createPreviewControls(options: {
  onControl: (mode: CameraMode) => void;
  onZoom: (direction: 'in' | 'out') => void;
  onToggleWalk: () => void;
  onFocusCanvas: () => void;
}) {
  const controls = document.createElement('div');
  controls.className = 'camera-controls';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Điều khiển góc nhìn');
  controls.innerHTML = `<button type="button" data-camera="orbit" title="Kéo chuột trái để xoay quanh tâm">Xoay</button>
    <button type="button" data-camera="pan" title="Kéo chuột trái để dịch khung nhìn">Dịch</button>
    <button type="button" data-camera="fly" title="Bay qua các phòng, kể cả xuyên tường">Bay tự do</button>
    <button type="button" data-zoom="out" aria-label="Thu nhỏ 3D">−</button>
    <button type="button" data-zoom="in" aria-label="Phóng to 3D">+</button>
    <button type="button" data-toggle-walk title="Chuyển sang chế độ đi bộ">Đi bộ</button>
    <button type="button" data-fullscreen aria-pressed="false" aria-label="Toàn màn hình (F)" title="Toàn màn hình (F)"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path/></svg></button>`;

  const cameraHint = document.createElement('p');
  cameraHint.className = 'camera-hint';
  cameraHint.setAttribute('aria-live', 'polite');

  const pad = document.createElement('div');
  pad.className = 'flight-pad';
  pad.setAttribute('role', 'group');
  pad.setAttribute('aria-label', 'Di chuyển khi bay');
  pad.innerHTML = [
    ['KeyQ', 'Hạ xuống', '−'],
    ['KeyW', 'Tiến', '↑'],
    ['KeyE', 'Bay lên', '+'],
    ['KeyA', 'Sang trái', '←'],
    ['KeyS', 'Lùi', '↓'],
    ['KeyD', 'Sang phải', '→'],
  ]
    .map(
      ([code, label, icon]) =>
        `<button type="button" data-direction="${code}" aria-label="${label}">${icon}</button>`,
    )
    .join('');

  controls.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLButtonElement)) return;
    const { camera: mode, zoom } = target.dataset;
    if (mode === 'pan' || mode === 'orbit' || mode === 'fly')
      options.onControl(mode);
    else if (zoom === 'in' || zoom === 'out') options.onZoom(zoom);
    else if (target.hasAttribute('data-toggle-walk')) options.onToggleWalk();
    options.onFocusCanvas();
  });

  return {
    controls,
    cameraHint,
    pad,
    fullscreenButton:
      controls.querySelector<HTMLButtonElement>('[data-fullscreen]')!,
    setPressed(mode: CameraMode) {
      for (const button of controls.querySelectorAll('button[data-camera]')) {
        button.setAttribute(
          'aria-pressed',
          String(button.getAttribute('data-camera') === mode),
        );
      }
    },
    updateHint(mode: CameraMode, mobileOrCoarse: boolean) {
      const flying = mode === 'fly';
      if (mobileOrCoarse) {
        cameraHint.textContent = flying
          ? 'Vuốt để nhìn · Giữ mũi tên để bay · ± lên xuống'
          : (mode === 'pan' ? 'Vuốt để dịch' : 'Vuốt để xoay') +
            ' · Chụm hai ngón để thu phóng';
      } else {
        cameraHint.textContent = flying
          ? 'Kéo để nhìn · WASD di chuyển · E lên / Q xuống · Shift tăng tốc · Esc thoát'
          : (mode === 'pan'
              ? 'Kéo trái để dịch'
              : 'Kéo trái xoay · Kéo phải dịch') +
            ' · Cuộn để thu phóng · Bấm đúp để lấy tâm';
      }
    },
  };
}
