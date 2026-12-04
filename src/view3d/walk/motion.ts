import type { Point2D } from '../../schema/house-file';

export const WALK_STEP = 1 / 120;

export function movementVelocity(
  previous: Point2D,
  [right, forward]: Point2D,
  yaw: number,
  running: boolean,
  seconds: number,
): Point2D {
  const strength = Math.hypot(right, forward);
  const speed = (running ? 3.4 : 1.7) / Math.max(1, strength);
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const x = speed * (right * cos - forward * sin) - previous[0];
  const z = speed * (-right * sin - forward * cos) - previous[1];
  const difference = Math.hypot(x, z);
  const limit = (strength ? 10 : 14) * seconds;
  const fraction = difference > limit ? limit / difference : 1;
  return [previous[0] + x * fraction, previous[1] + z * fraction];
}
