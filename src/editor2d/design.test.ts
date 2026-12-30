import { describe, expect, it } from 'vitest';
import { Box3, Raycaster, Vector3 } from 'three';
import {
  parseHouseFile,
  houseFileSchema,
  type Stair,
} from '../schema/house-file';
import { landscapeOptions, sunlight } from '../schema/landscape';
import { HouseStore } from './house-store';
import {
  attachFurniture,
  furnitureGroup,
  groupFurniture,
  newFurniture,
  pasteFurniture,
  rotateFurniture,
  selectedIds,
} from './edits';
import { kitchenLayout, kitchenSets } from './kitchen';
import { furnitureFootprint } from '../schema/furniture';
import { stairGeometryData } from '../schema/model-geometry';
import { railPaths } from '../view3d/railing';
import { stairSolids, stairTravel } from '../schema/stair-layout';
import { planting } from '../view3d/landscape';
import { HouseScene } from '../view3d/house-scene';
import { furnitureBarriers, isBlocked } from '../view3d/walk/collision';

const empty = new HouseStore().house;
const level = empty.levels[0]!.id;
const stair: Stair = {
  id: 's',
  levelId: level,
  toLevelId: empty.levels[1]!.id,
  position: [0, 0],
  rotationDeg: 0,
  width: 2.2,
  length: 3.6,
  steps: 21,
  railHeight: 0.93,
  railing: 'wood',
  treadThickness: 0.065,
};

describe('Modular designs', () => {
  it.each(kitchenSets)(
    'creates a distinct, reversible group for $label',
    ({ kind }) => {
      const pieces = kitchenLayout(empty, level, kind, [2, 5]);
      const { house, selection } = pasteFurniture(empty, level, pieces, 0)!;
      expect(new Set(selectedIds(selection)).size).toBe(pieces.length);
      expect(house.furniture.map((i) => i.kind)).toEqual(
        expect.arrayContaining([
          'fridge',
          'hood',
          'cooktop',
          'kitchen-counter',
          'wall-cabinet',
        ]),
      );
      const rotated = rotateFurniture(house, selection, 90);
      const restored = rotateFurniture(rotated, selection, -90);
      house.furniture.forEach((item, i) =>
        item.position.forEach((v, j) =>
          expect(restored.furniture[i]!.position[j]).toBeCloseTo(v, 8),
        ),
      );
      const copied = pasteFurniture(rotated, level, rotated.furniture, 0.5)!;
      const loaded = parseHouseFile(JSON.parse(JSON.stringify(copied.house)));
      const originals = furnitureGroup(loaded, loaded.furniture[0]!);
      const copies = furnitureGroup(loaded, loaded.furniture.at(-1)!);
      expect(originals).toHaveLength(pieces.length);
      expect(copies).toHaveLength(pieces.length);
      expect(copies[0]?.groupId).not.toBe(originals[0]?.groupId);
      const split = groupFurniture(loaded, copied.selection, true);
      expect(split.furniture.at(-1)?.groupId).toBeUndefined();
      expect(
        groupFurniture(split, copied.selection).furniture.at(-1)?.groupId,
      ).toBeTruthy();
      const store = new HouseStore();
      expect(store.commit(loaded)).toBe(true);
      expect(store.undo()).toBe(true);
      expect(store.house.furniture).toHaveLength(0);
      expect(store.redo()).toBe(true);
      expect(store.house).toEqual(loaded);
    },
  );
  it('matches the dimensions of a rotated U layout and aligns the extractor with the hob', () => {
    const items = kitchenLayout(empty, level, 'set-u', [0, 0], {
      width: 4.5,
      wing: 2.1,
      height: 0.94,
      rotation: 90,
    });
    const points = items.flatMap(furnitureFootprint);
    const axis = (i: 0 | 1) =>
      Math.max(...points.map((p) => p[i])) -
      Math.min(...points.map((p) => p[i]));
    expect(axis(1)).toBeCloseTo(4.5, 3);
    expect(axis(0)).toBeCloseTo(2.72, 3);
    const hood = items.find((i) => i.kind === 'hood')!,
      hob = items.find((i) => i.kind === 'cooktop')!;
    expect(hood.elevation).toBeCloseTo(1.68);
    expect(hob.size[2]).toBeCloseTo(0.94);
    expect(hood.position[1]).toBe(hob.position[1]);
  });
  it('stacks components and joins a rotated side without changing the source', () => {
    const block = {
      ...newFurniture(empty, level, 'block', [1, 2]),
      rotationDeg: 90,
      elevation: 0.8,
    };
    const h = { ...empty, furniture: [block] };
    expect(
      attachFurniture(h, block, 'above')?.house.furniture[1]?.elevation,
    ).toBeCloseTo(1.2);
    expect(
      attachFurniture(h, block, 'next')?.house.furniture[1]?.position,
    ).toEqual([1, 2.6]);
    expect(h.furniture).toHaveLength(1);
  });
  it('walks under high shelves while a lower cupboard blocks the same path', () => {
    const blocked = (elevation: number) =>
      isBlocked(
        [0, 0],
        0,
        furnitureBarriers({
          ...empty,
          furniture: [
            {
              ...newFurniture(empty, level, 'wall-cabinet', [0, 0]),
              elevation,
            },
          ],
        }),
      );
    expect(blocked(2.1)).toBe(false);
    expect(blocked(1.55)).toBe(true);
  });
  it('limits isolated bounds and ray picking to visible objects and follows edits', () => {
    const item = newFurniture(empty, level, 'block', [0, 0]);
    const other = {
      ...item,
      id: 'other',
      position: [10, 0] as [number, number],
    };
    const house = { ...empty, furniture: [item, other] };
    const scene = new HouseScene(house);
    const pick = (x: number) =>
      scene.pick(new Raycaster(new Vector3(x, 5, 0), new Vector3(0, -1, 0)));
    scene.showThrough(level, true, new Set(['furniture:' + item.id]));
    expect(scene.bounds().max.x).toBeCloseTo(0.3);
    expect(pick(0)).toEqual({ kind: 'furniture', id: item.id });
    expect(pick(10)).toBeUndefined();
    scene.update({
      ...house,
      furniture: [{ ...item, finish: 'metal', elevation: 2 }, other],
    });
    expect(scene.bounds().min.y).toBeCloseTo(2);
    scene.showThrough(level);
    expect(pick(10)?.id).toBe('other');
    scene.dispose();
  });
});
describe('Stair detailing', () => {
  it.each(['l-shape', 'u-shape'] as const)(
    'mirrors the %s landing, outlines, handrail and entry together',
    (style) => {
      const options = {
        ...stair,
        style,
        landing: 0.85,
        gap: 0.15,
        flightSteps: 8,
      };
      const reflected = { ...options, mirrored: true };
      const original = stairGeometryData(options, 3.4),
        mirror = stairGeometryData(reflected, 3.4);
      expect(mirror.boxes).toHaveLength(21);
      expect(mirror.boxes[8]?.depth).toBeCloseTo(0.85);
      expect(mirror.arrows[0]?.[0]?.[0]).toBeCloseTo(
        -original.arrows[0]![0]![0],
      );
      const travel = stairTravel(reflected, 3.4);
      for (const first of [true, false])
        expect(
          travel.atGate(travel.local(travel.landing(first, 0.55)), first),
        ).toBe(true);
      const rail = railPaths(reflected, 3.4)[0]!;
      expect(rail[0]!.x).toBeGreaterThan(0);
      expect(rail.at(-1)!.y).toBeCloseTo(3.4);
      for (const b of stairSolids(reflected, 3.4))
        expect(b.top - b.bottom).toBeCloseTo(0.065);
    },
  );
  it('uses the custom angular span and reverses the spiral elevation', () => {
    const curved = { ...stair, style: 'spiral' as const, sweep: 240 };
    const wedges = stairGeometryData(curved, -3.4).spiral!.wedges;
    expect(wedges).toHaveLength(21);
    expect(wedges[0]!.top).toBeCloseTo(3.4);
    expect(wedges.at(-1)!.endAngle - wedges[0]!.startAngle).toBeCloseTo(
      (Math.PI * 4) / 3,
    );
    expect(railPaths(curved, 0)).toEqual([]);
  });
  it('rejects invalid dimensions and excessive detail at the JSON boundary', () => {
    for (const settings of [
      { steps: 3 },
      { steps: 5.1 },
      { steps: 65 },
      { landing: 3.6 },
      { gap: 2.2 },
      { flightSteps: 19 },
      { treadThickness: 0 },
      { railHeight: 0 },
      { sweep: 370 },
    ])
      expect(
        houseFileSchema.safeParse({
          ...empty,
          stairs: [{ ...stair, style: 'u-shape', ...settings }],
        }).success,
      ).toBe(false);
    for (const fields of [
      { elevation: -1 },
      { sections: 13 },
      { topThickness: 2 },
    ]) {
      expect(
        houseFileSchema.safeParse({
          ...empty,
          furniture: [
            { ...newFurniture(empty, level, 'island', [0, 0]), ...fields },
          ],
        }).success,
      ).toBe(false);
    }
  });
});
describe('Outdoor settings', () => {
  it('rotates north and the sun together and preserves custom paved yards', () => {
    const meta = { ...empty.meta, groundColor: '#333333', northAngleDeg: 90 };
    expect(landscapeOptions(meta).lawn).toBe(false);
    const sun = new Vector3(
      ...sunlight({
        ...meta,
        landscape: { lawn: true, trees: 0, sunAzimuth: 90, sunElevation: 30 },
      }),
    );
    expect(sun.length()).toBeCloseTo(1);
    expect(sun.y).toBeCloseTo(0.5);
    expect(sun.x).toBeLessThan(0);
    expect(sun.z).toBeCloseTo(0);
    expect(
      houseFileSchema.safeParse({
        ...empty,
        meta: { ...meta, landscape: { ...landscapeOptions(meta), trees: 37 } },
      }).success,
    ).toBe(false);
  });
  it('places deterministic trees beyond all sides and honours a count of zero', () => {
    expect(planting(5, 20, 0)).toEqual([]);
    const trees = planting(5, 20, 36);
    expect(trees).toEqual(planting(5, 20, 36));
    for (const tree of trees)
      expect(
        Math.abs(tree.x) > 2.5 + tree.size / 2 ||
          Math.abs(tree.z) > 10 + tree.size / 2,
      ).toBe(true);
  });
  it('scales the planted crown to the chosen height', () => {
    const tree = newFurniture(empty, level, 'tree', [0, 0]);
    const scene = new HouseScene({ ...empty, furniture: [tree] });
    const size = new Box3().setFromObject(scene.model).getSize(new Vector3());
    expect(size.toArray()).toEqual([
      expect.closeTo(3),
      expect.closeTo(4.8),
      expect.closeTo(3),
    ]);
    scene.dispose();
  });
});
