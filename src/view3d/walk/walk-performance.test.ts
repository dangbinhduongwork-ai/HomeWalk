import { Matrix4, Vector3, PerspectiveCamera } from 'three';
import { snapToEdge } from './edge-snap';
import { expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Scene } from 'three';
import sample from '../../../public/samples/nha-6x20-loi-vao-tang-2.json';
import { parseHouseFile, type Point2D } from '../../schema/house-file';
import {
  createWalkWorld,
  kitchenEntrance,
  landingView,
  movePlayer,
  isSafePosition,
} from './navigation';
import { barrierIndex, isBlocked, type Barrier } from './collision';
import { createWalkBatches } from './static-batches';

it('keeps the player on a raised balcony even if its back railing is removed', () => {
  const house = parseHouseFile({
    ...sample,
    walls: sample.walls.filter((w) => w.id !== 't2-lan-can-sau'),
  });
  expect(house.walls.length).toBe(sample.walls.length - 1);
  const world = createWalkWorld(house);
  const start = { point: [5.3, 18.7] as Point2D, feet: 3, levelId: 'tang-2' };
  expect(isSafePosition(world, start)).toBe(true);
  const moved = movePlayer(world, start, [0, 3]);
  expect(moved.point[1]).toBeGreaterThan(19.4);
  expect(moved.point[1]).toBeLessThanOrEqual(19.8);
  expect(isSafePosition(world, { ...start, point: [5.3, 21] })).toBe(false);
});
it('matches full collision checks across negative cells, long walls and cell boundaries', () => {
  const barriers: Barrier[] = [
    { start: [-1, -1], end: [1, 1], halfThickness: 0.03, bottom: 0, top: 2 },
    { start: [-1e6, 2], end: [1e6, 2], halfThickness: 0.05, bottom: 0, top: 2 },
    { start: [2, 0], end: [2, 0], halfThickness: 0.02, bottom: 0, top: 2 },
  ];
  const nearby = barrierIndex(barriers);
  for (let i = -30; i <= 30; i++)
    for (let j = -10; j <= 15; j++) {
      const p: Point2D = [i / 10, j / 5];
      expect(isBlocked(p, 0, nearby(p))).toBe(isBlocked(p, 0, barriers));
    }
});
it('keeps movable glass and sliding panels independent and restores pickable geometry after drawing', () => {
  const scene = new Scene(),
    root = new Group(),
    sliding = new Group();
  sliding.name = 'sliding-panel';
  const geo = new BoxGeometry(),
    mat = new MeshBasicMaterial(),
    a = new Mesh(geo, mat),
    b = a.clone(),
    moving = a.clone(),
    glass = new Mesh(geo, new MeshBasicMaterial({ transparent: true }));
  sliding.add(moving);
  root.add(a, b, sliding, glass);
  scene.add(root);
  const batch = createWalkBatches(root);
  expect(() =>
    batch.draw(scene, () => {
      expect([a.visible, b.visible, moving.visible, glass.visible]).toEqual([
        false,
        false,
        true,
        true,
      ]);
      throw new Error('frame interrupted');
    }),
  ).toThrow('frame interrupted');
  expect(a.visible && b.visible).toBe(true);
  expect(scene.children).toEqual([root]);
  batch.dispose();
});

it('preserves the ordering of transparent contact shadows around glass on High', () => {
  const root = new Group(),
    scene = new Scene();
  const geo = new BoxGeometry(),
    contact = new MeshBasicMaterial({ name: 'wall-crease', transparent: true });
  const a = new Mesh(geo, contact),
    b = a.clone();
  root.add(a, b);
  scene.add(root);
  for (const compact of [false, true]) {
    const batches = createWalkBatches(root, undefined, compact);
    batches.draw(scene, () =>
      expect([a.visible, b.visible]).toEqual([!compact, !compact]),
    );
    expect(a.visible && b.visible).toBe(true);
    batches.dispose();
  }
  geo.dispose();
  contact.dispose();
});

it('restores hidden room geometry for the next shadow pass, even after an interrupted frame', () => {
  const scene = new Scene(),
    root = new Group();
  const mesh = new Mesh(
    new BoxGeometry(0.1, 0.1, 0.1),
    new MeshBasicMaterial(),
  );
  mesh.position.set(2, 1.5, 6.7);
  mesh.castShadow = true;
  root.add(mesh);
  scene.add(root);
  const camera = new PerspectiveCamera(65, 2, 0.055, 100);
  camera.position.set(2, 4.5, 6.7);
  camera.lookAt(mesh.position);
  const batches = createWalkBatches(root, parseHouseFile(sample));
  expect(() =>
    batches.draw(
      scene,
      () => {
        expect(mesh.visible).toBe(false);
        throw new Error('interrupted');
      },
      camera,
    ),
  ).toThrow('interrupted');
  batches.draw(scene, () => expect(mesh.visible).toBe(true));
  expect(mesh.visible).toBe(true);
  batches.dispose();
  mesh.geometry.dispose();
  mesh.material.dispose();
});

it('finds usable inspection views on the turning landing and at the kitchen entrance', () => {
  const world = createWalkWorld(parseHouseFile(sample));
  const stairs = world.stairs.find((f) => f.stair.id === 'thang-chu-u')!;
  const middle = landingView(world, stairs)!;
  expect(middle.position.feet).toBeGreaterThan(1);
  expect(middle.position.feet).toBeLessThan(2);
  expect(isSafePosition(world, middle.position)).toBe(true);
  const kitchen = kitchenEntrance(
    world,
    world.house.rooms.find((r) => r.id === 't1-bep')!,
  )!;
  expect(isSafePosition(world, kitchen.position)).toBe(true);
});

it('snaps to translated corners and edges but ignores triangle diagonals', () => {
  const geometry = new BoxGeometry(2, 2, 2),
    transform = new Matrix4().makeTranslation(2, 3, 4);
  const snap = (x: number, y: number) =>
    snapToEdge(geometry, transform, new Vector3(x, y, 5), 0.05);
  expect(snap(1.01, 2.01).toArray()).toEqual([1, 2, 5]);
  expect(snap(2.98, 3).toArray()).toEqual([3, 3, 5]);
  expect(snap(1.99, 3).toArray()).toEqual([1.99, 3, 5]);
});
