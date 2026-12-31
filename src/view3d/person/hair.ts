import {
  eye,
  hairEdge,
  hairLength,
  head,
  lidOpening,
  scalp,
  skull,
} from './anatomy';
import {
  blend,
  gradient,
  mix,
  noise,
  rgb,
  smoothstep,
  type Sculpture,
  type Surface,
  type Vec3,
  type Weights,
} from './sculpt';

export const hairColor = rgb(0x1d1613);
const sheen = rgb(0x4a3527);

// A fixed sequence, so the same person appears every time.
export function sequence(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
const unit = (v: Vec3): Vec3 => {
  const length = Math.hypot(...v) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const add = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + b[0] * t,
  a[1] + b[1] * t,
  a[2] + b[2] * t,
];

type Place = (point: Vec3) => Vec3;

// A flat lock of hair that narrows to a point.
function lock(
  out: Sculpture,
  points: Vec3[],
  up: Vec3,
  width: number,
  colors: [Vec3, Vec3],
  weights: Weights,
  place: Place,
) {
  const last = points.length - 1;
  let previous: [number, number] | undefined;
  points.forEach((point, i) => {
    const along = unit(
      add(points[Math.min(last, i + 1)]!, points[Math.max(0, i - 1)]!, -1),
    );
    const across = unit(cross(along, up));
    const normal = unit(cross(across, along));
    const t = i / last;
    const color = blend(...colors, t);
    if (i === last) {
      const tip = out.vertex(place(point), normal, color, weights);
      out.faces.push(previous![0], previous![1], tip);
      return;
    }
    const half = (width / 2) * (1 - 0.55 * t * t);
    // Both edges lean outwards, which rounds off the light across the lock.
    const pair = [-1, 1].map((side) =>
      out.vertex(
        place(add(point, across, side * half)),
        unit(add(normal, across, side * 0.55)),
        color,
        weights,
      ),
    ) as [number, number];
    if (previous)
      out.faces.push(
        previous[0],
        previous[1],
        pair[1],
        previous[0],
        pair[1],
        pair[0],
      );
    previous = pair;
  });
}

// Comb from the crown: forward and to one side on top, down at the back.
function combed([x, y, z]: Vec3): Vec3 {
  const dx = x - 0.014,
    dz = z - 0.062;
  const front = smoothstep(0.03, -0.05, z);
  const top = smoothstep(0.15, 0.2, y);
  return unit([
    mix(dx * 9, -0.55, top * front) + 0.25 * dz * 9,
    mix(-0.9, 0.22 * front - 0.05, top),
    mix(dz * 5 + 0.1, -0.85, Math.max(front * 0.7, top * 0.75)),
  ]);
}

export function growHair(
  out: Sculpture,
  shell: Surface,
  count: number,
  weights: Weights,
  place: Place,
) {
  const random = sequence(7);
  const { points, faces } = shell;
  const at = (i: number) => points.slice(i * 3, i * 3 + 3) as Vec3;
  const areas: number[] = [];
  let total = 0;
  for (let f = 0; f < faces.length; f += 3) {
    const [a, b, c] = [faces[f]!, faces[f + 1]!, faces[f + 2]!].map(at) as [
      Vec3,
      Vec3,
      Vec3,
    ];
    total += Math.hypot(...cross(add(b, a, -1), add(c, a, -1)));
    areas.push(total);
  }
  let face = 0;
  for (let n = 0; n < count; n++) {
    const target = ((n + random()) / count) * total;
    while (areas[face]! < target && face < areas.length - 1) face++;
    let u = random(),
      v = random();
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    const [a, b, c] = [0, 1, 2].map((i) => at(faces[face * 3 + i]!)) as [
      Vec3,
      Vec3,
      Vec3,
    ];
    const root = add(add(a, add(b, a, -1), u), add(c, a, -1), v);
    const edge = hairEdge(...root);
    if (edge < random() * 0.007 - 0.002) continue;
    const length = hairLength(...root);
    const reach =
      mix(0.009, 0.034, length) *
      (0.7 + 0.6 * random()) *
      mix(0.55, 1, smoothstep(0, 0.02, edge));
    const flow = combed(root);
    const swirl = noise(root[0] * 45, root[1] * 45, root[2] * 45) * 0.45;
    const lean: Vec3 = [
      flow[0] + swirl + (random() - 0.5) * 0.5,
      flow[1] + (random() - 0.5) * 0.35,
      flow[2] + swirl * 0.5 + (random() - 0.5) * 0.5,
    ];
    const steps = length > 0.35 ? 4 : 2;
    const rise = mix(0.0026, 0.0145, length) * (0.8 + 0.5 * random());
    const strand: Vec3[] = [add(root, gradient(scalp, ...root), -0.0015)];
    let point = root;
    let up = gradient(skull, ...root);
    for (let i = 1; i <= steps; i++) {
      const slope = lean[0] * up[0] + lean[1] * up[1] + lean[2] * up[2];
      const tangent = unit(add(lean, up, -slope));
      point = add(point, tangent, reach / steps);
      // Follow the head at a height that rises, then settles at the tip.
      const height =
        rise * (0.12 + 0.5 * Math.sin((Math.PI * i) / steps / 1.25));
      const d = scalp(...point);
      up = gradient(skull, ...point);
      point = add(point, up, height - d);
      strand.push(point);
    }
    const tone = random();
    // A slight roll keeps locks visible along the outline of the head.
    const roll = unit(cross(up, unit(lean)));
    up = unit(add(up, roll, (random() - 0.5) * 1.1));
    lock(
      out,
      strand,
      up,
      mix(0.0017, 0.0032, length) *
        (0.7 + 0.6 * random()) *
        Math.sqrt(4200 / count),
      [
        blend(hairColor, sheen, tone * 0.25),
        blend(hairColor, sheen, 0.15 + tone * 0.55),
      ],
      weights,
      place,
    );
  }
}

// Distance from the front of the face, found by bisection.
function faceDepth(x: number, y: number) {
  let front = -0.14,
    back = -0.03;
  for (let i = 0; i < 16; i++) {
    const z = (front + back) / 2;
    if (head(x, y, z) > 0) front = z;
    else back = z;
  }
  return front;
}

export function growBrows(
  out: Sculpture,
  count: number,
  weights: Weights,
  place: Place,
) {
  const random = sequence(21);
  for (const side of [-1, 1]) {
    for (let n = 0; n < count; n++) {
      const t = (n + random()) / count;
      const x = mix(0.0125, 0.0495, t);
      const arch =
        0.1225 +
        0.0062 * Math.sin(Math.PI * Math.min(1, t * 0.86)) -
        0.0012 * t;
      const y = arch + (random() - 0.5) * mix(0.0066, 0.0018, t);
      const reach = mix(0.0062, 0.0075, random());
      const tilt = mix(1.05, -0.32, smoothstep(0, 0.45, t));
      const strand = [0, 0.5, 1].map((s): Vec3 => {
        const px = x + Math.cos(tilt) * reach * s;
        const py = y + Math.sin(tilt) * reach * s * (1 - 0.3 * s);
        return [side * px, py, faceDepth(px, py) - 0.0002 - 0.0009 * s];
      });
      const tone = blend(hairColor, sheen, 0.1 + 0.3 * random());
      lock(out, strand, [0, 0, -1], 0.0009, [tone, tone], weights, place);
    }
    // Lashes follow the edge of the lids and curl away from the eye.
    for (const [upper, amount, length] of [
      [1, Math.round(count * 0.55), 0.0068],
      [-1, Math.round(count * 0.35), 0.0036],
    ] as const) {
      for (let n = 0; n < amount; n++) {
        const t = (n + 0.5) / amount;
        const x = eye.x + mix(-0.0125, 0.014, t);
        let y = eye.y;
        while (lidOpening(x, y) > 0) y += upper * 0.0002;
        const r = eye.radius + 0.0013;
        const dx = x - eye.x,
          dy = y - eye.y;
        const z = eye.z - Math.sqrt(Math.max(0, r * r - dx * dx - dy * dy));
        const fan = (t - 0.42) * 0.9;
        const strand = [0, 0.5, 1].map(
          (s): Vec3 => [
            side * (x + fan * length * s),
            y + upper * length * (0.12 * s + 0.5 * s * s),
            z - length * (0.85 * s - 0.25 * s * s) + 0.0004,
          ],
        );
        lock(
          out,
          strand,
          [0, upper, -0.4],
          0.0007,
          [hairColor, hairColor],
          weights,
          place,
        );
      }
    }
  }
}
