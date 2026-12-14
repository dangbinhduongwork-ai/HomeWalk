import type { Point2D } from '../../schema/house-file';

// Inverse of the clockwise quarter turn used for portrait-only browsers.
export function walkAxes(x: number, y: number, turned: boolean): Point2D {
  return turned ? [y, -x] : [x, y];
}

export function walkPoint(
  bounds: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  event: Pick<PointerEvent, 'clientX' | 'clientY'>,
  turned: boolean,
) {
  const x = event.clientX - bounds.left;
  const y = event.clientY - bounds.top;
  return turned
    ? { x: y, y: bounds.width - x, width: bounds.height, height: bounds.width }
    : { x, y, width: bounds.width, height: bounds.height };
}

export function localPointer(element: HTMLElement, event: PointerEvent) {
  return walkPoint(
    element.getBoundingClientRect(),
    event,
    !!element.closest('[data-turned]'),
  );
}
