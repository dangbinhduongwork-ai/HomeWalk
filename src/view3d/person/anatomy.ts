import {
  carve,
  ellipsoid,
  join,
  limb,
  mix,
  noise,
  norm,
  smoothstep,
  type Vec3,
} from './sculpt';

// The figure is sculpted in metres around the pelvis. Y is up, it faces -Z
// and its arms are held slightly away from the body so armpits stay open.
// Functions work on x >= 0 where the body is symmetrical.
export const joints = {
  shoulder: [0.176, 0.44, 0.004] as Vec3,
  elbow: 0.283,
  wrist: 0.533,
  hip: [0.088, 0, 0] as Vec3,
  knee: 0.41,
  ankle: 0.815,
  sole: 0.9,
  head: [0, 0.565, -0.012] as Vec3,
};
export const armAngle = 0.62;
const cosArm = Math.cos(armAngle),
  sinArm = Math.sin(armAngle);

// Arm space hangs straight down from the shoulder. +X points away from the
// body, -X is the palm side.
export function toArm(x: number, y: number, z: number): Vec3 {
  const dx = x - joints.shoulder[0],
    dy = y - joints.shoulder[1];
  return [
    dx * cosArm + dy * sinArm,
    -dx * sinArm + dy * cosArm,
    z - joints.shoulder[2],
  ];
}
export function fromArm(x: number, y: number, z: number): Vec3 {
  return [
    joints.shoulder[0] + x * cosArm - y * sinArm,
    joints.shoulder[1] + x * sinArm + y * cosArm,
    z + joints.shoulder[2],
  ];
}
export const armNormal = ([x, y, z]: Vec3): Vec3 => [
  x * cosArm - y * sinArm,
  x * sinArm + y * cosArm,
  z,
];

export function arm(x: number, y: number, z: number) {
  let d = limb(x, y, z, [-0.012, 0, 0, 0.047], [0, -0.27, 0.002, 0.036]);
  d = join(d, ellipsoid(x - 0.003, y + 0.05, z, 0.05, 0.088, 0.054), 0.03);
  // Biceps in front, triceps behind.
  d = join(
    d,
    ellipsoid(x + 0.004, y + 0.165, z + 0.017, 0.035, 0.083, 0.034),
    0.02,
  );
  d = join(
    d,
    ellipsoid(x - 0.004, y + 0.145, z - 0.02, 0.036, 0.09, 0.032),
    0.022,
  );
  // Elbow and the olecranon.
  d = join(d, ellipsoid(x, y + 0.283, z - 0.012, 0.034, 0.036, 0.03), 0.02);
  d = join(
    d,
    limb(x, y, z, [0, -0.283, 0, 0.035], [0, -0.44, -0.002, 0.026]),
    0.02,
  );
  // Forearm extensors and flexors taper towards a flat wrist.
  d = join(
    d,
    ellipsoid(x - 0.01, y + 0.345, z + 0.01, 0.031, 0.085, 0.034),
    0.022,
  );
  d = join(
    d,
    ellipsoid(x + 0.01, y + 0.35, z - 0.008, 0.03, 0.082, 0.032),
    0.022,
  );
  d = join(d, ellipsoid(x, y + 0.47, z, 0.0185, 0.115, 0.0265), 0.022);
  // Ulna head on the little finger side.
  return join(
    d,
    ellipsoid(x - 0.009, y + 0.52, z - 0.017, 0.01, 0.013, 0.01),
    0.012,
  );
}

type Finger = { root: Vec3; lengths: Vec3; radius: number; spread: number };
const fingers: Finger[] = [
  {
    root: [0.001, -0.628, -0.0295],
    lengths: [0.042, 0.025, 0.019],
    radius: 0.0085,
    spread: -0.09,
  },
  {
    root: [0.003, -0.633, -0.0098],
    lengths: [0.046, 0.028, 0.02],
    radius: 0.0088,
    spread: -0.02,
  },
  {
    root: [0.002, -0.63, 0.0098],
    lengths: [0.042, 0.026, 0.019],
    radius: 0.0083,
    spread: 0.045,
  },
  {
    root: [-0.001, -0.621, 0.028],
    lengths: [0.033, 0.02, 0.017],
    radius: 0.0073,
    spread: 0.12,
  },
];
type Segment = [
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
];
export type Nail = { point: Vec3; along: Vec3; out: Vec3; width: number };

// Bend each finger towards the palm (-X). `curl` is the bend per joint.
export function handPose(curl: number, thumbIn = 0) {
  const segments: Segment[] = [];
  const nails: Nail[] = [];
  fingers.forEach(({ root, lengths, radius, spread }, index) => {
    let [x, y, z] = root;
    let bend = curl * (0.55 + index * 0.13);
    let r = radius;
    let along: Vec3 = [0, -1, 0];
    lengths.forEach((length, n) => {
      along = [
        -Math.sin(bend) * Math.cos(spread),
        -Math.cos(bend) * Math.cos(spread),
        Math.sin(spread) * (n ? 0.5 : 1),
      ];
      const next: Vec3 = [
        x + along[0] * length,
        y + along[1] * length,
        z + along[2] * length,
      ];
      const end = r * 0.9;
      segments.push([
        [x, y, z, r],
        [...next, end],
      ]);
      [x, y, z] = next;
      r = end;
      if (n < 2) bend += curl * (n ? 0.75 : 1.15);
    });
    const out: Vec3 = [Math.cos(bend), -Math.sin(bend), 0];
    nails.push({
      point: [x + out[0] * r * 0.72, y + out[1] * r * 0.72, z],
      along,
      out,
      width: r * 0.74,
    });
  });
  const base: Vec3 = [-0.004, -0.556, -0.021];
  const middle: Vec3 = [-0.012 - thumbIn * 0.016, -0.592, -0.046];
  const joint: Vec3 = [
    -0.018 - thumbIn * 0.034,
    -0.62,
    -0.055 + thumbIn * 0.016,
  ];
  const tip: Vec3 = [-0.022 - thumbIn * 0.05, -0.646, -0.057 + thumbIn * 0.03];
  segments.push(
    [
      [...base, 0.0135],
      [...middle, 0.0118],
    ],
    [
      [...middle, 0.0118],
      [...joint, 0.0098],
    ],
    [
      [...joint, 0.0098],
      [...tip, 0.0085],
    ],
  );
  const length = Math.hypot(...tip.map((v, i) => v - joint[i]!));
  const along = tip.map((v, i) => (v - joint[i]!) / length) as Vec3;
  const out: Vec3 = [0.62, 0.0, -0.78];
  nails.push({
    point: tip.map((v, i) => v + out[i]! * 0.0062) as Vec3,
    along,
    out,
    width: 0.0072,
  });
  return { segments, nails };
}

export function hand(segments: readonly Segment[]) {
  return (x: number, y: number, z: number) => {
    let d = ellipsoid(x, y + 0.587, z, 0.0165, 0.06, 0.0405);
    d = join(d, ellipsoid(x, y + 0.612, z, 0.0142, 0.034, 0.0405), 0.014);
    // Thumb and little finger pads.
    d = join(
      d,
      ellipsoid(x + 0.011, y + 0.575, z + 0.021, 0.014, 0.031, 0.016),
      0.012,
    );
    d = join(
      d,
      ellipsoid(x + 0.009, y + 0.58, z - 0.024, 0.0125, 0.034, 0.013),
      0.012,
    );
    d = carve(
      d,
      ellipsoid(x + 0.024, y + 0.6, z - 0.002, 0.011, 0.024, 0.014),
      0.014,
    );
    let digits = Infinity;
    segments.forEach(([a, b]) => {
      const part = limb(x, y, z, a, b);

      digits = Math.min(digits, part);
    });
    d = join(d, digits, 0.0095);
    // Extensor tendons on the back of the hand.
    for (let n = 0; n < 4; n++) {
      const [rx, ry, rz] = fingers[n]!.root;
      d = join(
        d,
        limb(
          x,
          y,
          z,
          [0.0125, -0.556, rz * 0.3, 0.0022],
          [rx + 0.0092, ry, rz, 0.003],
        ),
        0.007,
      );
    }
    return join(d, arm(x, y, z), 0.02);
  };
}

export function neck(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = limb(x, y, z, [0, 0.45, 0.022, 0.056], [0, 0.63, 0.004, 0.0475]);
  // Sternomastoid from behind the ear down to the notch of the collarbones.
  d = join(
    d,
    limb(
      ax,
      y,
      z,
      [0.054, 0.625, 0.008, 0.013],
      [0.013, 0.488, -0.049, 0.0085],
    ),
    0.018,
  );
  d = join(d, ellipsoid(x, y - 0.557, z + 0.054, 0.011, 0.016, 0.01), 0.018);
  // Trapezius, sloping from the skull to the shoulders.
  return join(
    d,
    limb(ax, y, z, [0.018, 0.54, 0.024, 0.034], [0.128, 0.468, 0.014, 0.031]),
    0.04,
  );
}

export function torso(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = ellipsoid(x, y - 0.015, z - 0.004, 0.152, 0.115, 0.1);
  d = join(d, ellipsoid(x, y - 0.15, z - 0.002, 0.126, 0.15, 0.088), 0.06);
  d = join(d, ellipsoid(x, y - 0.33, z - 0.006, 0.146, 0.165, 0.1), 0.06);
  d = join(
    d,
    limb(ax, y, z, [0, 0.425, 0.008, 0.078], [0.12, 0.437, 0.006, 0.056]),
    0.05,
  );
  d = join(
    d,
    ellipsoid(ax - 0.066, y - 0.36, z + 0.062, 0.074, 0.055, 0.04),
    0.03,
  );
  d = join(
    d,
    ellipsoid(ax - 0.106, y - 0.32, z - 0.026, 0.046, 0.115, 0.058),
    0.04,
  );
  d = join(
    d,
    ellipsoid(ax - 0.076, y - 0.385, z - 0.07, 0.056, 0.068, 0.03),
    0.03,
  );
  d = join(
    d,
    ellipsoid(ax - 0.068, y + 0.035, z - 0.058, 0.072, 0.08, 0.062),
    0.03,
  );
  // Collarbones.

  d = join(
    d,
    limb(
      ax,
      y,
      z,
      [0.018, 0.484, -0.056, 0.0075],
      [0.145, 0.487, -0.014, 0.008],
    ),
    0.014,
  );
  // The spine and the hollow above the breastbone.
  d = carve(
    d,
    limb(x, y, z, [0, 0.08, 0.112, 0.012], [0, 0.42, 0.122, 0.012]),
    0.03,
  );
  return carve(
    d,
    ellipsoid(x, y - 0.497, z + 0.07, 0.014, 0.013, 0.013),
    0.016,
  );
}

export function upperBody(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  const body = join(torso(x, y, z), neck(x, y, z), 0.03);
  return join(body, arm(...toArm(ax, y, z)), 0.034);
}

// Leg space has its origin at the hip joint. +X is the outside.
export function leg(x: number, y: number, z: number) {
  let d = limb(
    x,
    y,
    z,
    [0.006, -0.02, 0.004, 0.084],
    [0, -0.37, -0.004, 0.049],
  );
  d = join(
    d,
    ellipsoid(x - 0.012, y + 0.19, z + 0.024, 0.052, 0.15, 0.05),
    0.03,
  );
  d = join(d, ellipsoid(x, y + 0.2, z - 0.026, 0.05, 0.14, 0.045), 0.03);
  d = join(
    d,
    ellipsoid(x + 0.022, y + 0.33, z + 0.024, 0.027, 0.045, 0.026),
    0.02,
  );
  // Kneecap and the tendon below it.
  d = join(d, ellipsoid(x, y + 0.41, z + 0.028, 0.0265, 0.031, 0.022), 0.018);
  d = join(d, ellipsoid(x, y + 0.42, z - 0.004, 0.045, 0.045, 0.043), 0.02);
  d = join(
    d,
    limb(x, y, z, [0, -0.45, -0.026, 0.017], [0.001, -0.485, -0.026, 0.015]),
    0.02,
  );
  d = join(
    d,
    limb(x, y, z, [0, -0.43, 0.002, 0.043], [0, -0.79, 0.012, 0.0285]),
    0.025,
  );
  // Two heads of the calf, the shin bone and the Achilles tendon.
  d = join(
    d,
    ellipsoid(x + 0.016, y + 0.535, z - 0.03, 0.033, 0.088, 0.034),
    0.025,
  );
  d = join(
    d,
    ellipsoid(x - 0.018, y + 0.52, z - 0.028, 0.031, 0.08, 0.032),
    0.025,
  );
  d = join(
    d,
    limb(
      x,
      y,
      z,
      [-0.004, -0.47, -0.03, 0.011],
      [-0.004, -0.76, -0.011, 0.012],
    ),
    0.02,
  );
  d = join(
    d,
    limb(x, y, z, [0, -0.66, 0.032, 0.013], [0, -0.83, 0.034, 0.01]),
    0.018,
  );
  d = join(
    d,
    ellipsoid(x + 0.024, y + 0.795, z - 0.004, 0.0125, 0.017, 0.0145),
    0.012,
  );
  return join(
    d,
    ellipsoid(x - 0.024, y + 0.807, z - 0.01, 0.0125, 0.017, 0.0135),
    0.012,
  );
}

// Head space has its origin at the pivot between skull and neck.
export const eye = { x: 0.0315, y: 0.108, z: -0.0675, radius: 0.0125 };
export const lidOpening = (x: number, y: number) => {
  // Almond shaped, a little higher towards the temple.
  const across = (Math.abs(x) - eye.x) / 0.0152;
  const middle = eye.y - 0.0004 + across * 0.0011;
  const upper =
    0.0044 * Math.sqrt(Math.max(0, 1 - Math.abs(across + 0.08) ** 2.3));
  const lower =
    0.0046 * Math.sqrt(Math.max(0, 1 - Math.abs(across - 0.05) ** 2.2));
  const beyond = 0.015 * Math.max(0, Math.abs(across) - 0.97);
  return (y > middle ? upper - (y - middle) : lower - (middle - y)) - beyond;
};
export const mouthLine = (x: number) =>
  0.0375 + 0.0012 * Math.cos((x / 0.0245) * Math.PI * 1.6) - 0.0004;

export function head(x: number, y: number, z: number) {
  const ax = Math.abs(x);
  let d = ellipsoid(x, y - 0.134, z - 0.012, 0.074, 0.083, 0.093);
  d = join(d, ellipsoid(x, y - 0.143, z + 0.034, 0.061, 0.056, 0.05), 0.03);
  d = join(d, ellipsoid(x, y - 0.078, z + 0.03, 0.057, 0.074, 0.05), 0.03);
  if (z < 0.05) {
    d = join(
      d,
      ellipsoid(ax - 0.044, y - 0.079, z + 0.052, 0.0205, 0.0145, 0.023),
      0.022,
    );
    d = join(
      d,
      ellipsoid(ax - 0.03, y - 0.058, z + 0.063, 0.021, 0.021, 0.019),
      0.022,
    );
    d = join(
      d,
      limb(
        ax,
        y,
        z,
        [0.049, 0.05, 0.004, 0.011],
        [0.0425, 0.031, -0.01, 0.0115],
      ),
      0.022,
    );
    d = join(
      d,
      limb(
        ax,
        y,
        z,
        [0.0425, 0.031, -0.01, 0.0115],
        [0.013, 0.005, -0.067, 0.012],
      ),
      0.022,
    );
    d = join(
      d,
      ellipsoid(x, y - 0.0065, z + 0.0735, 0.0205, 0.0145, 0.0135),
      0.018,
    );
    d = join(
      d,
      ellipsoid(x, y - 0.04, z + 0.0655, 0.0285, 0.024, 0.0205),
      0.02,
    );
    d = join(
      d,
      ellipsoid(ax - 0.034, y - 0.04, z + 0.038, 0.022, 0.03, 0.026),
      0.024,
    );
  }
  if (z < -0.03) {
    d = join(
      d,
      limb(
        ax,
        y,
        z,
        [0.008, 0.1225, -0.0815, 0.0075],
        [0.044, 0.1245, -0.0655, 0.0075],
      ),
      0.016,
    );
    // Eye sockets, then lids that follow the eyeball.
    d = carve(
      d,
      ellipsoid(ax - 0.0305, y - 0.1075, z + 0.0885, 0.0185, 0.0115, 0.0145),
      0.013,
    );
    const ball = norm(ax - eye.x, y - eye.y, z - eye.z);
    d = join(d, ball - eye.radius - 0.0017, 0.0052);
    d = carve(
      d,
      limb(
        ax,
        y,
        z,
        [0.02, 0.1155, -0.0835, 0.0008],
        [0.043, 0.1168, -0.077, 0.0007],
      ),
      0.0024,
    );
    const open = Math.max(-lidOpening(x, y) * 0.8, z + 0.066);
    d = carve(d, open, 0.0016);
    d = join(
      d,
      ellipsoid(ax - 0.0165, y - 0.1065, z + 0.0755, 0.0024, 0.0022, 0.0024),
      0.002,
    );
    // Nose: bridge, tip, wings and nostrils.
    let nose = limb(
      x,
      y,
      z,
      [0, 0.115, -0.0795, 0.0065],
      [0, 0.074, -0.0965, 0.0074],
    );
    nose = join(
      nose,
      ellipsoid(x, y - 0.0675, z + 0.0985, 0.0105, 0.0088, 0.0095),
      0.009,
    );
    nose = join(
      nose,
      ellipsoid(ax - 0.0118, y - 0.0645, z + 0.0885, 0.0074, 0.0072, 0.0098),
      0.0055,
    );
    nose = join(
      nose,
      ellipsoid(x, y - 0.0625, z + 0.0895, 0.0148, 0.0046, 0.0105),
      0.005,
    );
    nose = join(
      nose,
      limb(x, y, z, [0, 0.0615, -0.0965, 0.0034], [0, 0.0555, -0.0875, 0.004]),
      0.006,
    );
    d = join(d, nose, 0.0115);
    d = carve(
      d,
      ellipsoid(ax - 0.0071, y - 0.0585, z + 0.0905, 0.0033, 0.0036, 0.0056),
      0.0022,
    );
    d = carve(
      d,
      limb(
        ax,
        y,
        z,
        [0.0205, 0.063, -0.0885, 0.001],
        [0.0335, 0.043, -0.083, 0.001],
      ),
      0.013,
    );
    // Philtrum, lips and the parting line between them.
    d = carve(
      d,
      limb(x, y, z, [0, 0.0555, -0.0915, 0.0012], [0, 0.0475, -0.0925, 0.0016]),
      0.005,
    );
    const bow = Math.max(0, 1 - (x / 0.0255) ** 2);
    const front = -0.0785 - 0.0075 * bow;
    const upper = ellipsoid(
      ax - 0.0055,
      y - 0.0418,
      z - front + 0.0005,
      0.0185,
      0.0048,
      0.0072,
    );
    const lower = ellipsoid(
      x,
      y - 0.0322,
      z - front - 0.0005,
      0.0185,
      0.0056,
      0.0072,
    );
    d = join(d, upper, 0.0042);
    d = join(d, lower, 0.0046);
    const part =
      norm(
        Math.max(0, ax - 0.0238),
        y - mouthLine(x),
        Math.max(0, z - front - 0.004),
      ) - 0.0004;
    d = carve(d, part, 0.0036);
    d = carve(
      d,
      ellipsoid(x, y - 0.0215, z + 0.0895, 0.0165, 0.0036, 0.006),
      0.009,
    );
  }
  if (ax > 0.05) d = join(d, ear(ax, y, z), 0.0055);
  return d;
}

// A dished ear with a rolled rim, tragus and lobe.
function ear(x: number, y: number, z: number) {
  const tilt = 0.2;
  const dy = y - 0.094,
    dz = z - 0.012;
  const v = dy * Math.cos(tilt) + dz * Math.sin(tilt);
  const w = dz * Math.cos(tilt) - dy * Math.sin(tilt);
  const flare = 0.0735 + 0.3 * (w + 0.012) + 0.06 * v;
  const u = (x - flare) * 0.92;
  const width = v < 0 ? 0.0165 + v * 0.17 : 0.0175;
  const outline = Math.hypot(v / 0.0315, w / width);
  const rim = Math.hypot(u - 0.0012, (outline - 0.87) * 0.0215) - 0.0033;
  let d = Math.max(Math.abs(u + 0.002) - 0.0024, (outline - 0.9) * 0.02);
  d = join(d, rim, 0.0028);
  const inner = Math.hypot((v - 0.002) / 0.019, (w + 0.001) / 0.0098);
  d = join(d, Math.hypot(u - 0.0004, (inner - 0.95) * 0.012) - 0.0023, 0.0035);
  d = carve(
    d,
    ellipsoid(u - 0.002, v + 0.004, w + 0.004, 0.0055, 0.0095, 0.007),
    0.003,
  );
  d = join(
    d,
    ellipsoid(u, v + 0.0265, w + 0.0035, 0.0036, 0.0082, 0.0078),
    0.006,
  );
  return join(
    d,
    ellipsoid(u, v + 0.005, w + 0.0135, 0.0036, 0.0055, 0.0042),
    0.004,
  );
}

// Height of the hairline around the head. The angle runs from the middle of
// the forehead (0) over the temple and the ear to the nape (pi).
const hairline: [number, number][] = [
  [0, 0.171],
  [0.45, 0.173],
  [0.72, 0.166],
  [0.95, 0.143],
  [1.12, 0.128],
  [1.24, 0.088],
  [1.44, 0.084],
  [1.52, 0.116],
  [1.8, 0.128],
  [2.02, 0.112],
  [2.2, 0.066],
  [2.6, 0.032],
  [Math.PI, 0.026],
];
export function hairEdge(x: number, y: number, z: number) {
  const angle = Math.atan2(Math.abs(x), -(z - 0.012));
  let index = 1;
  while (index < hairline.length - 1 && hairline[index]![0] < angle) index++;
  const [a, low] = hairline[index - 1]!,
    [b, high] = hairline[index]!;
  return y - mix(low, high, smoothstep(a, b, angle));
}
// Longer on top, clipped short above the ears and at the nape.
export const hairLength = (x: number, y: number, z: number) =>
  smoothstep(
    0.125,
    0.192,
    y - Math.max(0, z - 0.05) * 0.35 - Math.abs(x) * 0.06,
  );

export function scalp(x: number, y: number, z: number) {
  const thickness = mix(0.0022, 0.0125, hairLength(x, y, z));
  const lumps = 0.0016 * noise(x * 60, y * 60, z * 45) * hairLength(x, y, z);
  return skull(x, y, z) - thickness - lumps;
}
export function skull(x: number, y: number, z: number) {
  let d = ellipsoid(x, y - 0.134, z - 0.012, 0.074, 0.083, 0.093);
  d = join(d, ellipsoid(x, y - 0.143, z + 0.034, 0.061, 0.056, 0.05), 0.03);
  d = join(d, ellipsoid(x, y - 0.078, z + 0.03, 0.057, 0.074, 0.05), 0.03);
  const n = neck(x, y + joints.head[1], z + joints.head[2]);
  return join(d, n, 0.03);
}

export function headAndNeck(x: number, y: number, z: number) {
  const [, up, back] = joints.head;
  return join(head(x, y, z), neck(x, y + up, z + back), 0.026);
}
