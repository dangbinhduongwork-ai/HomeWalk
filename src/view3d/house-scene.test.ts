import { Mesh, Raycaster, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import sample from '../../public/samples/nha-ong-5x20.json';
import { HouseStore } from '../editor2d/house-store';
import { parseHouseFile } from '../schema/house-file';
import { HouseScene } from './house-scene';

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
