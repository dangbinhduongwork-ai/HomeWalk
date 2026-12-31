import {
  BufferGeometry,
  Float32BufferAttribute,
  Uint16BufferAttribute,
} from 'three';
import {
  arm,
  armNormal,
  eye,
  fromArm,
  hairEdge,
  hand,
  handPose,
  headAndNeck,
  joints,
  leg,
  lidOpening,
  mouthLine,
  scalp,
  toArm,
  upperBody,
  type Nail,
} from './anatomy';
import {
  shirt,
  shoe,
  shorts,
  shortsHem,
  soleOutline,
  tankOpening,
  teeOpening,
  trouserHem,
  trousers,
} from './clothes';
import { growBrows, growHair, hairColor } from './hair';
import { finishes, type Finish } from './material';
import {
  blend,
  noise,
  polygonize,
  rgb,
  Sculpture,
  smoothstep,
  trim,
  type Bind,
  type Box,
  type Field,
  type Paint,
  type Surface,
  type Vec3,
  type Weights,
} from './sculpt';
import {
  bindHand,
  bindHead,
  bindLower,
  bindUpper,
  boneIndex,
} from './skeleton';

export type Outfit = 'sport' | 'casual';
export type Detail = 'high' | 'low';
export type { Finish, Sculpture };

const tones = {
  skin: rgb(0xc79778),
  flush: rgb(0xb97460),
  deep: rgb(0x9a6a52),
  lips: rgb(0xa3665a),
  mouth: rgb(0x4d211c),
  nail: rgb(0xdcab92),
  shirt: rgb(0xc4182a),
  trim: rgb(0x8f0f1d),
  shorts: rgb(0x17181d),
  trousers: rgb(0x2c3b4d),
  sock: rgb(0xe9e6de),
  shoe: rgb(0x26313b),
  accent: rgb(0xd9d5ca),
  panel: rgb(0x36454f),
  sole: rgb(0xf0ece2),
  tread: rgb(0x3a3d40),
  white: rgb(0xd6cbc1),
  iris: rgb(0x5b3820),
  irisEdge: rgb(0x24140c),
  pupil: rgb(0x050404),
};

const bump = (d: number, radius: number) => smoothstep(radius, 0, d);

function mottled(color: Vec3, x: number, y: number, z: number) {
  const t =
    0.045 * noise(x * 38, y * 38, z * 38) +
    0.03 * noise(x * 120, y * 120, z * 120);
  return color.map((c) => c * (1 + t)) as Vec3;
}

// `x` is always positive: the painter works on the sculpted half.
const paintFace: Paint = (x, y, z) => {
  let color = tones.skin;
  color = blend(
    color,
    tones.flush,
    0.42 * bump(Math.hypot(x - 0.045, y - 0.07, z + 0.068), 0.036),
  );
  color = blend(
    color,
    tones.flush,
    0.45 * bump(Math.hypot(x, y - 0.067, z + 0.106), 0.021),
  );
  color = blend(
    color,
    tones.flush,
    0.45 *
      smoothstep(0.07, 0.085, x) *
      bump(Math.hypot(y - 0.094, z - 0.012), 0.05),
  );
  // Lids and the hollow around the eyes are a little darker.
  color = blend(
    color,
    tones.deep,
    0.4 * bump(Math.hypot((x - 0.031) * 0.8, y - 0.109, z + 0.078), 0.024),
  );
  const beard =
    smoothstep(0.062, 0.035, y - Math.max(0, x - 0.035) * 0.9) *
    smoothstep(-0.045, -0.02, y - 0.02) *
    smoothstep(0.045, 0.0, z) *
    (1 - 0.6 * bump(Math.hypot(x - 0.04, y - 0.05, z + 0.07), 0.018));
  color = blend(color, hairColor, 0.085 * beard);
  if (z < -0.07) {
    const open = lidOpening(x, y);
    color = blend(color, tones.flush, 0.6 * smoothstep(-0.0012, 0.0004, open));
    color = blend(
      color,
      tones.mouth,
      0.92 *
        smoothstep(
          0.0064,
          0.0036,
          Math.hypot(x - 0.0071, y - 0.0585, (z + 0.0905) * 0.65),
        ),
    );
    // The line of the lashes.
    if (y > eye.y)
      color = blend(color, hairColor, 0.7 * smoothstep(-0.0015, -0.0002, open));
    const lip = lipMask(x, y);
    color = blend(color, tones.lips, 0.85 * lip);
    if (z < -0.078)
      color = blend(
        color,
        tones.mouth,
        0.75 *
          bump(Math.abs(y - mouthLine(x)), 0.0016) *
          smoothstep(0.0265, 0.022, x),
      );
  }
  return mottled(color, x, y, z);
};
function lipMask(x: number, y: number) {
  const t = Math.min(1, x / 0.0255);
  const line = mouthLine(x);
  const dip = 0.0014 * bump(x, 0.006);
  const top = line + 0.0082 * (1 - t ** 1.8) - dip,
    bottom = line - 0.0098 * (1 - t ** 2.4);
  return Math.min(
    smoothstep(top + 0.0007, top - 0.0009, y),
    smoothstep(bottom - 0.0007, bottom + 0.0012, y),
    smoothstep(0.0262, 0.0235, x),
  );
}

const paintUpper: Paint = (x, y, z) => {
  const [u, v, w] = toArm(x, y, z);
  let color = tones.skin;
  if (u > -0.06) {
    color = blend(
      color,
      tones.deep,
      0.35 * bump(Math.hypot(u, v + 0.285, w - 0.04), 0.045),
    );
    color = blend(
      color,
      tones.skin.map((c) => c * 1.1) as Vec3,
      0.5 * smoothstep(0, -0.03, u) * smoothstep(-0.48, -0.4, v),
    );
    color = blend(
      color,
      tones.flush,
      0.4 * smoothstep(-0.003, -0.012, u) * smoothstep(-0.38, -0.5, v),
    );
  }
  return mottled(color, x, y, z);
};
const paintHand: Paint = (u, v, w) => {
  let color = blend(
    tones.skin,
    tones.flush,
    0.4 * smoothstep(-0.003, -0.012, u),
  );
  for (const row of [-0.632, -0.677])
    color = blend(
      color,
      tones.deep,
      0.38 * smoothstep(0.003, 0.01, u) * bump(Math.abs(v - row), 0.011),
    );
  color = blend(color, tones.flush, 0.3 * smoothstep(-0.68, -0.72, v));
  return mottled(color, u, v, w);
};
const paintLeg: Paint = (x, y, z) => {
  let color = blend(
    tones.skin,
    tones.deep,
    0.4 * bump(Math.hypot(x, y + 0.415, z + 0.05), 0.05),
  );
  color = blend(
    color,
    tones.deep,
    0.2 * smoothstep(0.01, -0.03, z) * smoothstep(-0.45, -0.6, y),
  );
  return mottled(color, x, y, z);
};
const flat =
  (color: Vec3): Paint =>
  (x, y, z) =>
    color.map((c) => c * (1 + 0.05 * noise(x * 60, y * 60, z * 60))) as Vec3;

function place(
  surface: Surface,
  point: (p: Vec3) => Vec3,
  normal: (n: Vec3) => Vec3 = (n) => n,
): Surface {
  const points: number[] = [],
    normals: number[] = [];
  for (let i = 0; i < surface.points.length; i += 3) {
    points.push(...point(surface.points.slice(i, i + 3) as Vec3));
    normals.push(...normal(surface.normals.slice(i, i + 3) as Vec3));
  }
  return { points, normals, faces: surface.faces };
}
const move =
  (x: number, y: number, z: number) =>
  (p: Vec3): Vec3 => [p[0] + x, p[1] + y, p[2] + z];

const raise = (surface: Surface, by: number): Surface => ({
  ...surface,
  points: surface.points.map((p, i) => p + surface.normals[i]! * by),
});

// Sculpt only one half and close it exactly on the plane of symmetry.
function half(field: Field, box: Box, cell: number) {
  const symmetric: Field = (x, y, z) => field(Math.abs(x), y, z);
  const surface = polygonize(
    symmetric,
    { min: [-cell * 1.5, box.min[1], box.min[2]], max: box.max },
    cell,
  );
  const right = trim(surface, (x) => x);
  for (let i = 0; i < right.points.length; i += 3)
    if (right.points[i]! < 1e-7) right.points[i] = right.normals[i] = 0;
  return right;
}

// A round cord along a path: laces, drawstrings and seams.
function cord(
  out: Sculpture,
  path: Vec3[],
  radius: number,
  color: Vec3,
  bind: Bind,
  sides = 6,
) {
  const first = out.points.length / 3;
  path.forEach((point, i) => {
    const a = path[Math.max(0, i - 1)]!,
      b = path[Math.min(path.length - 1, i + 1)]!;
    const along = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as Vec3;
    const length = Math.hypot(...along) || 1;
    const [tx, ty, tz] = along.map((v) => v / length) as Vec3;
    const flatX = Math.hypot(tz, tx) || 1;
    const px = Math.abs(ty) > 0.98 ? 1 : tz / flatX,
      pz = Math.abs(ty) > 0.98 ? 0 : -tx / flatX;
    const q: Vec3 = [ty * pz, tz * px - tx * pz, -ty * px];
    for (let n = 0; n < sides; n++) {
      const angle = (n / sides) * 2 * Math.PI;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const normal: Vec3 = [px * c + q[0] * s, q[1] * s, pz * c + q[2] * s];
      out.vertex(
        point.map((v, k) => v + normal[k]! * radius) as Vec3,
        normal,
        color,
        bind(...point),
      );
      if (i) {
        const here = first + i * sides + n,
          next = first + i * sides + ((n + 1) % sides);
        out.faces.push(here - sides, here, next);
        out.faces.push(here - sides, next, next - sides);
      }
    }
  });
}

function eyeball(out: Sculpture, weights: Weights, detail: Detail) {
  const segments = detail === 'high' ? 40 : 20;
  // Angles from the centre of the pupil. Doubled rings keep its edges sharp.
  const rings: [number, Vec3][] = [
    [0, tones.pupil],
    [0.17, tones.pupil],
    [0.18, tones.irisEdge],
    [0.24, tones.iris],
    [0.36, blend(tones.iris, tones.irisEdge, 0.15)],
    [0.44, tones.irisEdge],
    [0.475, tones.irisEdge],
    [0.5, tones.white],
    [0.8, tones.white],
    [1.15, blend(tones.white, tones.flush, 0.3)],
    [1.6, blend(tones.white, tones.flush, 0.45)],
  ];
  const [, up, back] = joints.head;
  for (const side of [-1, 1]) {
    const first = out.points.length / 3;
    rings.forEach(([angle, color], i) => {
      for (let n = 0; n < segments; n++) {
        const turn = (n / segments) * 2 * Math.PI;
        const normal: Vec3 = [
          Math.sin(angle) * Math.cos(turn),
          Math.sin(angle) * Math.sin(turn),
          -Math.cos(angle),
        ];
        const streak =
          i > 2 && i < 5 ? 0.75 + 0.75 * Math.abs(noise(n * 1.7, i, 3)) : 1;
        // The cornea stands out slightly in front of the iris.
        const radius = eye.radius + 0.0007 * smoothstep(0.52, 0.2, angle);
        // The upper lid shades the top of the eye.
        const height = normal[1] * radius;
        const shade =
          0.88 *
          (1 - 0.5 * smoothstep(0.001, 0.0055, height)) *
          (1 - 0.3 * smoothstep(0.001, 0.005, -height)) *
          (1 - 0.35 * smoothstep(0.55, 1.05, angle));
        out.vertex(
          [
            side * eye.x + normal[0] * radius,
            eye.y + up + normal[1] * radius,
            eye.z + back + normal[2] * radius,
          ],
          normal,
          color.map((c) => c * streak * shade) as Vec3,
          weights,
        );
        if (i) {
          const here = first + i * segments + n,
            next = first + i * segments + ((n + 1) % segments);
          out.faces.push(here - segments, next, here);
          out.faces.push(here - segments, next - segments, next);
        }
      }
    });
  }
}

function addNails(
  out: Sculpture,
  nails: Nail[],
  side: number,
  map: (p: Vec3) => Vec3,
  turn: (n: Vec3) => Vec3,
) {
  for (const { point, along, out: up, width } of nails) {
    const across: Vec3 = [
      along[1] * up[2] - along[2] * up[1],
      along[2] * up[0] - along[0] * up[2],
      along[0] * up[1] - along[1] * up[0],
    ];
    const first = out.points.length / 3;
    const columns = 6,
      rows = 4;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= columns; i++) {
        const a = (i / columns) * 2 - 1,
          b = (j / rows) * 2 - 1;
        // Rounded corners at both ends of the plate.
        const s = a * width * Math.sqrt(1 - 0.35 * b ** 4),
          t = b * width * 1.25 * Math.sqrt(1 - 0.3 * a * a) - width * 0.35;
        const lift = 0.0021 - (s * s) / (width * 2.3) - 0.0004 * b * b;
        const local = point.map(
          (p, k) => p + across[k]! * s + along[k]! * t + up[k]! * lift,
        ) as Vec3;
        const normal = up.map(
          (n, k) => n + (across[k]! * s) / (width * 1.15),
        ) as Vec3;
        const length = Math.hypot(...normal);
        const [x, y, z] = map(local);
        const n = turn(normal.map((v) => v / length) as Vec3);
        const color = blend(tones.nail, tones.sole, b > 0.55 ? 0.45 : 0);
        out.vertex(
          [side * x, y, z],
          [side * n[0], n[1], n[2]],
          color,
          bindHand(side, local),
        );
        if (i && j) {
          const d = first + j * (columns + 1) + i,
            c = d - 1,
            q = d - columns - 1,
            p = q - 1;
          if (side < 0) out.faces.push(p, q, d, p, d, c);
          else out.faces.push(p, d, q, p, c, d);
        }
      }
  }
}

type Pieces = Partial<Record<Finish, Sculpture>>;

function sculptHand(curl: number, thumbIn: number, cell: number, top = -0.505) {
  const { segments, nails } = handPose(curl, thumbIn);
  const field = hand(segments);
  const surface = polygonize(
    field,
    { min: [-0.105, -0.745, -0.085], max: [0.045, top + 0.012, 0.055] },
    cell,
  );
  return { surface: trim(surface, (_x, y) => top - y), nails };
}

export function sculptBody(outfit: Outfit, detail: Detail) {
  const fine = detail === 'high' ? 1 : 1.7;
  const pieces: Pieces = {};
  const piece = (finish: Finish) => (pieces[finish] ??= new Sculpture());
  const [, up, back] = joints.head;
  const toBody = move(0, up, back);
  const sport = outfit === 'sport';
  const opening = sport ? tankOpening : teeOpening;
  const headWeights = bindHead();

  // The skin under the hair is not visible and is left out. Eyes, nose and
  // mouth are sculpted again on a finer grid inside their own windows.
  const visible: Field = (x, y, z) =>
    Math.max(0.016 - hairEdge(x, y, z), x > 0.066 && y < 0.135 ? 0.01 : -1);
  const bindSkin: Bind = (x, y, z) => bindUpper(x, y, z);
  const paintHead: Paint = (x, y, z, n) => paintFace(x, y - up, z - back, n);
  const addHead = (surface: Surface) =>
    piece('skin').add(place(surface, toBody), paintHead, bindSkin, true);
  const rest = half(
    headAndNeck,
    { min: [0, -0.03, -0.125], max: [0.104, 0.215, 0.125] },
    0.005 * fine,
  );
  addHead(
    trim(trim(rest, visible), (x, y, z) =>
      Math.min(y + 0.0205, ...windows.map((w) => outside(w, x, y, z) + 0.001)),
    ),
  );
  for (const window of windows)
    addHead(
      trim(
        half(headAndNeck, grown(window, 0.004), window.cell * fine),
        (x, y, z) => -outside(window, x, y, z),
      ),
    );

  const chest = trim(
    half(
      upperBody,
      { min: [0, sport ? 0.16 : 0, -0.16], max: [0.36, 0.56, 0.15] },
      0.0105 * fine,
    ),
    (x, y, z) => {
      const [u, v] = toArm(x, y, z);
      const bare = u > -0.07 ? -v - (sport ? 0.11 : 0.16) : -1;
      return Math.min(
        Math.max(0.012 - opening(x, y, z), bare, sport ? x - 0.2 : -1),
        v + 0.232,
        0.546 - y,
      );
    },
  );
  piece('skin').add(chest, paintUpper, bindSkin, true);
  const forearm = trim(
    polygonize(
      arm,
      { min: [-0.07, -0.53, -0.08], max: [0.07, -0.2, 0.08] },
      0.008 * fine,
    ),
    (_x, y) => Math.min(-0.222 - y, y + 0.51),
  );
  piece('skin').add(
    place(forearm, (p) => fromArm(...p), armNormal),
    paintUpper,
    bindSkin,
    true,
  );

  const { surface: palm, nails } = sculptHand(0.27, 0.35, 0.004 * fine);
  for (const side of [1, -1]) {
    const mirrored: Surface = side > 0 ? palm : flip(palm);
    // Paint and bind in arm space, then put the hand on the arm.
    addMapped(piece('skin'), mirrored, side, paintHand);
    addNails(piece('nail'), nails, side, (p) => fromArm(...p), armNormal);
  }

  eyeball(piece('eye'), headWeights, detail);
  const cap = trim(
    polygonize(
      scalp,
      { min: [-0.1, 0.0, -0.11], max: [0.1, 0.24, 0.125] },
      0.007 * fine,
    ),
    hairEdge,
  );
  piece('scalp').add(place(cap, toBody), flat(hairColor), bindSkin);
  growHair(
    piece('hair'),
    cap,
    detail === 'high' ? 3600 : 1100,
    headWeights,
    toBody,
  );
  growBrows(piece('hair'), detail === 'high' ? 110 : 50, headWeights, toBody);

  // Clothes: cut from the garment surface, with separate bound edges.
  const bindShirt: Bind = (x, y, z) =>
    y < 0.06 ? bindLower(x, y, true) : bindUpper(x, y, z);
  const cloth = shirt(!sport);
  const shirtBox: Box = {
    min: [0, -0.09, -0.17],
    max: [sport ? 0.24 : 0.36, 0.56, 0.17],
  };
  const blank = half(cloth, shirtBox, 0.011 * fine);
  piece('shirt').add(
    trim(blank, (x, y, z) => opening(x, y, z) - 0.0095, 0.003),
    flat(tones.shirt),
    bindShirt,
    true,
  );
  const edge = trim(
    half((x, y, z) => cloth(x, y, z) - 0.0011, shirtBox, 0.011 * fine),
    (x, y, z) => 0.011 - opening(x, y, z),
    0.002,
  );
  piece('shirt').add(
    trim(edge, opening, 0.004),
    flat(sport ? tones.trim : tones.shirt),
    bindShirt,
    true,
  );

  const bindLegs: Bind = (x, y) => bindLower(x, y);
  const [garment, hem] = sport ? [shorts, shortsHem] : [trousers, trouserHem];
  const low = sport ? -0.32 : -0.86;
  piece('woven').add(
    trim(
      half(
        garment,
        { min: [0, low, -0.17], max: [0.24, 0.1, 0.17] },
        0.011 * fine,
      ),
      hem,
      0.004,
    ),
    flat(sport ? tones.shorts : tones.trousers),
    bindLegs,
    true,
  );

  if (sport) {
    const [hx] = joints.hip;
    const limb = polygonize(
      leg,
      { min: [-0.1, -0.79, -0.11], max: [0.1, -0.18, 0.11] },
      0.011 * fine,
    );
    piece('skin').add(
      place(
        trim(limb, (_x, y) => Math.min(-0.2 - y, y + 0.775)),
        move(hx, 0, 0),
      ),
      (x, y, z, n) => paintLeg(x - hx, y, z, n),
      bindLegs,
      true,
    );
    const sockField: Field = (x, y, z) => leg(x, y, z) - 0.0026;
    const sock = polygonize(
      sockField,
      { min: [-0.08, -0.86, -0.08], max: [0.08, -0.7, 0.09] },
      0.007 * fine,
    );
    piece('rib').add(
      place(
        trim(sock, (_x, y) => Math.min(-0.722 - y, y + 0.845), 0.0025),
        move(hx, 0, 0),
      ),
      flat(tones.sock),
      bindLegs,
      true,
    );
  }
  addShoes(piece, fine);
  return pieces;
}

type Window = Box & { cell: number };
const windows: Window[] = [
  { min: [-1, 0.0165, -0.13], max: [0.053, 0.1235, -0.04], cell: 0.0015 },
  { min: [0.063, 0.056, -0.016], max: [0.11, 0.132, 0.05], cell: 0.0024 },
];
const outside = ({ min, max }: Box, x: number, y: number, z: number) =>
  Math.max(
    min[0] - x,
    x - max[0],
    min[1] - y,
    y - max[1],
    min[2] - z,
    z - max[2],
  );
const grown = ({ min, max }: Box, by: number): Box => ({
  min: [Math.max(0, min[0] - by), min[1] - by, min[2]],
  max: [max[0] + by, max[1] + by, max[2] + by],
});

function flip(surface: Surface): Surface {
  const faces = [...surface.faces];
  for (let f = 0; f < faces.length; f += 3)
    [faces[f], faces[f + 2]] = [faces[f + 2]!, faces[f]!];
  return { ...surface, faces };
}
function addMapped(
  out: Sculpture,
  surface: Surface,
  side: number,
  paint: Paint,
) {
  const first = out.points.length / 3;
  for (let i = 0; i < surface.points.length; i += 3) {
    const p = surface.points.slice(i, i + 3) as Vec3,
      n = surface.normals.slice(i, i + 3) as Vec3;
    const [x, y, z] = fromArm(...p),
      [nx, ny, nz] = armNormal(n);
    out.vertex(
      [side * x, y, z],
      [side * nx, ny, nz],
      paint(...p, n),
      bindHand(side, p),
    );
  }
  out.faces.push(...surface.faces.map((i) => i + first));
}

// The sole is an outline with a rounded profile and a slight toe spring.
function sculptSole(segments: number): Surface {
  const profile = [
    // Inset, height, and the outward and upward parts of the normal.
    [0.007, -0.0855, 0.1, -1],
    [0.002, -0.0845, 0.7, -0.7],
    [0.002, -0.081, 1, 0],
    [0, -0.081, 1, -0.3],
    [-0.001, -0.074, 1, 0],
    [0, -0.063, 1, 0.1],
    [0.002, -0.06, 0.6, 0.8],
    [0.012, -0.0585, 0, 1],
  ] as const;
  const surface: Surface = { points: [], normals: [], faces: [] };
  const center = -0.05;
  const spring = (z: number) => 0.013 * smoothstep(-0.12, -0.19, z);
  for (let n = 0; n < segments; n++) {
    const angle = (n / segments) * 2 * Math.PI;
    const dx = Math.sin(angle),
      dz = -Math.cos(angle);
    let low = 0,
      high = 0.2;
    for (let i = 0; i < 18; i++) {
      const r = (low + high) / 2;
      if (soleOutline(dx * r, center + dz * r) < 0) low = r;
      else high = r;
    }
    const x = dx * low,
      z = center + dz * low;
    const e = 0.001;
    const gx = soleOutline(x + e, z) - soleOutline(x - e, z),
      gz = soleOutline(x, z + e) - soleOutline(x, z - e);
    const length = Math.hypot(gx, gz);
    const ox = gx / length,
      oz = gz / length;
    profile.forEach(([inset, y, out, up], row) => {
      const pz = z - oz * inset;
      surface.points.push(x - ox * inset, y + spring(pz), pz);
      const size = Math.hypot(out, up);
      surface.normals.push((ox * out) / size, up / size, (oz * out) / size);
      if (!row) return;
      const here = n * profile.length + row,
        next = ((n + 1) % segments) * profile.length + row;
      surface.faces.push(here - 1, here, next, here - 1, next, next - 1);
    });
  }
  // Close the underside.
  surface.points.push(0, -0.0855, center);
  surface.normals.push(0, -1, 0);
  for (let n = 0; n < segments; n++)
    surface.faces.push(
      segments * profile.length,
      n * profile.length,
      ((n + 1) % segments) * profile.length,
    );
  return surface;
}

function addShoes(piece: (finish: Finish) => Sculpture, fine: number) {
  const [hx] = joints.hip;
  const shift = move(hx, -joints.ankle, 0);
  const onFoot: Bind = (x) => [[boneIndex(x, 'foot'), 1]];
  const upper = polygonize(
    shoe,
    { min: [-0.07, -0.085, -0.21], max: [0.07, 0.06, 0.09] },
    0.0066 * fine,
  );
  // Leave the opening around the ankle.
  const cut = trim(
    upper,
    (x, y, z) => {
      const mouth = Math.hypot(x / 0.034, (z - 0.012) / 0.046) - 1;
      return Math.max(mouth * 0.03, 0.012 + z * 0.2 - y);
    },
    0.005,
  );
  piece('leather').add(place(cut, shift), flat(tones.shoe), onFoot, true);
  // Overlays: a heel counter, a toe cap and a curved flash on both sides.
  const raised = raise(cut, 0.0011);
  const flash: Field = (x, y, z) =>
    Math.min(
      0.0065 * smoothstep(-0.085, 0.0, z) +
        0.001 -
        Math.abs(y + 0.045 - 2.6 * (z + 0.055) ** 2),
      Math.abs(x) - 0.02,
      0.048 - z,
      z + 0.072,
    );
  for (const [shape, color] of [
    [flash, tones.accent],
    [(_x, y, z) => Math.min(z - 0.05 - y * 0.25, 0.008 - y), tones.panel],
    [(_x, y, z) => -0.118 + y * 0.5 - z, tones.panel],
  ] as [Field, Vec3][])
    piece('leather').add(
      place(trim(raised, shape, 0.0012), shift),
      flat(color),
      onFoot,
      true,
    );
  piece('rubber').add(
    place(sculptSole(fine > 1 ? 28 : 56), shift),
    (_x, y) => (y + joints.ankle < -0.0815 ? tones.tread : tones.sole),
    onFoot,
    true,
  );
  const top = (x: number, z: number) => {
    let low = -0.06,
      high = 0.05;
    for (let i = 0; i < 14; i++) {
      const y = (low + high) / 2;
      if (shoe(x, y, z) > 0) high = y;
      else low = y;
    }
    return high;
  };
  for (const side of [-1, 1]) {
    const lace = (points: [number, number][], lift: number) =>
      cord(
        piece('jersey'),
        points.map(
          ([x, z]): Vec3 => [
            side * (hx + x),
            top(x, z) + lift - joints.ankle,
            z,
          ],
        ),
        0.0021,
        tones.sole,
        onFoot,
        4,
      );
    const steps = [-1, -0.6, -0.2, 0.2, 0.6, 1];
    for (let n = 0; n < 5; n++) {
      const z = -0.05 - n * 0.0155;
      for (const way of [-1, 1])
        lace(
          steps.map((t): [number, number] => [
            way * t * (0.0185 + n * 0.0008),
            z - (t + 1) * 0.0077,
          ]),
          way > 0 ? 0.0022 : 0.0008,
        );
    }
    // The bow.
    for (const way of [-1, 1]) {
      lace(
        [0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.2].map(
          (t, i): [number, number] => [
            way * t * 0.031,
            -0.047 +
              (i < 4 ? -0.007 : 0.006) *
                Math.sin(Math.PI * Math.min(1, t * 0.9)),
          ],
        ),
        0.0055,
      );
      lace(
        [0, 0.4, 0.75, 1].map((t): [number, number] => [
          way * t * 0.024,
          -0.047 - t * 0.026,
        ]),
        0.0045,
      );
    }
  }
}

export function toGeometry(entries: [Finish, Sculpture][]) {
  const points: number[][] = [],
    normals: number[][] = [],
    colors: number[][] = [],
    finish: number[] = [],
    bones: number[][] = [],
    weights: number[][] = [],
    index: number[] = [];
  let offset = 0;
  for (const [name, part] of entries) {
    const count = part.points.length / 3;
    points.push(part.points);
    normals.push(part.normals);
    colors.push(part.colors);
    bones.push(part.bones);
    weights.push(part.weights);
    for (let i = 0; i < count; i++) finish.push(...finishes[name]);
    for (const i of part.faces) index.push(i + offset);
    offset += count;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute(points.flat(), 3),
  );
  geometry.setAttribute(
    'normal',
    new Float32BufferAttribute(normals.flat(), 3),
  );
  geometry.setAttribute('color', new Float32BufferAttribute(colors.flat(), 3));
  geometry.setAttribute('finish', new Float32BufferAttribute(finish, 2));
  geometry.setAttribute(
    'skinIndex',
    new Uint16BufferAttribute(bones.flat(), 4),
  );
  geometry.setAttribute(
    'skinWeight',
    new Float32BufferAttribute(weights.flat(), 4),
  );
  geometry.setIndex(index);
  return geometry;
}

const figures = new Map<string, BufferGeometry>();
// Sculpting takes a noticeable moment, so every figure of a kind shares one
// geometry. Disposing it only frees the graphics memory until its next use.
export function createFigure(outfit: Outfit, detail: Detail) {
  const key = outfit + detail;
  let geometry = figures.get(key);
  if (!geometry) {
    const pieces = sculptBody(outfit, detail);
    geometry = toGeometry(Object.entries(pieces) as [Finish, Sculpture][]);
    figures.set(key, geometry);
  }
  return geometry;
}

// A right hand closed around something as wide as a phone, with the forearm.
export function createGrip(detail: Detail) {
  const fine = detail === 'high' ? 1 : 1.7;
  const { surface, nails } = sculptHand(0.8, 0.75, 0.004 * fine, -0.3);
  const skin = new Sculpture(),
    nail = new Sculpture();
  skin.add(surface, paintHand, bindHead);
  addNails(
    nail,
    nails,
    1,
    (p) => p,
    (n) => n,
  );
  return toGeometry([
    ['skin', skin],
    ['nail', nail],
  ]);
}
