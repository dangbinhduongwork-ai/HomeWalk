import type { Point2D } from '../../schema/house-file';
import { localPointer, walkAxes } from './coordinates';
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
  const pointers = new Map<number, Point2D>();
  let dragged = false;

  function moveStick(point: Point2D) {
    touchMovement = point;
    stick.style.transform = `translate(${point[0] * 26}px, ${-point[1] * 26}px)`;
    callbacks.wake();
  }

  function clear() {
    keys.clear();
    for (const id of pointers.keys())
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    pointers.clear();
    if (
      joystickPointer !== undefined &&
      joystick.hasPointerCapture(joystickPointer)
    )
      joystick.releasePointerCapture(joystickPointer);
    joystickPointer = undefined;
    moveStick([0, 0]);
    callbacks.stop();
  }

  function locked() {
    return document.pointerLockElement === canvas;
  }

  function look(dx: number, dy: number) {
    callbacks.look(...walkAxes(dx, dy, !!canvas.closest('[data-turned]')));
  }

  function lockFailed() {
    if (active) callbacks.lockChanged('drag');
  }

  document.addEventListener(
    'keydown',
    (event) => {
      if (
        !active ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      if (
        canvas.closest('#editor-live') &&
        !locked() &&
        !canvas.parentElement?.contains(document.activeElement)
      )
        return;
      if (
        event.code === 'KeyB' &&
        !document.querySelector('dialog[open]') &&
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
      if (active && locked()) look(event.movementX, event.movementY);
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
      if (!active || locked() || event.button !== 0 || pointers.size >= 2)
        return;
      if (pointers.size && event.pointerType !== 'touch') return;
      if (event.pointerType === 'touch')
        joystick.classList.add('walk-joystick-touch');
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, [event.clientX, event.clientY]);
      dragged = pointers.size > 1;
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (event) => {
      const previous = pointers.get(event.pointerId);
      if (!previous || locked()) return;
      const { clientX: x, clientY: y } = event;
      pointers.set(event.pointerId, [x, y]);
      // Only fingers on the scene take part in a pinch. The stick remains independent.
      if (pointers.size === 2) {
        for (const [id, [otherX, otherY]] of pointers) {
          if (id === event.pointerId) continue;
          const before = Math.hypot(previous[0] - otherX, previous[1] - otherY);
          const after = Math.hypot(x - otherX, y - otherY);
          if (before > 4 && after > 4)
            callbacks.zoom(1000 * Math.log(before / after));
        }
        return;
      }
      const dx = x - previous[0];
      const dy = y - previous[1];
      dragged ||= dx !== 0 || dy !== 0;
      look(dx, dy);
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
        pointers.delete(event.pointerId);
      },
      { signal },
    );
  }

  function updateJoystick(event: PointerEvent) {
    if (event.pointerId !== joystickPointer) return;
    const point = localPointer(joystick, event);
    const x = (point.x / point.width - 0.5) / 0.32;
    const y = (0.5 - point.y / point.height) / 0.32;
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
