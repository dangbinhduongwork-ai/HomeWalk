import type { Point2D } from '../../schema/house-file';
import { BODY_HEIGHT, EYE_HEIGHT } from './collision';
import { movementVelocity, WALK_STEP } from './motion';
import {
  currentRoom,
  isSafePosition,
  movePlayer,
  outdoorFloor,
  type WalkPosition,
  type WalkWorld,
} from './navigation';

export type PlayerAction = 'crouch' | 'prone' | 'jump';
export type Stance = 0 | 1 | 2;
export const stanceNames = ['Đứng', 'Ngồi', 'Nằm'] as const;
export function newPlayer() {
  return {
    stance: 0 as Stance,
    pose: 0,
    lift: 0,
    vertical: 0,
    queuedJump: false,
    velocity: [0, 0] as Point2D,
    stride: 0,
    gait: 0,
    offset: 0,
    proneYaw: 0,
    landing: 0,
  };
}
export type Player = ReturnType<typeof newPlayer>;

export function interpolatePose(
  pose: number,
  standing: number,
  seated: number,
  lying: number,
) {
  return pose < 1
    ? standing + (seated - standing) * pose
    : seated + (lying - seated) * (pose - 1);
}
// The knees fold before the torso lowers. Allow for the extra headroom
// between the three resting heights.
export const bodyHeight = (pose: number) =>
  interpolatePose(pose, BODY_HEIGHT, 1.05, 0.39) +
  (pose < 1 ? 0.15 : 0.33) * Math.abs(Math.sin(Math.PI * pose));
export const eyes = (pose: number) =>
  interpolatePose(pose, EYE_HEIGHT, 0.92, 0.29);
const approach = (a: number, b: number, d: number) =>
  a + Math.min(d, Math.max(-d, b - a));

function fits(world: WalkWorld, pos: WalkPosition, height: number) {
  if (!isSafePosition(world, pos, height)) return false;
  if (pos.stairId || !currentRoom(world, pos)) return true;
  const level = world.levels.get(pos.levelId)!;
  return pos.feet + height <= level.elevation + level.height + 1e-6;
}

// Fit the full body on the floor, including in a corridor or beside a bed.
// A nearby wall can shift the hips without moving the logical player point.
export function proneShift(
  world: WalkWorld,
  pos: WalkPosition,
  yaw: number,
  preferred = 0,
) {
  if (pos.stairId) return;
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  const free = (d: number) => {
    const point: Point2D = [pos.point[0] + sin * d, pos.point[1] + cos * d];
    const sample = outdoorFloor(world, pos.levelId, point);
    return (
      Math.abs(sample.feet - pos.feet) < 0.12 &&
      fits(world, sample, bodyHeight(2))
    );
  };
  // Probe only as far as needed on each side. A blocked end can be
  // compensated by extending the other end, keeping the hips on the floor.
  const half = 0.72;
  function extent(sign: number, distance: number) {
    const steps = Math.ceil(distance / 0.24);
    for (let i = 1; i <= steps; i++) {
      if (!free((sign * distance * i) / steps))
        return (distance * (i - 1)) / steps;
    }
    return distance;
  }
  const front = extent(-1, half - preferred);
  const back = extent(1, 2 * half - front);
  if (front + back >= 2 * half - 1e-6) return half - front;
  if (front < half - preferred) return;
  if (extent(-1, 2 * half - back) + back >= 2 * half - 1e-6) return back - half;
}

// When the camera turns across a narrow hall, keep the body aligned
// with the last valid direction until there is room to turn with it.
export function alignProne(
  player: Player,
  world: WalkWorld,
  pos: WalkPosition,
  yaw: number,
) {
  const shift = proneShift(world, pos, yaw, player.offset);
  if (shift === undefined) return false;
  player.offset = shift;
  player.proneYaw = yaw;
  return true;
}

export function performAction(
  player: Player,
  action: PlayerAction,
  world: WalkWorld,
  pos: WalkPosition,
  yaw: number,
) {
  if (player.lift > 0 || player.vertical !== 0 || player.queuedJump) return;
  const requested = action === 'jump' ? 0 : action === 'crouch' ? 1 : 2;
  const target = requested === player.stance ? 0 : requested;
  const headroom =
    (target === 2 && player.pose < 1.25) || (target === 1 && player.pose > 1.25)
      ? 1.11
      : bodyHeight(target);
  if (!fits(world, pos, headroom + (action === 'jump' ? 0.06 : 0)))
    return 'Không đủ khoảng trống phía trên';
  if (target === 2) {
    const shift = proneShift(world, pos, yaw);
    if (shift === undefined) return 'Cần thêm khoảng sàn trống để nằm';
    player.offset = shift;
    player.proneYaw = yaw;
  }
  player.stance = target;
  player.queuedJump = action === 'jump';
}

export function moving(player: Player) {
  return (
    player.pose !== player.stance ||
    player.gait > 0 ||
    player.lift > 0 ||
    player.vertical !== 0 ||
    player.queuedJump ||
    player.velocity.some(Boolean) ||
    player.landing > 0
  );
}

// Each update runs at the same fixed rate as stair and wall collision.
// Keep ground elevation separate from the ballistic displacement.
export function stepPlayer(
  player: Player,
  world: WalkWorld,
  pos: WalkPosition,
  yaw: number,
  direction: Point2D,
  run: boolean,
): WalkPosition {
  const dt = WALK_STEP;
  player.landing = approach(player.landing, 0, dt * 5);
  player.pose = approach(player.pose, player.stance, dt * 3.6);
  if (player.queuedJump && player.pose === 0) {
    player.queuedJump = false;
    player.vertical = 3.25;
  }
  const jumping = player.lift > 0 || player.vertical !== 0;
  if (jumping) {
    player.vertical -= 9.81 * dt;
    const y = player.lift + player.vertical * dt;
    if (y <= 0) {
      player.vertical = player.lift = 0;
      player.landing = 1;
    } else if (player.vertical > 0 && !fits(world, pos, BODY_HEIGHT + y)) {
      player.vertical = 0;
    } else player.lift = y;
  }
  const speed = interpolatePose(player.pose, 1, 0.51, 0.26);
  player.velocity = movementVelocity(
    player.velocity,
    [direction[0] * speed, direction[1] * speed],
    yaw,
    run && player.pose === 0,
    dt,
  );
  const height = bodyHeight(Math.min(player.stance, player.pose)) + player.lift;
  const [vx, vz] = player.velocity;
  let next = movePlayer(world, pos, [vx * dt, vz * dt], height);
  if (next !== pos && (player.stance === 2 || player.pose > 1)) {
    if (
      !alignProne(player, world, next, yaw) &&
      (yaw === player.proneYaw ||
        !alignProne(player, world, next, player.proneYaw))
    )
      next = pos;
  }
  if (player.lift > 0 && next.feet !== pos.feet) {
    player.lift = Math.max(0, player.lift + pos.feet - next.feet);
    if (!player.lift) player.vertical = 0;
  }
  const distance = Math.hypot(
    next.point[0] - pos.point[0],
    next.point[1] - pos.point[1],
  );
  player.gait = approach(
    player.gait,
    Math.min(1, distance / (dt * speed * 1.35)),
    dt * 9,
  );
  if (!jumping)
    player.stride += distance * interpolatePose(player.pose, 4.9, 7.6, 9.5);
  return next;
}
