import { MeshPhysicalMaterial, NoColorSpace, SRGBColorSpace } from 'three';
import { it, expect, vi } from 'vitest';
import sample from '../../public/samples/nha-ong-5x20.json';
import { parseHouseFile, type Wall } from '../schema/house-file';
import { box, horizontalGeometry } from './meshes';
import {
  createFinishMaterial,
  createMaterials,
  disposeMaterials,
  finishFor,
} from './materials';
import {
  bakeSurface,
  sampleSurface,
  swatches,
  type Pattern,
} from './surface-patterns';
import { surfaceTextures, applySurface } from './textures';
import { blockers, floorShade, FloorOcclusion } from './floor-occlusion';
import { wallJunctionOffsets } from './wall-ao';

it.each(Object.keys(swatches) as Pattern[])(
  'tiles %s deterministically and produces unit tangent normals',
  (kind) => {
    const a = sampleSurface(kind, 0.121, 0.747, 0.3);
    const b = sampleSurface(kind, 1.121, -0.253, 0.3);
    a.forEach((value, i) => expect(value).toBeCloseTo(b[i]!, 7));
    const { normals, albedo, roughness } = bakeSurface(kind, 32);
    expect(bakeSurface(kind, 32).albedo).toEqual(albedo);
    for (let i = 0; i < normals.length; i += 124) {
      const xyz = Array.from(normals.slice(i, i + 3), (v) => v / 127.5 - 1);
      expect(Math.abs(Math.hypot(...xyz) - 1)).toBeLessThan(0.008);
      expect(xyz[2]).toBeGreaterThan(0);
    }
    expect(roughness[1]).toBeGreaterThan(0);
  },
);

it('uses sRGB only for pigment and updates shared GPU maps in place', () => {
  const layers = surfaceTextures('paint');
  const map = layers.map;
  const version = map.version;
  expect(map.colorSpace).toBe(SRGBColorSpace);
  expect(layers.roughnessMap.colorSpace).toBe(NoColorSpace);
  expect(layers.normalMap.colorSpace).toBe(NoColorSpace);
  expect(map.repeat.x * swatches.paint.width).toBeCloseTo(1);
  applySurface(layers, bakeSurface('paint'));
  expect(map.version).toBeGreaterThan(version);
  expect(layers.map).toBe(map);
  expect(() => applySurface(layers, bakeSurface('paint', 16))).toThrow();
  Object.values(layers).forEach((t) => t.dispose());
});

it('distinguishes textured, glazed and joint surfaces at real-world spacing', () => {
  const tile = sampleSurface('tile', 0.14, 0.22, 0);
  const grout = sampleSurface('tile', 0.6 / swatches.tile.width, 0.22, 0);
  const grip = sampleSurface('grip', 0.12, 0.11, 0);
  expect(finishFor('gach-chong-truot', 'tile')).toBe('grip');
  expect(grip[3]).toBeGreaterThan(tile[3]);
  expect(grout[2]).toBeLessThan(tile[2]);
  expect(grout[3]).toBeGreaterThan(tile[3]);
  expect(
    sampleSurface('grip', 0.3 / swatches.grip.width, 0.1, 0)[2],
  ).toBeLessThan(-0.001);
  expect(
    sampleSurface('oak', 0.61, 0.18 / swatches.oak.height, 0)[2],
  ).toBeLessThan(-0.0005);
});

it('recolouring preserves fabric sheen and glaze without mutating shared defaults', () => {
  const materials = createMaterials();
  for (const base of [materials.fabric, materials.tile]) {
    const before = base.color.getHexString();
    const tinted = createFinishMaterial(base, '#123456');
    expect(tinted).toBeInstanceOf(MeshPhysicalMaterial);
    expect(tinted).toMatchObject({
      sheen: base.sheen,
      clearcoat: base.clearcoat,
    });
    expect(tinted.color.getHexString()).toBe('123456');
    expect(base.color.getHexString()).toBe(before);
    tinted.dispose();
  }
  disposeMaterials(materials);
});

it('matches texture coordinates across split panels, floor origins and door headers', () => {
  const left = box(1, 3, 0.2, 0.5, 1.5);
  const right = box(2, 1, 0.2, 2, 2.5);
  const secondWall = box(2, 1, 0.2, 1, 2.5, 0, 1);
  for (const face of [4, 5]) {
    const i = face * 4;
    const index = i + (face === 4 ? 0 : 1);
    const a = left.getAttribute('uv'),
      b = right.getAttribute('uv'),
      c = secondWall.getAttribute('uv');
    expect(a.getX(i + (face === 4 ? 1 : 0))).toBeCloseTo(b.getX(index));
    expect(a.getY(i)).toBeCloseTo(b.getY(index));
    expect(c.getX(index)).toBeCloseTo(b.getX(index));
    expect(c.getY(index)).toBeCloseTo(3);
  }
  const floor = horizontalGeometry(
    [
      [0, 0],
      [3, 0],
      [3, 2],
      [0, 2],
      [0, 0],
    ],
    [],
    0,
    false,
    [1.25, 2.5],
  )!;
  const position = floor.getAttribute('position'),
    uv = floor.getAttribute('uv');
  for (let i = 0; i < position.count; i++) {
    expect(uv.getX(i)).toBeCloseTo(position.getX(i) + 1.25);
    expect(uv.getY(i)).toBeCloseTo(-position.getZ(i) - 2.5);
  }
  for (const g of [left, right, secondWall, floor]) g.dispose();
});

it('shades just the connected side of a T-junction and skips zero-length walls', () => {
  const wall: Wall = {
    id: 'w',
    levelId: 'l',
    start: [0, 0],
    end: [4, 0],
    thickness: 0.2,
    material: 'gach',
  };
  const t: Wall = { ...wall, id: 't', start: [2, 0], end: [2, 3] };
  expect(wallJunctionOffsets(wall, [wall, t])).toEqual([
    { offset: 2, side: 1, halfWidth: 0.1 },
  ]);
  expect(wallJunctionOffsets({ ...wall, end: [0, 0] }, [t])).toEqual([]);
  expect(wallJunctionOffsets(wall, [{ ...t, end: [2, -3] }])[0]?.side).toBe(-1);
});

it('leaves the threshold clear and follows rotated furniture while reusing the level texture', () => {
  const h = parseHouseFile(sample);
  const blocks = blockers(h, 'tang-1');
  const bounds = { left: 0, right: 5, front: 0, back: 5 };
  const pixels = floorShade(bounds, blocks);
  const at = (x: number, z: number) =>
    pixels[Math.floor((z * 256) / 5) * 256 + Math.floor((x * 256) / 5)]!;
  expect(at(2.5, 0.2)).toBeGreaterThan(at(1, 0.2));
  expect(at(1, 4)).toBeLessThan(at(2, 3.4));
  const maps = new FloorOcclusion();
  maps.update(h);
  const t = maps.get('tang-1')!;
  const before = t.version;
  const dispose = vi.fn();
  t.addEventListener('dispose', dispose);
  maps.update(h);
  expect(t.version).toBe(before);
  maps.update({ ...h, furniture: [] });
  expect(maps.get('tang-1')).toBe(t);
  expect(t.version).toBeGreaterThan(before);
  maps.dispose();
  expect(dispose).toHaveBeenCalledOnce();
});
