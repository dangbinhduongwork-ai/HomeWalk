import { expect, it } from 'vitest';
import {
  PerspectiveCamera,
  Vector3,
  Group,
  MeshBasicMaterial,
  InstancedMesh,
} from 'three';
import sample from '../../public/samples/nha-6x20-loi-vao-tang-2.json';
import { parseHouseFile, houseFileSchema } from '../schema/house-file';
import { siteOutline } from '../schema/site';
import { streetEntry } from '../schema/street-entry';
import { planBounds } from '../schema/plan-geometry';
import {
  gardenSite,
  gardenTrees,
  gardenDetails,
  grassPatches,
  GARDEN_RADIUS,
} from './garden-layout';
import { treeLevels } from './walk/visibility';
import { addGrove } from './garden-trees';
import {
  createWalkWorld,
  isSafePosition,
  outdoorFloor,
} from './walk/navigation';
import { HouseScene } from './house-scene';
import { entryView } from './view-controls';

const house = parseHouseFile(sample);
const site = gardenSite(house)!;
const { layout } = site;
const trees = gardenTrees(layout);
it('centres 50 m on the house, independent of street and outbuilding, and keeps the entry clear', () => {
  expect([site.x, site.z]).toEqual([3, 10]);
  expect(trees).toHaveLength(132);
  expect(trees).toEqual(gardenTrees(layout));
  expect(trees.some((t) => Math.hypot(t.x, t.z) > 43)).toBe(true);
  for (const { x, z, size } of trees) {
    expect(Math.hypot(x, z) + size / 2).toBeLessThanOrEqual(GARDEN_RADIUS);
    expect(
      layout.blocked.every(
        (b) =>
          x + size / 2 < b.left ||
          x - size / 2 > b.right ||
          z + size / 2 < b.front ||
          z - size / 2 > b.back,
      ),
    ).toBe(true);
  }
  expect(gardenTrees({ ...layout, trees: 0, groveTrees: 0 })).toEqual([]);
  expect(
    houseFileSchema.safeParse({
      ...house,
      meta: {
        ...house.meta,
        landscape: { ...house.meta.landscape, groveTrees: 161 },
      },
    }).success,
  ).toBe(false);
});
it('avoids concrete, keeps the path optional and uses fewer grass patches on phones', () => {
  const { slabs, shrubs } = gardenDetails(layout);
  expect(slabs.length).toBeGreaterThan(60);
  expect(shrubs.length).toBeGreaterThan(0);
  expect(slabs.every((s) => Math.abs(s.x) > 3.6)).toBe(true);
  expect(gardenDetails({ ...layout, path: false }).slabs).toHaveLength(0);
  const mobile = grassPatches(layout, true);
  expect(mobile.length).toBeLessThan(grassPatches(layout, false).length);
  expect(mobile.every(([x, z]) => Math.hypot(x, z) <= 50)).toBe(true);
  expect(grassPatches({ ...layout, lawn: false }, true)).toEqual([]);
});
it('keeps generated trunks solid and both road extensions level with the actual road', () => {
  const world = createWalkWorld(house);
  for (const t of trees) {
    const p = outdoorFloor(world, 'tang-1', [site.x + t.x, site.z + t.z]);
    expect(isSafePosition(world, p)).toBe(false);
  }
  expect(site.extensions).toHaveLength(2);
  for (const road of site.extensions) {
    for (const [x, z] of siteOutline(road))
      expect(Math.hypot(x - site.x, z - site.z)).toBeLessThanOrEqual(50 + 1e-7);
  }
  for (const x of [-15, 25])
    expect(outdoorFloor(world, 'tang-1', [x, -10.5]).feet).toBe(1);
  expect(house.site).toHaveLength(4);
  const previous = parseHouseFile({
    ...sample,
    meta: {
      ...sample.meta,
      landscape: { lawn: true, trees: 0, sunElevation: 35, sunAzimuth: 52 },
    },
  });
  expect(gardenSite(previous)!.extensions).toHaveLength(0);
  expect(
    outdoorFloor(createWalkWorld(previous), 'tang-1', [-15, -10.5]).feet,
  ).toBe(0);
});
it('batches all trunks and sprays into occupied cells sharing sparse canopy buffers', () => {
  const group = new Group();
  const mat = new MeshBasicMaterial();
  addGrove(group, trees, mat, mat, true);
  expect(group.children.length).toBeGreaterThan(6);
  expect(group.children.length).toBeLessThan(2 * trees.length);
  const shrubs = new Group();
  addGrove(shrubs, trees.slice(0, 4), mat, mat, true, true);
  expect(shrubs.children.every((m) => !m.castShadow && m.receiveShadow)).toBe(
    true,
  );
  let count = 0;
  for (const mesh of group.children) {
    expect(mesh).toBeInstanceOf(InstancedMesh);
    if (mesh instanceof InstancedMesh) {
      const levels = treeLevels.get(mesh);
      if (levels && levels.near.hasAttribute('leafOffset')) {
        expect(levels.near.attributes.position).toBe(
          levels.far.attributes.position,
        );
        expect(levels.near.index!.count).toBeGreaterThan(
          levels.far.index!.count,
        );
      }
      count += mesh.count;
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox!;
      expect(box.max.y).toBeLessThanOrEqual(1.001);
      mesh.geometry.dispose();
      mesh.dispose();
    }
  }
  expect(count).toBe(2 * trees.length);
  mat.dispose();
});
it('shows the roof only for the exterior and keeps road scenery out of camera fitting', () => {
  const scene = new HouseScene(house);
  try {
    const cover = scene.model.getObjectByName('exterior:t2-khach')!;
    expect(cover.visible).toBe(false);
    scene.setExterior(true);
    expect(cover.visible).toBe(true);
    expect(scene.bounds().getSize(new Vector3()).x).toBeCloseTo(16);
    scene.showThrough('tang-2', true);
    expect(cover.visible).toBe(false);
  } finally {
    scene.dispose();
  }
});
it.each([0.48, 1.7, 2.55])(
  'keeps entrance and courtyard in the garden frame at aspect %f',
  (aspect) => {
    const entry = streetEntry(house)!;
    const level = house.levels.find((l) => l.id === entry.stair.toLevelId)!;
    const camera = new PerspectiveCamera(38, aspect, 0.03, 1000);
    const body = planBounds(house, level.id, false, false)!;
    const view = entryView(entry, body, 0, level, camera, 0.85, true);
    camera.position.copy(view.position);
    camera.lookAt(view.target);
    camera.updateMatrixWorld();
    for (const point of [
      ...siteOutline(entry.landing).map(([x, z]) => new Vector3(x, 1, z)),
      new Vector3(0, 6.3, 20),
      new Vector3(6, 6.3, 0),
    ]) {
      const p = point.project(camera);
      expect(Math.abs(p.x)).toBeLessThan(1);
      expect(Math.abs(p.y)).toBeLessThan(0.85);
    }
  },
);
