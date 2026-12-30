import { FrontSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { furnitureFootprint } from '../schema/furniture';
import { roomArea } from '../schema/geometry';
import type { Point2D } from '../schema/house-file';
import {
  stairFootprint,
  stairGeometryData,
  stairSteps,
  subtractFootprint,
} from '../schema/model-geometry';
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

it('builds valid 3D geometry and footprints for L-shape, U-shape, and spiral stairs', () => {
  const lShape = stairGeometryData(
    { width: 2.2, length: 2.4, style: 'l-shape' },
    3.4,
  );
  expect(lShape.boxes.length).toBeGreaterThan(4);
  expect(Math.max(...lShape.boxes.map((b) => b.y + b.height / 2))).toBeCloseTo(
    3.4,
  );

  const uShape = stairGeometryData(
    { width: 2.2, length: 3.2, style: 'u-shape' },
    3.4,
  );
  expect(uShape.boxes.length).toBeGreaterThan(4);
  expect(uShape.centerGap).toHaveLength(4);
  expect(Math.max(...uShape.boxes.map((b) => b.y + b.height / 2))).toBeCloseTo(
    3.4,
  );

  const spiral = stairGeometryData(
    { width: 1.8, length: 1.8, style: 'spiral' },
    3.4,
  );
  expect(spiral.spiral).toBeDefined();
  expect(spiral.spiral?.wedges.length).toBeGreaterThanOrEqual(8);
  expect(
    Math.max(...(spiral.spiral?.wedges.map((w) => w.top) ?? [])),
  ).toBeCloseTo(3.4);

  const spiralFoot = stairFootprint({
    id: 'sp',
    levelId: 'a',
    toLevelId: 'b',
    position: [2, 3],
    rotationDeg: 0,
    width: 1.8,
    length: 2.4,
    style: 'spiral',
  });
  expect(spiralFoot).toHaveLength(48);
  expect(
    roomArea({ polygon: [...spiralFoot, spiralFoot[0]!] }),
  ).toBeGreaterThan(2);

  const furnFoot = furnitureFootprint({
    position: [5, 5],
    rotationDeg: 90,
    size: [2, 1, 0.8],
  });
  expect(furnFoot[0]![0]).toBeCloseTo(5.5);
  expect(furnFoot[0]![1]).toBeCloseTo(4);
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
