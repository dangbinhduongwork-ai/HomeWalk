// Texture coordinates use metres. Each swatch tiles across both axes.
// Width/height describe the *entire* repeat, not a single tile or board.
export const swatches = {
  tile: { width: 1.8, height: 1.8, size: 512 },
  grip: { width: 1.2, height: 1.2, size: 512 },
  oak: { width: 2.4, height: 1.44, size: 512 },
  wood: { width: 1.2, height: 0.72, size: 512 },
  paint: { width: 0.65, height: 0.65, size: 256 },
  stone: { width: 2.4, height: 2.4, size: 512 },
  brick: { width: 1.2, height: 0.96, size: 512 },
  concrete: { width: 1.5, height: 1.5, size: 512 },
  fabric: { width: 0.128, height: 0.128, size: 256 },
  ground: { width: 3, height: 3, size: 256 },
} as const;

export type Pattern = keyof typeof swatches;
export type Pixels = {
  kind: Pattern;
  albedo: Uint8Array;
  normals: Uint8Array;
  roughness: Uint8Array;
};
type Sample = [
  lightness: number,
  warmth: number,
  reliefMeters: number,
  roughness: number,
];

const tau = Math.PI * 2;
const fract = (v: number) => v - Math.floor(v);
const wrap = (n: number, size: number) => n - Math.floor(n / size) * size;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const edge = (x: number) => 0.5 - Math.abs(fract(x) - 0.5);

// Signed, deterministic lattice values. No random state shared across surfaces.
function hash(x: number, y: number) {
  let h = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495) ^ 0x7843ab;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) / 2147483648;
}

function noise(u: number, v: number, cols: number, rows = cols) {
  const x = u * cols,
    y = v * rows;
  const a = wrap(Math.floor(x), cols),
    b = wrap(Math.floor(y), rows);
  const c = (a + 1) % cols,
    d = (b + 1) % rows;
  const tx = smooth(fract(x)),
    ty = smooth(fract(y));
  return (
    (hash(a, b) * (1 - tx) + hash(c, b) * tx) * (1 - ty) +
    (hash(a, d) * (1 - tx) + hash(c, d) * tx) * ty
  );
}

function cloud(u: number, v: number) {
  return (
    noise(u, v, 4) * 0.54 +
    noise(u, v, 9) * 0.26 +
    noise(u, v, 21) * 0.13 +
    noise(u, v, 55) * 0.07
  );
}

function timber(u: number, v: number, grain: number, boards: boolean): Sample {
  const row = boards ? Math.floor(v * 8) : 0;
  const shifted = 2 * u + hash(37, row) * 0.45;
  const plank = boards ? Math.floor(shifted) : 0;
  const tone = hash(wrap(plank, 2), row + 67);
  const x = u + tone;
  const y = v + (boards ? tone * 0.23 : 0);
  // Warped fibres curve around an elliptical knot, independent of board seams.
  const dx = fract(x + 0.18) - 0.5,
    dy = fract(y + 0.56) - 0.5;
  const radius = dx * dx * 32 + dy * dy * 490;
  const knot = Math.exp(-radius * 3);
  const curve =
    noise(x, y, 3, 6) * 0.014 + noise(x, y, 7, 18) * 0.003 + dy * knot * 1.9;
  const t = y + curve;
  const rings = Math.pow(
    0.5 +
      0.5 * Math.cos(tau * (t * (boards ? 65 : 36) + noise(x, t, 4, 12) * 0.7)),
    4,
  );
  const fibre =
    noise(x, t, 16, 235) * 14 +
    noise(x, t, 4, 79) * 12 +
    grain * 6 +
    noise(x, t, 3, 11) * 12;
  const figure = noise(x, t, 5, 20) * 13 + fibre - rings * 20 - knot * 52;
  const seam = boards
    ? 1 -
      smooth(clamp(Math.min(edge(shifted) * 1.2, edge(v * 8) * 0.18) / 0.003))
    : 0;
  return [
    225 + tone * 12 + figure - seam * 74,
    6 + tone * 5,
    figure * 0.0000035 - seam * 0.0013,
    0.49 + seam * 0.41 - figure * 0.002,
  ];
}

function mineral(
  u: number,
  v: number,
  grain: number,
  kind: 'stone' | 'tile' | 'grip',
): Sample {
  const count = kind === 'grip' ? 4 : kind === 'tile' ? 3 : 1;
  const perTile = hash(Math.floor(u * count), Math.floor(v * count) + 17);
  const x = u + perTile * 0.29;
  const flow = cloud(x, v);
  const warped = cloud(x + flow * 0.115, v - flow * 0.074);
  const vein = Math.abs(warped + 0.16 * noise(x, v, 13, 7) - 0.095);
  const dark = 0.58 * Math.exp(-vein * 32) + 0.42 * Math.exp(-vein * 140);
  const stone = kind === 'stone';
  const grip = kind === 'grip';
  const edgeMeters =
    Math.min(edge(u * count), edge(v * count)) * (grip ? 0.3 : 0.6);
  const joint = stone
    ? 0
    : 1 - smooth(clamp((edgeMeters - 0.001) / (grip ? 0.0025 : 0.003)));
  const base =
    238 +
    perTile * 6 +
    flow * 14 +
    warped * 12 +
    grain * (grip ? 15 : 2) -
    dark * (stone ? 88 + 38 * noise(x, v, 11) : grip ? 6 : 23);
  const relief =
    grain * (grip ? 0.00047 : 0.000026) + flow * 0.00028 - joint * 0.0016;
  return [
    base * (1 - joint) + joint * (159 + grain * 9),
    2 + flow * 7 - dark * 6,
    relief,
    joint * 0.93 +
      (1 - joint) *
        ((grip ? 0.82 : stone ? 0.23 : 0.32) +
          flow * 0.09 +
          grain * (grip ? 0.1 : 0.026)),
  ];
}

export function sampleSurface(
  kind: Pattern,
  u: number,
  v: number,
  grain: number,
): Sample {
  u = fract(u);
  v = fract(v);
  switch (kind) {
    case 'oak':
    case 'wood':
      return timber(u, v, grain, kind === 'oak');
    case 'tile':
    case 'grip':
    case 'stone':
      return mineral(u, v, grain, kind);
    case 'brick': {
      const row = Math.floor(v * 12),
        x = u * 5 + (row % 2) * 0.5;
      const tone = hash(Math.floor(x) % 5, row);
      const variation = cloud(u, v);
      const distance =
        Math.min(edge(x) * 0.24, edge(v * 12) * 0.08) +
        variation * 0.0018 +
        grain * 0.00045;
      const face = smooth(clamp((distance - 0.003) / 0.004));
      return [
        185 + (26 + tone * 25 + variation * 31 + grain * 12) * face,
        face * 14 - 6,
        (face - 1) * 0.004 + variation * 0.0016 + grain * 0.00038,
        0.92 - 0.11 * face + grain * 0.06,
      ];
    }
    case 'fabric': {
      const a = Math.sin(tau * 32 * u),
        b = Math.sin(tau * 32 * v);
      const weave = a * a + b * b + 0.68 * a * b - 1;
      return [
        224 + weave * 19 + grain * 13 + cloud(u, v) * 8,
        grain * 3,
        weave * 0.00015 + grain * 0.00005,
        0.9 + weave * 0.045,
      ];
    }
    case 'paint': {
      const roller = noise(u, v, 97, 71);
      return [
        249 + roller * 4 + grain * 3 + noise(u, v, 5) * 2,
        0,
        roller * 0.00013 + grain * 0.000069,
        0.83 + grain * 0.04 + roller * 0.05,
      ];
    }
    case 'concrete':
    case 'ground': {
      const stain = cloud(u, v);
      const pore = Math.max(0, noise(u, v, 113) - 0.63) * 2;
      const grit = grain * 12 + noise(u, v, 43) * 11;
      return [
        222 + stain * 29 + grit - pore * 74,
        stain * 9,
        stain * 0.002 + grit * 0.000022 - pore * 0.0018,
        0.84 + stain * 0.1 + grain * 0.05,
      ];
    }
  }
}

const byte = (x: number) => Math.round(Math.max(0, Math.min(255, x)));

export function bakeSurface(
  kind: Pattern,
  size: number = swatches[kind].size,
): Pixels {
  const { width, height } = swatches[kind];
  const count = size * size;
  const albedo = new Uint8Array(count * 4);
  const normals = new Uint8Array(count * 4);
  const roughness = new Uint8Array(count * 2);
  const heights = new Float32Array(count);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const [light, warmth, relief, matte] = sampleSurface(
        kind,
        (x + 0.5) / size,
        (y + 0.5) / size,
        hash(x + 11, y + 29),
      );
      albedo[i * 4] = byte(light + warmth);
      albedo[i * 4 + 1] = byte(light);
      albedo[i * 4 + 2] = byte(light - warmth);
      albedo[i * 4 + 3] = 255;
      heights[i] = relief;
      roughness[i * 2 + 1] = byte(matte * 255);
    }
  // Wrapped central differences keep normals continuous even at a repeat seam.
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const nx =
        ((heights[y * size + ((x + size - 1) % size)]! -
          heights[y * size + ((x + 1) % size)]!) *
          size) /
        (2 * width);
      const ny =
        ((heights[((y + size - 1) % size) * size + x]! -
          heights[((y + 1) % size) * size + x]!) *
          size) /
        (2 * height);
      const inv = 1 / Math.hypot(nx, ny, 1);
      normals[i] = byte(127.5 + 127.5 * nx * inv);
      normals[i + 1] = byte(127.5 + 127.5 * ny * inv);
      normals[i + 2] = byte(127.5 + 127.5 * inv);
      normals[i + 3] = 255;
    }
  return { kind, albedo, normals, roughness };
}
