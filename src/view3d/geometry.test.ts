import { FrontSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { roomArea } from '../schema/geometry';
import type { Point2D } from '../schema/house-file';
import { stairFootprint, stairSteps, subtractFootprint } from './geometry';
import { horizontalGeometry } from './meshes';

it('fits equally sized stair treads to the rise and run in both directions', () => {
  const up = stairSteps(3.4, 3.6);
  const down = stairSteps(-3.4, 3.6);
  expect(up).toHaveLength(19);
  expect(up[0]?.height).toBeCloseTo(3.4 / 19);
  expect(up.at(-1)?.height).toBeCloseTo(3.4);
  expect(down.map(({ height }) => height)).toEqual(
    up.map(({ height }) => height).reverse(),
  );
  expect(up.reduce((total, step) => total + step.depth, 0)).toBeCloseTo(3.6);
  expect(stairSteps(0, 3.6)).toEqual([]);
  expect(stairSteps(2, 0)).toEqual([]);
});

it('rotates the centered stair footprint using the plan angle convention', () => {
  const footprint = stairFootprint({
    id: 'stairs',
    levelId: 'a',
    toLevelId: 'b',
    position: [5, 10],
    rotationDeg: 90,
    width: 2,
    length: 4,
  });
  expect(footprint).toEqual([
    [7, 9],
    [7, 11],
    [3, 11],
    [3, 9],
  ]);
});

it('subtracts a cutout that crosses a room boundary and ignores an edge contact', () => {
  const polygon: Point2D[] = [
    [0, 0],
    [4, 0],
    [4, 3],
    [0, 3],
  ];
  const overlap: Point2D[] = [
    [2, 1],
    [5, 1],
    [5, 2],
    [2, 2],
  ];
  const contact: Point2D[] = [
    [4 - 1e-10, 1],
    [5, 1],
    [5, 2],
    [4 - 1e-10, 2],
  ];
  const area = (parts: Point2D[][]) =>
    parts.reduce((sum, polygon) => sum + roomArea({ polygon }), 0);
  expect(area(subtractFootprint(polygon, overlap))).toBeCloseTo(10);
  expect(area(subtractFootprint(polygon, contact))).toBeCloseTo(12);
});

it('keeps a concave slab and its stairwell open and faces the ceiling downward', () => {
  const polygon: Point2D[] = [
    [0, 0],
    [4, 0],
    [4, 2],
    [2, 2],
    [2, 4],
    [0, 4],
    [0, 0],
  ];
  const holes: Point2D[][] = [
    [
      [0.4, 0.4],
      [1.4, 0.4],
      [1.4, 1.4],
      [0.4, 1.4],
    ],
  ];
  const floorGeometry = horizontalGeometry(polygon, holes, 0.2, false);
  const ceilingGeometry = horizontalGeometry(
    [...polygon].reverse(),
    holes,
    0,
    true,
  );
  expect(floorGeometry).toBeDefined();
  expect(ceilingGeometry).toBeDefined();
  if (!floorGeometry || !ceilingGeometry) return;
  const material = new MeshBasicMaterial({ side: FrontSide });
  const floor = new Mesh(floorGeometry, material);
  const ceiling = new Mesh(ceilingGeometry, material);
  const hit = (mesh: Mesh, x: number, z: number, above = true) =>
    new Raycaster(
      new Vector3(x, above ? 1 : -1, z),
      new Vector3(0, above ? -1 : 1, 0),
    ).intersectObject(mesh)[0];
  expect(hit(floor, 1.6, 3)?.point.y).toBeCloseTo(0);
  expect(hit(floor, 1.6, 3, false)?.point.y).toBeCloseTo(-0.2);
  expect(hit(floor, 1, 1)).toBeUndefined();
  expect(hit(floor, 3, 3)).toBeUndefined();
  expect(hit(ceiling, 1.6, 3)).toBeUndefined();
  expect(hit(ceiling, 1.6, 3, false)?.point.y).toBeCloseTo(0);
  expect(hit(ceiling, 1, 1, false)).toBeUndefined();
  floorGeometry.dispose();
  ceilingGeometry.dispose();
  material.dispose();
});
