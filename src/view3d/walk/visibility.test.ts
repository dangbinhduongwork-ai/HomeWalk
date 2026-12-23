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
import {
  spatialCells,
  treeLevels,
  visibleInstances,
  WalkResolution,
} from './visibility';
import { behindWall, solidPanels } from './occlusion';
import {
  createWalkWorld,
  currentRoom,
  isSafePosition,
  livingEntrance,
} from './navigation';

const house = parseHouseFile(sample);
it('groups occupied cells including negative coordinates and exact boundaries', () => {
  expect(
    spatialCells(
      [-8, -0.01, 0, 7.9, 8],
      8,
      (x) => x,
      () => 0,
    ),
  ).toEqual([[-8, -0.01], [0, 7.9], [8]]);
});
it('culls immutable cells for both camera directions and retains offscreen shadow casters', () => {
  const group = new Group();
  group.position.set(15, 0, 7);
  const mat = new MeshBasicMaterial(),
    geometry = new BoxGeometry();
  const cells = [-26, -14, -6, 5].map((z) => {
    const mesh = new InstancedMesh(geometry, mat, 2);
    for (let i = 0; i < 2; i++) {
      mesh.setMatrixAt(i, new Matrix4().makeTranslation(i, 0, z));
      mesh.setColorAt(i, new Color(0.15 * i, 0.4, 0.25));
    }
    group.add(mesh);
    return mesh;
  });
  const tree = cells[0]!,
    grass = cells[1]!,
    close = cells[2]!,
    behind = cells[3]!;
  tree.castShadow = behind.castShadow = true;
  const far = new BoxGeometry();
  treeLevels.set(tree, { near: geometry, far });
  grass.name = 'grass-clumps';
  const snapshot = () =>
    cells.map((m) => [
      m.count,
      ...m.instanceMatrix.array,
      ...m.instanceColor!.array,
      m.instanceMatrix.version,
      m.instanceColor!.version,
    ]);
  const before = snapshot();
  const filter = visibleInstances(group),
    camera = new PerspectiveCamera(52, 1, 0.01, 50);
  camera.position.copy(group.position);
  filter(camera);
  expect(cells.map((m) => m.visible)).toEqual([true, true, true, false]);
  expect(tree.geometry).toBe(far);
  expect(close.renderOrder).toBeLessThan(grass.renderOrder);
  filter(camera, 12);
  expect(grass.visible).toBe(false);
  camera.position.z -= 3;
  filter(camera);
  expect(tree.geometry).toBe(geometry);
  camera.rotation.y = Math.PI;
  filter(camera);
  expect(cells.map((m) => m.visible)).toEqual([false, false, false, true]);
  filter(camera, 18, true);
  expect(cells.map((m) => m.visible)).toEqual([true, false, false, true]);
  expect(snapshot()).toEqual(before);
  cells.forEach((m) => m.dispose());
  mat.dispose();
  geometry.dispose();
  far.dispose();
});
it('waits two slow windows, reduces pixels then grass then pixels, and backs off after a failed recovery', () => {
  const q = new WalkResolution();
  let t = 100;
  q.sample(t, true);
  const move = (n: number, ms = 42) => {
    for (let i = 0; i < n; i++) q.sample((t += ms), true);
  };
  move(10);
  expect(q.scale).toBe(1);
  move(10);
  expect(q.scale).toBe(0.84);
  expect(q.range).toBe(18);
  move(20);
  expect(q.scale).toBe(0.84);
  expect(q.range).toBeLessThan(18);
  move(20);
  expect(q.scale).toBe(0.7);
  expect(q.range).toBeCloseTo(12, 1);
  expect(q.sample((t += 1000), false)).toBe(true);
  expect(q.scale).toBe(1);
  move(136, 16);
  expect(q.scale).toBe(0.84);
  move(20);
  expect(q.scale).toBe(0.7);
  move(150, 16);
  expect(q.scale).toBe(0.7);
  move(660, 16);
  expect(q.scale).toBe(1);
  expect(q.range).toBeCloseTo(18);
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
