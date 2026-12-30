import { Box3, Mesh, Raycaster, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import sample from '../../public/samples/nha-ong-5x20.json';
import { HouseStore } from '../editor2d/house-store';
import { parseHouseFile, type HouseFile } from '../schema/house-file';
import { HouseScene } from './house-scene';

it('picks the visible room or wall and restores the wall finish when selection changes', () => {
  const house = parseHouseFile(sample);
  const model = new HouseScene(house);
  const wallRay = new Raycaster(new Vector3(0.5, 1, -1), new Vector3(0, 0, 1));
  const wall = model.pick(wallRay);
  expect(wall).toEqual({ kind: 'walls', id: 't1-mat-tien' });
  const facade = model.scene.getObjectByName('wall:t1-mat-tien')?.children[0];
  expect(facade).toBeInstanceOf(Mesh);
  if (!(facade instanceof Mesh)) return;
  const original = facade.material;
  const frame =
    model.scene.getObjectByName('opening:cua-chinh')?.children[0]?.children[0];
  expect(frame).toBeInstanceOf(Mesh);
  expect(model.setSelection(house, wall)).toBe(true);
  expect(facade.material).not.toBe(original);
  if (frame instanceof Mesh) expect(frame.material).toBe(facade.material);

  model.showThrough('tang-1', true);
  const room = model.pick(
    new Raycaster(new Vector3(2.5, 8, 3), new Vector3(0, -1, 0)),
  );
  expect(room).toEqual({ kind: 'rooms', id: 'khach' });
  expect(model.setSelection(house, room)).toBe(true);
  expect(facade.material).toBe(original);
  model.dispose();
});

it('renders the sample facade openings and connects the stairs through the slab and ceiling', () => {
  const model = new HouseScene(parseHouseFile(sample));
  const hit = (name: string, at: Vector3, direction: Vector3) => {
    const part = model.scene.getObjectByName(name);
    expect(part).toBeDefined();
    return part && new Raycaster(at, direction).intersectObject(part, true)[0];
  };
  model.scene.updateMatrixWorld(true);
  const forward = new Vector3(0, 0, 1);
  expect(
    hit('wall:t1-mat-tien', new Vector3(2.5, 1, -1), forward),
  ).toBeUndefined();
  expect(
    hit('wall:t1-mat-tien', new Vector3(0.5, 1, -1), forward),
  ).toBeDefined();
  expect(
    hit('wall:t2-mat-tien', new Vector3(2.5, 4.8, -1), forward),
  ).toBeUndefined();
  const pane = hit(
    'opening:cua-so-ngu-2',
    new Vector3(2.5, 4.8, -1),
    forward,
  )?.object;
  expect(pane).toBeInstanceOf(Mesh);
  if (pane instanceof Mesh && !Array.isArray(pane.material))
    expect(pane.material.transparent).toBe(true);
  expect(
    hit('slab-edge:t2-mat-tien', new Vector3(0.5, 3.3, -1), forward)?.point.z,
  ).toBeCloseTo(0);
  const down = new Vector3(0, -1, 0);
  expect(hit('floor:sanh-t2', new Vector3(0.95, 4, 14), down)).toBeUndefined();
  expect(
    hit('floor:sanh-t2', new Vector3(2, 4, 14), down)?.point.y,
  ).toBeCloseTo(3.4);
  expect(
    hit('stair:cau-thang-chinh', new Vector3(0.95, 4, 15.75), down)?.point.y,
  ).toBeCloseTo(3.4);
  model.showThrough('tang-1');
  expect(model.scene.getObjectByName('Tầng 2')?.visible).toBe(false);
  // The sample stair reaches the next floor, with a 90 cm handrail above it.
  const top = model.bounds().max.y;
  expect(top).toBeGreaterThanOrEqual(3.4 + 0.9 - 1e-5);
  expect(top).toBeLessThanOrEqual(3.4 + 0.9 + 0.032);
  const plain = parseHouseFile(sample);
  for (const stair of plain.stairs) delete stair.railing;
  model.update(plain);
  expect(model.bounds().max.y).toBeCloseTo(3.4);
  model.dispose();
});

it('retains unaffected meshes across store edits and disposes replaced and remaining resources', () => {
  const store = new HouseStore();
  expect(store.commit(sample)).toBe(true);
  const model = new HouseScene(store.house);
  store.subscribe(() => model.update(store.house));
  const facade = model.scene.getObjectByName('wall:t1-mat-tien')?.children[0];
  const otherWall = model.scene.getObjectByName('wall:t1-mat-sau')?.children[0];
  const floor = model.scene.getObjectByName('floor:khach')?.children[0];
  const frame = model.scene.getObjectByName('opening:cua-chinh');
  expect(facade).toBeInstanceOf(Mesh);
  expect(otherWall).toBeInstanceOf(Mesh);
  expect(frame).toBeDefined();
  if (!(facade instanceof Mesh) || !(otherWall instanceof Mesh)) return;
  const disposed = vi.fn();
  const otherDisposed = vi.fn();
  const materialDisposed = vi.fn();
  facade.geometry.addEventListener('dispose', disposed);
  otherWall.geometry.addEventListener('dispose', otherDisposed);
  expect(Array.isArray(otherWall.material)).toBe(false);
  if (!Array.isArray(otherWall.material))
    otherWall.material.addEventListener('dispose', materialDisposed);

  expect(model.update(parseHouseFile(sample))).toBe(false);
  expect(
    store.commit({
      ...store.house,
      openings: store.house.openings.map((opening) =>
        opening.id === 'cua-chinh' ? { ...opening, width: 1.4 } : opening,
      ),
    }),
  ).toBe(true);
  expect(model.scene.getObjectByName('wall:t1-mat-tien')?.children[0]).not.toBe(
    facade,
  );
  expect(model.scene.getObjectByName('opening:cua-chinh')).not.toBe(frame);
  expect(model.scene.getObjectByName('wall:t1-mat-sau')?.children[0]).toBe(
    otherWall,
  );
  expect(model.scene.getObjectByName('floor:khach')?.children[0]).toBe(floor);
  expect(disposed).toHaveBeenCalledOnce();
  expect(otherDisposed).not.toHaveBeenCalled();
  expect(materialDisposed).not.toHaveBeenCalled();

  model.dispose();
  expect(otherDisposed).toHaveBeenCalledOnce();
  expect(materialDisposed).toHaveBeenCalledOnce();
});

it('applies, updates, and disposes custom wall, room, and stair colors', () => {
  const base = parseHouseFile(sample);
  const colored = {
    ...base,
    walls: base.walls.map((wall) =>
      wall.id === 't1-mat-tien' ? { ...wall, color: '#112233' } : wall,
    ),
    rooms: base.rooms.map((room) =>
      room.id === 'khach'
        ? { ...room, floorColor: '#445566', ceilingColor: '#778899' }
        : room,
    ),
    stairs: base.stairs.map((stair) =>
      stair.id === 'cau-thang-chinh' ? { ...stair, color: '#aabbcc' } : stair,
    ),
  };
  const model = new HouseScene(colored);
  const wallMesh = model.scene.getObjectByName('wall:t1-mat-tien')?.children[0];
  const floorMesh = model.scene.getObjectByName('floor:khach')?.children[0];
  const ceilingMesh = model.scene.getObjectByName('ceiling:khach')?.children[0];
  const stairMesh = model.scene.getObjectByName('stair:cau-thang-chinh')
    ?.children[0];
  expect(wallMesh).toBeInstanceOf(Mesh);
  expect(floorMesh).toBeInstanceOf(Mesh);
  expect(ceilingMesh).toBeInstanceOf(Mesh);
  expect(stairMesh).toBeInstanceOf(Mesh);
  if (
    !(wallMesh instanceof Mesh) ||
    !(floorMesh instanceof Mesh) ||
    !(ceilingMesh instanceof Mesh) ||
    !(stairMesh instanceof Mesh) ||
    Array.isArray(wallMesh.material) ||
    Array.isArray(floorMesh.material) ||
    Array.isArray(ceilingMesh.material) ||
    Array.isArray(stairMesh.material)
  )
    return;

  const customWallMaterial = wallMesh.material;
  const customWallDisposed = vi.fn();
  customWallMaterial.addEventListener('dispose', customWallDisposed);
  expect(wallMesh.material.color.getHexString()).toBe('112233');
  expect(floorMesh.material.color.getHexString()).toBe('445566');
  expect(ceilingMesh.material.color.getHexString()).toBe('778899');
  expect(stairMesh.material.color.getHexString()).toBe('aabbcc');

  // Update stair color in place without rebuilding geometry.
  const stairGeometry = stairMesh.geometry;
  const updated = {
    ...colored,
    stairs: colored.stairs.map((stair) => ({ ...stair, color: '#ddeeff' })),
  };
  expect(model.update(updated)).toBe(true);
  expect(stairMesh.geometry).toBe(stairGeometry);
  expect(stairMesh.material.color.getHexString()).toBe('ddeeff');

  model.dispose();
  expect(customWallDisposed).toHaveBeenCalledOnce();
});

it('builds all stair styles, non-blocking wall AO seams, furniture, and an exact 1.65 m person', () => {
  const base = parseHouseFile(sample);
  const rich = {
    ...base,
    stairs: [
      ...base.stairs,
      {
        id: 'stair-l',
        levelId: 'tang-1',
        toLevelId: 'tang-2',
        position: [2, 4] as [number, number],
        rotationDeg: 0,
        width: 2.2,
        length: 2.4,
        style: 'l-shape' as const,
      },
      {
        id: 'stair-u',
        levelId: 'tang-1',
        toLevelId: 'tang-2',
        position: [2, 8] as [number, number],
        rotationDeg: 0,
        width: 2.2,
        length: 3.2,
        style: 'u-shape' as const,
      },
      {
        id: 'stair-spiral',
        levelId: 'tang-1',
        toLevelId: 'tang-2',
        position: [2, 12] as [number, number],
        rotationDeg: 0,
        width: 1.8,
        length: 1.8,
        style: 'spiral' as const,
      },
    ],
    furniture: [
      ...base.furniture,
      {
        id: 'person-1',
        levelId: 'tang-1',
        kind: 'person',
        position: [2.5, 2.5] as [number, number],
        rotationDeg: 0,
        size: [0.48, 0.32, 1.65] as [number, number, number],
        color: '#2b7a78',
      },
    ],
  };

  const model = new HouseScene(rich);
  for (const id of ['stair-l', 'stair-u', 'stair-spiral']) {
    const stairObj = model.scene.getObjectByName(`stair:${id}`);
    expect(stairObj).toBeDefined();
    expect(stairObj?.children[0]).toBeInstanceOf(Mesh);
  }

  const ao = model.scene.getObjectByName('wall-ao:t1-mat-tien');
  expect(ao).toBeDefined();
  expect(ao?.children[0]?.children).toHaveLength(1);

  // AO seams must not interfere with wall picking.
  const wallRay = new Raycaster(new Vector3(0.5, 1, -1), new Vector3(0, 0, 1));
  expect(model.pick(wallRay)).toEqual({ kind: 'walls', id: 't1-mat-tien' });

  const personObj = model.scene.getObjectByName('furniture:person-1');
  expect(personObj).toBeDefined();
  model.scene.updateMatrixWorld(true);
  if (personObj) {
    const personBox = new Box3().setFromObject(personObj);
    expect(personBox.min.y).toBeCloseTo(0, 3);
    expect(personBox.max.y - personBox.min.y).toBeCloseTo(1.65, 2);
  }

  model.dispose();
});

it('shows and picks the finished ceiling beneath a coplanar upper slab', () => {
  const model = new HouseScene(parseHouseFile(sample));
  const ceiling = model.scene.getObjectByName('ceiling:khach')?.children[0];
  const upper = model.scene.getObjectByName('floor:ngu-2')?.children[0];
  expect(ceiling).toMatchObject({
    material: { polygonOffset: true, polygonOffsetUnits: -2 },
  });
  expect(upper).toMatchObject({ material: { polygonOffset: false } });
  expect(
    model.pick(new Raycaster(new Vector3(2.5, 1.6, 2.5), new Vector3(0, 1, 0))),
  ).toEqual({ kind: 'rooms', id: 'khach' });
  expect(
    model.pick(
      new Raycaster(new Vector3(2.5, 4.5, 2.5), new Vector3(0, -1, 0)),
    ),
  ).toEqual({ kind: 'rooms', id: 'ngu-2' });
  model.dispose();
});

it('normalizes mixed-case furniture kinds and omits ceiling AO on half-height walls', () => {
  const simpleHouse: HouseFile = {
    version: 1,
    meta: { name: 'AO test', northAngleDeg: 90 },
    levels: [
      { id: 'l1', name: 'T1', elevation: 0, height: 3, floorThickness: 0.2 },
    ],
    walls: [
      {
        id: 'parapet',
        levelId: 'l1',
        start: [0, 0],
        end: [4, 0],
        thickness: 0.2,
        height: 1.0,
        material: 'gach',
      },
    ],
    openings: [],
    rooms: [],
    stairs: [],
    furniture: [
      {
        id: 'upper-fridge',
        levelId: 'l1',
        kind: ' Fridge ',
        position: [1, 1],
        rotationDeg: 0,
        size: [0.78, 0.72, 1.85],
      },
    ],
  };
  const model = new HouseScene(simpleHouse);
  const fullModel = new HouseScene({
    ...simpleHouse,
    walls: [{ ...simpleHouse.walls[0]!, height: 3 }],
  });
  const vertexCount = (scene: HouseScene) => {
    let count = 0;
    scene.scene.getObjectByName('wall-ao:parapet')?.traverse((node) => {
      if (node instanceof Mesh)
        count += node.geometry.getAttribute('position').count;
    });
    return count;
  };
  // Full wall has 2 floor + 2 ceiling AO quads (16 vertices); parapet has only 2 floor quads (8 vertices).
  expect(vertexCount(fullModel)).toBe(16);
  expect(vertexCount(model)).toBe(8);
  fullModel.dispose();
  const fridge = model.scene.getObjectByName('furniture:upper-fridge');
  expect(fridge).toBeDefined();
  model.dispose();
});
