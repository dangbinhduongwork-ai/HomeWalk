import type { Point2D } from '../../schema/house-file';
import type { PlayerAction } from './player';

const actions = new Map<string, PlayerAction | 'view'>([
  ['KeyC', 'crouch'],
  ['KeyZ', 'prone'],
  ['Space', 'jump'],
  ['KeyV', 'view'],
]);

const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const FORWARD = ['KeyW', 'ArrowUp'];
const BACK = ['KeyS', 'ArrowDown'];
const RUN = ['ShiftLeft', 'ShiftRight'];
const movement = new Set([...LEFT, ...RIGHT, ...FORWARD, ...BACK, ...RUN]);

export function bindWalkInput(
  canvas: HTMLCanvasElement,
  joystick: HTMLElement,
  stick: HTMLElement,
  callbacks: {
    look: (dx: number, dy: number) => void;
    wake: () => void;
    stop: () => void;
    toggleBlueprint: () => void;
    action: (action: PlayerAction | 'view') => void;
    zoom: (delta: number) => boolean;
    lockChanged: (mode: 'click' | 'locked' | 'drag') => void;
  },
) {
  const controller = new AbortController();
  const { signal } = controller;
  const keys = new Set<string>();
  let active = false;
  let touchMovement: Point2D = [0, 0];
  let joystickPointer: number | undefined;
  let drag: { id: number; x: number; y: number } | undefined;
  let dragged = false;

  function moveStick(point: Point2D) {
    touchMovement = point;
    stick.style.transform = `translate(${point[0] * 26}px, ${-point[1] * 26}px)`;
    callbacks.wake();
  }

  function clear() {
    keys.clear();
    if (drag && canvas.hasPointerCapture(drag.id))
      canvas.releasePointerCapture(drag.id);
    if (
      joystickPointer !== undefined &&
      joystick.hasPointerCapture(joystickPointer)
    )
      joystick.releasePointerCapture(joystickPointer);
    joystickPointer = undefined;
    drag = undefined;
    moveStick([0, 0]);
    callbacks.stop();
  }

  function locked() {
    return document.pointerLockElement === canvas;
  }

  function lockFailed() {
    if (active) callbacks.lockChanged('drag');
  }

  document.addEventListener(
    'keydown',
    (event) => {
      if (!active || event.ctrlKey || event.metaKey || event.altKey) return;
      if (
        event.code === 'KeyB' &&
        !(
          event.target instanceof HTMLElement &&
          event.target.matches('select, input, textarea, [contenteditable]')
        )
      ) {
        event.preventDefault();
        if (!event.repeat) callbacks.toggleBlueprint();
      }
      if (!locked() && document.activeElement !== canvas) return;
      const action = actions.get(event.code);
      if (action) {
        event.preventDefault();
        if (!event.repeat) callbacks.action(action);
        return;
      }
      if (!movement.has(event.code)) return;
      event.preventDefault();
      keys.add(event.code);
      callbacks.wake();
    },
    { signal },
  );

  document.addEventListener(
    'keyup',
    (event) => {
      if (keys.delete(event.code)) callbacks.wake();
    },
    { signal },
  );
  canvas.addEventListener(
    'wheel',
    (event) => {
      if (!active || event.ctrlKey || event.metaKey) return;
      const scale =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? canvas.clientHeight
            : 1;
      if (callbacks.zoom(event.deltaY * scale)) event.preventDefault();
    },
    { passive: false, signal },
  );
  canvas.addEventListener('blur', clear, { signal });
  window.addEventListener('blur', clear, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) clear();
    },
    { signal },
  );

  document.addEventListener(
    'pointerlockchange',
    () => {
      if (locked() && !active) document.exitPointerLock();
      else if (!locked()) clear();
      callbacks.lockChanged(locked() ? 'locked' : 'click');
    },
    { signal },
  );
  document.addEventListener('pointerlockerror', lockFailed, { signal });
  document.addEventListener(
    'mousemove',
    (event) => {
      if (active && locked()) callbacks.look(event.movementX, event.movementY);
    },
    { signal },
  );

  canvas.addEventListener(
    'click',
    (event) => {
      if (
        !active ||
        locked() ||
        dragged ||
        event.pointerType === 'touch' ||
        event.pointerType === 'pen'
      )
        return;
      if (!canvas.requestPointerLock) {
        lockFailed();
        return;
      }
      try {
        // Older browsers return void and report denial as a document event.
        void canvas.requestPointerLock()?.catch(lockFailed);
      } catch {
        lockFailed();
      }
    },
    { signal },
  );
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (!active || locked() || drag || event.button !== 0) return;
      if (event.pointerType === 'touch')
        joystick.classList.add('walk-joystick-touch');
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      dragged = false;
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (drag?.id !== event.pointerId || locked()) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      dragged ||= dx !== 0 || dy !== 0;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      callbacks.look(dx, dy);
    },
    { signal },
  );
  for (const type of [
    'pointerup',
    'pointercancel',
    'lostpointercapture',
  ] as const) {
    canvas.addEventListener(
      type,
      (event) => {
        if (drag?.id === event.pointerId) drag = undefined;
      },
      { signal },
    );
  }

  function updateJoystick(event: PointerEvent) {
    if (event.pointerId !== joystickPointer) return;
    const bounds = joystick.getBoundingClientRect();
    const x =
      (event.clientX - bounds.left - bounds.width / 2) / (bounds.width * 0.32);
    const y =
      (bounds.top + bounds.height / 2 - event.clientY) / (bounds.height * 0.32);
    const strength = Math.max(1, Math.hypot(x, y));
    moveStick([x / strength, y / strength]);
  }

  joystick.addEventListener(
    'pointerdown',
    (event) => {
      if (!active || joystickPointer !== undefined) return;
      event.preventDefault();
      joystickPointer = event.pointerId;
      joystick.setPointerCapture(event.pointerId);
      updateJoystick(event);
    },
    { signal },
  );
  joystick.addEventListener('pointermove', updateJoystick, { signal });
  for (const type of [
    'pointerup',
    'pointercancel',
    'lostpointercapture',
  ] as const) {
    joystick.addEventListener(
      type,
      (event) => {
        if (joystickPointer !== event.pointerId) return;
        joystickPointer = undefined;
        moveStick([0, 0]);
      },
      { signal },
    );
  }

  const pressed = (codes: string[]) =>
    Number(codes.some((code) => keys.has(code)));
  return {
    direction: (): Point2D => [
      touchMovement[0] + pressed(RIGHT) - pressed(LEFT),
      touchMovement[1] + pressed(FORWARD) - pressed(BACK),
    ],
    running: () => Boolean(pressed(RUN)),
    setActive(enabled: boolean) {
      if (active === enabled) return;
      active = enabled;
      if (active) {
        if (!canvas.requestPointerLock) lockFailed();
        return;
      }
      clear();
      // A click belonging to another tool must not lock the pointer if
      // the tool is cancelled between pointerdown and pointerup.
      dragged = true;
      if (locked()) document.exitPointerLock();
    },
    dispose() {
      if (locked()) document.exitPointerLock();
      controller.abort();
      clear();
    },
  };
}
