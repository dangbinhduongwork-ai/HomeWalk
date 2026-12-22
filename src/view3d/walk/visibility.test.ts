import { it, expect } from 'vitest';
import {
  Box3,
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PerspectiveCamera,
  Vector3,
} from 'three';
import sample from '../../../public/samples/nha-6x20-loi-vao-tang-2.json';
import { parseHouseFile } from '../../schema/house-file';
import { visibleInstances, WalkResolution } from './visibility';
import { behindWall, solidPanels } from './occlusion';
import {
  createWalkWorld,
  currentRoom,
  isSafePosition,
  livingEntrance,
} from './navigation';

const house = parseHouseFile(sample);
it('culls the grove in local space and restores all colours and transforms for shadows', () => {
  const group = new Group();
  group.position.set(15, 0, 7);
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 4);
  for (let i = 0; i < 4; i++) {
    mesh.setMatrixAt(i, new Matrix4().makeTranslation(0, 0, i * 4 - 6));
    mesh.setColorAt(i, new Color(i / 4, 0.4, 0.25));
  }
  const source = mesh.instanceMatrix.array.slice(),
    tints = mesh.instanceColor!.array.slice();
  group.add(mesh);
  const filter = visibleInstances(group);
  const view = new PerspectiveCamera(52, 1, 0.01, 20);
  view.position.copy(group.position);
  filter(view);
  expect(mesh.count).toBe(2);
  view.rotation.y = Math.PI;
  filter(view);
  expect(mesh.count).toBe(2);
  expect(mesh.instanceMatrix.array[14]).toBe(2);
  expect(mesh.instanceColor!.array[0]).toBe(0.5);
  const version = mesh.instanceMatrix.version;
  filter(view);
  expect(mesh.instanceMatrix.version).toBe(version);
  view.position.x += 10;
  filter(view);
  expect(mesh.visible).toBe(false);
  filter();
  expect(mesh.count).toBe(4);
  expect(mesh.visible).toBe(true);
  expect(mesh.instanceMatrix.array).toEqual(source);
  expect(mesh.instanceColor!.array).toEqual(tints);
  mesh.geometry.dispose();
  mesh.material.dispose();
  mesh.dispose();
});
it('lowers render scale only after sustained slow frames and recovers on idle and fast movement', () => {
  const quality = new WalkResolution();
  quality.sample(100, true);
  quality.sample(200, true);
  quality.sample(1800, true);
  expect(quality.scale).toBe(1);
  for (let i = 1; i <= 35; i++) quality.sample(1800 + i * 48, true);
  expect(quality.scale).toBe(0.7);
  expect(quality.sample(3500, false)).toBe(true);
  expect(quality.scale).toBe(1);
  for (let i = 0; i < 200; i++) quality.sample(4000 + i * 16, true);
  expect(quality.scale).toBe(1);
});
it('occludes only complete boxes, with sightlines preserved through doors, windows and glass', () => {
  const panels = solidPanels(house);
  const eye = new Vector3(5.15, 4.5, 3.6);
  const cube = (x: number, y: number, z: number) =>
    new Box3().setFromCenterAndSize(
      new Vector3(x, y, z),
      new Vector3(0.2, 0.2, 0.2),
    );
  expect(behindWall(cube(5.15, 4.4, 7), eye, panels)).toBe(false);
  expect(behindWall(cube(1, 4.5, 6), eye, panels)).toBe(true);
  expect(behindWall(cube(1, 4.5, 4.5), eye, panels)).toBe(false);
  expect(behindWall(cube(8, 4.6, 6.7), new Vector3(5, 4.6, 6.7), panels)).toBe(
    false,
  );
  expect(behindWall(cube(5, 3.68, 23), new Vector3(5, 3.52, 19), panels)).toBe(
    false,
  );
  const backwards = solidPanels({
    ...house,
    walls: house.walls.map((w) => ({ ...w, start: w.end, end: w.start })),
    openings: [],
  });
  expect(behindWall(cube(5.15, 4.4, 7), eye, backwards)).toBe(true);
});
it('frames the living room from a walkable doorway and skips the shortcut when blocked', () => {
  const world = createWalkWorld(house);
  const room = house.rooms.find((r) => r.id === 't2-khach')!;
  const view = livingEntrance(world, room)!;
  expect(isSafePosition(world, view.position)).toBe(true);
  expect(currentRoom(world, view.position)).toBe(room);
  expect(view.position.point[1]).toBeLessThan(1);
  expect(Math.cos(view.yaw)).toBeLessThan(-0.7);
  const sofa = house.furniture.find((f) => f.kind === 'sofa')!;
  const blocked = createWalkWorld({
    ...house,
    furniture: [
      ...house.furniture,
      { ...sofa, id: 'obstacle', position: view.position.point },
    ],
  });
  expect(livingEntrance(blocked, room)).toBeUndefined();
});
