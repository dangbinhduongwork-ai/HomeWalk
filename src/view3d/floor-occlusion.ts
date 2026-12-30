import { DataTexture, LinearFilter, RedFormat } from 'three';
import type { HouseFile, Point2D } from '../schema/house-file';
import { normalizeFurnitureKind } from '../schema/furniture';
import { wallLength } from '../schema/geometry';
import { footprintBounds } from '../schema/model-geometry';

type Block = {
  center: Point2D;
  width: number;
  depth: number;
  radians: number;
  softness: number;
  strength: number;
};

// One small monochrome texture per level. Floor UVs are world (x, -z) in metres.
// Draw only the neighbourhood of each footprint, skipping gaps at doorways.
export function blockers(house: HouseFile, levelId: string): Block[] {
  const blocks: Block[] = [];
  for (const wall of house.walls) {
    if (wall.levelId !== levelId) continue;
    const length = wallLength(wall);
    if (length <= 1e-9) continue;
    const x = (wall.end[0] - wall.start[0]) / length,
      z = (wall.end[1] - wall.start[1]) / length;
    const gaps = house.openings
      .filter((o) => o.wallId === wall.id && o.sillHeight < 0.05)
      .sort((a, b) => a.offset - b.offset);
    let start = 0;
    function add(end: number) {
      if (end <= start) return;
      const d = (start + end) / 2;
      blocks.push({
        center: [wall.start[0] + d * x, wall.start[1] + d * z],
        width: end - start,
        depth: wall.thickness,
        radians: Math.atan2(z, x),
        softness: 0.16,
        strength: wall.material === 'glass-railing' ? 0.1 : 0.48,
      });
    }
    for (const gap of gaps) {
      add(gap.offset - gap.width / 2);
      start = Math.max(start, gap.offset + gap.width / 2);
    }
    add(length);
  }
  for (const item of house.furniture) {
    const kind = normalizeFurnitureKind(item.kind);
    if (
      item.levelId !== levelId ||
      kind === 'person' ||
      (item.elevation ?? 0) > 0.1
    )
      continue;
    const airy = ['desk', 'dining-table'].includes(kind);
    blocks.push({
      center: item.position,
      width: item.size[0],
      depth: item.size[1],
      radians: (item.rotationDeg * Math.PI) / 180,
      softness: airy ? 0.26 : 0.18,
      strength: kind === 'glass-railing' ? 0.1 : airy ? 0.38 : 0.8,
    });
  }
  return blocks;
}

const size = 256;
type Bounds = ReturnType<typeof footprintBounds>;

export function floorShade(bounds: Bounds, blocks: Block[]) {
  const { left, front, right, back } = bounds;
  const sx = Math.max(right - left, 0.01) / size,
    sz = Math.max(back - front, 0.01) / size;
  const data = new Uint8Array(size * size).fill(255);
  for (const {
    center: [cx, cz],
    width,
    depth,
    radians,
    softness,
    strength,
  } of blocks) {
    const c = Math.cos(radians),
      s = Math.sin(radians);
    const rx = (Math.abs(width * c) + Math.abs(depth * s)) / 2 + 3 * softness;
    const rz = (Math.abs(depth * c) + Math.abs(width * s)) / 2 + 3 * softness;
    const x0 = Math.max(0, Math.floor((cx - left - rx) / sx));
    const x1 = Math.min(size, Math.ceil((cx - left + rx) / sx));
    const z0 = Math.max(0, Math.floor((cz - front - rz) / sz));
    const z1 = Math.min(size, Math.ceil((cz - front + rz) / sz));
    for (let z = z0; z < z1; z++)
      for (let x = x0; x < x1; x++) {
        const dx = left + (x + 0.5) * sx - cx,
          dz = front + (z + 0.5) * sz - cz;
        const u = Math.max(0, Math.abs(dx * c + dz * s) - width * 0.5);
        const v = Math.max(0, Math.abs(dz * c - dx * s) - depth * 0.5);
        const shade =
          strength * Math.exp((-Math.sqrt(u * u + v * v) / softness) * 1.65);
        const i = z * size + x;
        data[i] = Math.max(24, Math.round(data[i]! * (1 - shade)));
      }
  }
  return data;
}

export class FloorOcclusion {
  #levels = new Map<string, { texture: DataTexture; signature: string }>();
  update(house: HouseFile) {
    const active = new Set(house.rooms.map((r) => r.levelId));
    for (const [id, { texture }] of this.#levels) {
      if (!active.has(id)) {
        texture.dispose();
        this.#levels.delete(id);
      }
    }
    for (const id of active) {
      const bounds = footprintBounds(
        house.rooms.filter((r) => r.levelId === id).flatMap((r) => r.polygon),
      );
      const blocks = blockers(house, id);
      const signature = JSON.stringify([bounds, blocks]);
      const entry = this.#levels.get(id);
      if (entry?.signature === signature) continue;
      const texture =
        entry?.texture ??
        new DataTexture(new Uint8Array(size * size), size, size, RedFormat);
      texture.minFilter = texture.magFilter = LinearFilter;
      const w = Math.max(0.01, bounds.right - bounds.left),
        h = Math.max(0.01, bounds.back - bounds.front);
      texture.repeat.set(1 / w, -1 / h);
      texture.offset.set(-bounds.left / w, -bounds.front / h);
      texture.image.data = floorShade(bounds, blocks);
      texture.needsUpdate = true;
      this.#levels.set(id, { texture, signature });
    }
  }
  get(levelId: string) {
    return this.#levels.get(levelId)?.texture;
  }
  dispose() {
    for (const { texture } of this.#levels.values()) texture.dispose();
    this.#levels.clear();
  }
}
