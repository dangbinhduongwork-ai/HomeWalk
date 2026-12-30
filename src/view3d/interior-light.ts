import {
  DataTexture,
  LinearFilter,
  Float32BufferAttribute,
  type BufferGeometry,
  type MeshStandardMaterial,
} from 'three';
import type { HouseFile, Wall, Point2D } from '../schema/house-file';
import { wallLength } from '../schema/geometry';
import { containsPoint } from '../schema/plan-geometry';
import { furnitureFootprint } from '../schema/furniture';

const W = 96,
  H = 32,
  columns = 8;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const falloff = (x: number) => 1 / (1 + x * x);
const edge = (value: number, min: number, max: number) =>
  Math.max(0, min - value, value - max);

// Each side uses its own rectangle. The half-texel inset keeps light from
// bleeding between walls, including through the reveals of doors and windows.
export function wallLightUV(
  geometry: BufferGeometry,
  slot: number,
  length: number,
  height: number,
  rows: number,
) {
  const pos = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal');
  const uv = new Float32BufferAttribute(new Float32Array(pos.count * 2), 2);
  for (let i = 0; i < pos.count; i++) {
    const face = slot * 2 + Number(normal.getZ(i) < 0);
    uv.setXY(
      i,
      ((face % columns) * W +
        0.5 +
        clamp(pos.getX(i) / Math.max(length, 0.01)) * (W - 1)) /
        (W * columns),
      (Math.floor(face / columns) * H +
        0.5 +
        clamp(pos.getY(i) / Math.max(height, 0.01)) * (H - 1)) /
        (H * rows),
    );
  }
  geometry.setAttribute('uv1', uv);
}

function sideSamples(
  house: HouseFile,
  wall: Wall,
  height: number,
  side: number,
) {
  const len = Math.max(0.001, wallLength(wall)),
    [x0, z0] = wall.start;
  const dx = (wall.end[0] - x0) / len,
    dz = (wall.end[1] - z0) / len;
  const local = ([x, z]: Point2D) =>
    [
      (x - x0) * dx + (z - z0) * dz,
      side * ((z - z0) * dx - (x - x0) * dz) - wall.thickness / 2,
    ] as const;
  const items = house.furniture
    .filter((f) => f.levelId === wall.levelId)
    .flatMap((f) => {
      const outline = furnitureFootprint(f).map(local);
      const inset = Math.min(...outline.map((p) => p[1]));
      const bottom = f.elevation ?? 0;
      const left = Math.min(...outline.map((p) => p[0])),
        right = Math.max(...outline.map((p) => p[0]));
      if (
        right < -0.65 ||
        left > len + 0.65 ||
        inset < -0.15 ||
        inset > 0.48 ||
        bottom > height ||
        f.kind === 'person'
      )
        return [];
      return [
        {
          left,
          right,
          bottom,
          top: bottom + f.size[2],
          strength:
            0.57 * falloff(inset * 6) * (f.kind === 'planter' ? 0.45 : 1),
        },
      ];
    });
  const rooms = house.rooms.filter((r) => r.levelId === wall.levelId);
  const windows = house.openings.filter(
    (o) => o.type === 'window' && o.wallId === wall.id,
  );
  return (u: number) => {
    const x = len * u;
    const offset = side * (wall.thickness / 2 + 0.055);
    const point: Point2D = [
      x0 + dx * x - dz * offset,
      z0 + dz * x + dx * offset,
    ];
    const indoor = rooms.some((r) => containsPoint(r.polygon, point));
    const nearest = Math.min(x, len - x);
    const drop = 0.82 + 0.18 * clamp(nearest / 0.9);
    const atLamp = Math.cos(
      ((x - len / 2) * 2 * Math.PI * Math.max(1, Math.round(len / 2.4))) / len,
    );
    return (v: number) => {
      if (!indoor) return [0, 0, 0, 1];
      const y = height * v;
      let sky = 0;
      for (const win of windows) {
        sky +=
          falloff(
            2.4 *
              edge(x, win.offset - win.width / 2, win.offset + win.width / 2),
          ) *
          falloff(2.65 * edge(y, win.sillHeight, win.sillHeight + win.height));
      }
      const wash = (0.19 + 0.085 * atLamp) * falloff((v - 0.69) * 5);
      const fill = drop * (0.105 + 0.32 * Math.sin(Math.PI * v) + wash);
      let shade =
        drop *
        (0.96 - 0.19 * falloff((height - y) * 3.1) - 0.18 * falloff(y * 3));
      for (const item of items) {
        const a = edge(x, item.left, item.right),
          b = edge(y, item.bottom, item.top);
        shade *= 1 - item.strength / (1 + 36 * (a * a + b * b));
      }
      return [
        fill + 0.36 * sky,
        fill * 0.83 + 0.44 * sky,
        fill * 0.6 + 0.56 * sky,
        shade,
      ];
    };
  };
}

// Cache diffuse bounce and contact shade once per edit. Both terms fit
// into the same RGBA lookup and stay stationary as the visitor turns.
export class InteriorLight {
  private key = '';
  private atlas: DataTexture | undefined;
  rows = 1;
  get texture() {
    return this.atlas;
  }
  update(house: HouseFile) {
    const rows = Math.max(1, Math.ceil((house.walls.length * 2) / columns));
    // Don't allocate a large atlas for an unbounded imported plan.
    if (rows * H > 2048 || !house.walls.length) {
      this.dispose();
      return;
    }
    const key = JSON.stringify([
      house.levels,
      house.walls,
      house.openings,
      house.rooms,
      house.furniture,
    ]);
    if (this.key === key) return;
    this.key = key;
    const width = W * columns;
    if (!this.atlas || this.rows !== rows) {
      this.atlas?.dispose();
      this.rows = rows;
      this.atlas = new DataTexture(
        new Uint8Array(width * H * rows * 4),
        width,
        H * rows,
      );
      this.atlas.minFilter = this.atlas.magFilter = LinearFilter;
      this.atlas.channel = 1;
    }
    const pixels = this.atlas.image.data!;
    house.walls.forEach((wall, i) => {
      if (wall.material === 'glass-railing') return;
      const height =
        wall.height ??
        house.levels.find((l) => l.id === wall.levelId)?.height ??
        3;
      for (const face of [0, 1]) {
        const slot = 2 * i + face;
        const start =
          Math.floor(slot / columns) * H * width + (slot % columns) * W;
        const sample = sideSamples(house, wall, height, face ? -1 : 1);
        for (let x = 0; x < W; x++) {
          const column = sample(x / (W - 1));
          for (let y = 0; y < H; y++) {
            const rgba = column(y / (H - 1));
            const p = (start + y * width + x) * 4;
            for (let k = 0; k < 4; k++)
              pixels[p + k] = Math.round(255 * clamp(rgba[k]!));
          }
        }
      }
    });
    this.atlas.needsUpdate = true;
  }
  dispose() {
    this.atlas?.dispose();
    this.atlas = undefined;
    this.key = '';
  }
}

export function lightWall(material: MeshStandardMaterial, map: DataTexture) {
  material.lightMap = map;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lightRows = { value: map.image.height / H };
    shader.fragmentShader =
      'uniform float lightRows;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `
      #include <lights_fragment_end>
      #ifdef USE_LIGHTMAP
        // Fade direct light where the wall meets the underside of the
        // slab, below the resolution of the cached garden shadow map.
        float top = fract(vLightMapUv.y*lightRows);
        float ceiling = smoothstep(.88,.953,top)*smoothstep(.0,.09,lightMapTexel.r);
        reflectedLight.directDiffuse *= 1.-ceiling;
        reflectedLight.directSpecular *= 1.-ceiling;
        // Painted skirting with a narrow bevel at the floor. It is
        // clipped by the panel openings and needs no extra draw call.
        float h = (top*32.-.5)/31.;
        float trim = (1.-smoothstep(.024,.028,h))*smoothstep(.0,.07,lightMapTexel.r);
        float bevel = smoothstep(.017,.023,h);
        reflectedLight.indirectDiffuse = mix(
          reflectedLight.indirectDiffuse,
          vec3(.96,.90,.78)*dot(reflectedLight.indirectDiffuse,vec3(.28,.62,.10))*(1.04+.36*bevel),trim);
        reflectedLight.indirectDiffuse *= lightMapTexel.a;
        reflectedLight.indirectSpecular *= lightMapTexel.a;
      #endif
    `,
    );
  };
}
