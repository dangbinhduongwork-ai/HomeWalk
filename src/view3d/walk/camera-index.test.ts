import { expect, it } from 'vitest';
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Vector3,
} from 'three';
import sample from '../../../public/samples/nha-6x20-loi-vao-tang-2.json';
import { parseHouseFile } from '../../schema/house-file';
import { HouseScene } from '../house-scene';
import { cameraIndex } from './camera-index';

it('matches full camera rays at the entrance, kitchen, landing and balcony', () => {
  const house = new HouseScene(parseHouseFile(sample), undefined, true);
  const index = cameraIndex(house.model);
  const ray = new Raycaster();
  ray.far = 4.92;
  for (const [x, y, z, levelId] of [
    [4.55, 2.2, -3.5, 'tang-1'],
    [2.4, 1.2, 17, 'tang-1'],
    [1.1, 2.6, 13.4, 'tang-1'],
    [5.18, 4.1, 14.65, 'tang-2'],
    [3, 4.1, 17, 'tang-2'],
  ] as const) {
    house.positionSlidingDoors({ point: [x, z], levelId });
    index.updateDoors();
    ray.ray.origin.set(x, y, z);
    for (let i = 0; i < 32; i++) {
      const angle = (i * Math.PI) / 16;
      ray.ray.direction
        .set(Math.cos(angle), 0.6 * Math.sin(3 * angle), Math.sin(angle))
        .normalize();
      expect(index.nearest(ray)).toEqual(
        ray.intersectObject(house.model, true)[0]?.distance,
      );
    }
  }
  house.dispose();
});

it('tracks moving doors across negative cells and includes oversized surfaces', () => {
  const root = new Group(),
    door = new Group();
  const geometry = new BoxGeometry(),
    material = new MeshBasicMaterial();
  const slab = new Mesh(geometry, material);
  slab.scale.set(120, 1, 120);
  slab.position.set(0, -3, 0);
  door.name = 'sliding-panel';
  door.add(new Mesh(geometry, material));
  door.position.set(-3, 0, -3);
  root.add(slab, door);
  const ray = new Raycaster(
    new Vector3(-3, 2, -3),
    new Vector3(0, -1, 0),
    0,
    6,
  );
  const index = cameraIndex(root);
  expect(index.nearest(ray)).toBeCloseTo(1.5);
  door.position.x = 1;
  index.updateDoors();
  expect(index.nearest(ray)).toBeCloseTo(4.5);
  ray.far = 3;
  expect(index.nearest(ray)).toBeUndefined();
  ray.far = Infinity;
  expect(index.nearest(ray)).toBeCloseTo(4.5);
  geometry.dispose();
  material.dispose();
});

it('ignores meshes under hidden ancestor groups', () => {
  const root = new Group();
  const hiddenGroup = new Group();
  hiddenGroup.visible = false;
  const geometry = new BoxGeometry();
  const material = new MeshBasicMaterial();
  const blocker = new Mesh(geometry, material);
  blocker.position.set(0, 0, 0);
  hiddenGroup.add(blocker);
  root.add(hiddenGroup);
  const index = cameraIndex(root);
  const ray = new Raycaster(new Vector3(0, 2, 0), new Vector3(0, -1, 0), 0, 5);
  expect(index.nearest(ray)).toBeUndefined();
  hiddenGroup.visible = true;
  expect(index.nearest(ray)).toBeCloseTo(1.5);
  geometry.dispose();
  material.dispose();
});
