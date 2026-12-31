import { arm, joints, leg, neck, toArm, torso } from './anatomy';
import {
  carve,
  clamp,
  ellipsoid,
  join,
  limb,
  mix,
  noise,
  smoothstep,
  type Field,
} from './sculpt';

// Long soft wrinkles. The lines bend with low-frequency noise so they do not
// read as a regular pattern.
function ridges(across: number, along: number, seed: number) {
  const bend = noise(across * 0.55 + seed, along * 0.6, seed) * 1.4;
  const wave = Math.sin(across * 3.1 + bend * 2.2 + seed);
  return wave * (0.55 + 0.45 * noise(across + seed, along * 0.7, 3.1));
}

export function shirt(sleeves: boolean): Field {
  return (x, y, z) => {
    const ax = Math.abs(x);
    let d = torso(x, y, z);
    // Worn over the waistband.
    if (y < 0.26) {
      const t = smoothstep(0.24, 0.0, y);
      const bell =
        Math.hypot(
          x / mix(0.14, 0.177, t),
          (z - 0.004) / mix(0.092, 0.129, t),
        ) - 1;
      d = join(d, bell * 0.1 + 0.04 * smoothstep(0.14, 0.26, y), 0.035);
    }
    // Fabric bridges the hollows of the back and hangs from the chest.
    d = join(d, ellipsoid(x, y - 0.17, z - 0.002, 0.146, 0.26, 0.098), 0.05);
    if (y > 0.36) d = join(d, neck(x, y, z), 0.03);
    if (sleeves) {
      const [u, v, w] = toArm(ax, y, z);
      const sleeve = Math.min(
        arm(u, v, w) - 0.004,
        limb(u, v, w, [0, -0.02, 0, 0.052], [0.002, -0.2, 0, 0.055]),
      );
      d = join(d, sleeve, 0.03);
    }
    const low = smoothstep(0.24, 0.0, y);
    const angle = Math.atan2(x, -z);
    const drape =
      ridges(angle * 2.6 + y * 4, y * 9, 1.7) *
        mix(0.0006, 0.0042, low) *
        (0.5 + 0.5 * Math.abs(Math.sin(angle))) +
      // Horizontal creases where the shirt settles on the hips.
      Math.sin(y * 105 + 2.4 * noise(angle * 1.7, y * 11, 4)) *
        0.0017 *
        smoothstep(0.2, 0.09, y) *
        smoothstep(-0.02, 0.05, y) *
        smoothstep(0.35, 0.9, Math.abs(Math.sin(angle))) +
      // Pulled from the armpits.
      0.0016 *
        Math.sin((y * 0.75 - ax) * 120) *
        smoothstep(0.075, 0.02, Math.hypot(ax - 0.13, y - 0.34));
    return d - mix(0.0055, 0.0145, low) - drape;
  };
}

// Positive where the garment is kept.
export const tankOpening: Field = (x, y, z) => {
  const ax = Math.abs(x);
  const front = z < 0;
  const collar = ellipsoid(x, y - 0.56, 0, 0.083, front ? 0.152 : 0.088, 1);
  const [u, v] = toArm(ax, y, z);
  const armhole = Math.hypot((ax - 0.192) / 0.062, (y - 0.43) / 0.118) - 1;
  const side = Math.max(armhole * 0.075, v < -0.16 || u > 0.09 ? -0.02 : -1);
  return Math.min(collar, side, y + 0.062);
};
export const teeOpening: Field = (x, y, z) => {
  const [u, v] = toArm(Math.abs(x), y, z);
  const collar = ellipsoid(x, y - 0.56, z, 0.072, z < 0 ? 0.074 : 0.046, 0.3);
  const cuff = u > -0.075 && v < -0.05 ? v + 0.195 : 1;
  return Math.min(collar, cuff, y + 0.075);
};

// Open a narrow gap between the legs, up to the crotch.
const separate = (d: number, x: number, y: number) =>
  carve(d, Math.max(Math.abs(x) - 0.0035, y + 0.085), 0.006);

export function shorts(x: number, y: number, z: number) {
  const ax = Math.abs(x) - joints.hip[0];
  let d = ellipsoid(x, y - 0.01, z - 0.006, 0.16, 0.13, 0.112);
  const t = clamp(-y / 0.3);
  const tube =
    (Math.hypot(
      (ax - 0.006 * t) / mix(0.083, 0.089, t),
      (z - 0.002) / mix(0.1, 0.098, t),
    ) -
      1) *
    0.088;
  const cloth = Math.max(tube, y - 0.05, -0.36 - y);
  d = join(d, cloth, 0.045);
  d = join(
    d,
    ellipsoid(Math.abs(x) - 0.068, y + 0.035, z - 0.062, 0.07, 0.085, 0.064),
    0.03,
  );
  const angle = Math.atan2(ax, -z);
  const folds =
    ridges(angle * 2.4 + y * 2.5, y * 6, 5.3) * mix(0.0012, 0.0044, t) +
    // Creases spread from the crotch over the thighs.
    0.0026 *
      Math.sin(
        (y * 1.5 + Math.abs(x)) * 75 + noise(x * 14, y * 14, z * 9) * 1.6,
      ) *
      smoothstep(0.12, 0.03, Math.hypot(Math.abs(x) - 0.045, y + 0.07));
  // Fade out where the angle wraps around at the back.
  const back = smoothstep(0, 0.5, Math.PI - Math.abs(angle));
  return separate(d - 0.0035 - folds * back, x, y);
}
export const shortsHem: Field = (_x, y) => Math.min(y + 0.302, 0.085 - y);

export function trousers(x: number, y: number, z: number) {
  const ax = Math.abs(x) - joints.hip[0];
  let d = ellipsoid(x, y - 0.01, z - 0.006, 0.157, 0.13, 0.11);
  const t = clamp(-y / 0.81);
  const tube = Math.min(
    leg(ax, y, z) - 0.008,
    limb(ax, y, z, [0.002, -0.05, 0.002, 0.088], [0, -0.84, 0.01, 0.062]),
  );
  d = join(d, tube, 0.04);
  d = join(
    d,
    ellipsoid(Math.abs(x) - 0.068, y + 0.035, z - 0.06, 0.07, 0.083, 0.063),
    0.03,
  );
  const angle = Math.atan2(ax, -z);
  const stack =
    smoothstep(-0.64, -0.8, y) +
    0.8 * smoothstep(0.1, 0.02, Math.abs(y + 0.43));
  const folds =
    ridges(angle * 2 + y * 2, y * 5, 2.2) * mix(0.0012, 0.0028, t) +
    Math.sin(y * 118 + angle * 1.1 + 2.2 * noise(angle * 1.4, y * 12, 7)) *
      0.0026 *
      stack;
  // Fade out where the angle wraps around at the back.
  const back = smoothstep(0, 0.5, Math.PI - Math.abs(angle));
  return separate(d - folds * back, x, y);
}
export const trouserHem: Field = (_x, y) => Math.min(y + 0.845, 0.085 - y);

// Foot space has its origin at the ankle joint; the toes point to -Z.
export function shoe(x: number, y: number, z: number) {
  let d = ellipsoid(x, y + 0.036, z - 0.032, 0.0355, 0.05, 0.043);
  d = join(d, ellipsoid(x, y + 0.036, z + 0.03, 0.037, 0.044, 0.07), 0.03);
  d = join(
    d,
    ellipsoid(x - 0.003, y + 0.057, z + 0.12, 0.0455, 0.031, 0.066),
    0.035,
  );
  const collar = Math.max(
    Math.hypot(x / 0.041, (z - 0.012) / 0.052) * 0.045 - 0.045,
    y - 0.03 - z * 0.25,
    -0.07 - y,
  );
  d = join(d, collar, 0.022);
  return Math.max(d, -0.0705 - y);
}
// Distance to the outline of the sole, seen from above.
export const soleOutline = (x: number, z: number) =>
  join(
    limb(x, 0, z, [0, 0, 0.034, 0.041], [0.002, 0, -0.05, 0.039]),
    limb(x, 0, z, [0.003, 0, -0.095, 0.0492], [0.001, 0, -0.144, 0.0465]),
    0.05,
  );
