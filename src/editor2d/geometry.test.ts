import { pinchView } from './touch-zoom';
import { describe, expect, it } from 'vitest';
import { roomArea } from '../schema/geometry';
import type { Point2D } from '../schema/house-file';
import {
  alignmentGuides,
  constrainAngle,
  containsPoint,
  detectRooms,
  furnitureAt,
  planBounds,
  projectOntoWall,
  roomLabelLayout,
  sameRoom,
  snapPoint,
  stairAt,
} from './geometry';
import { emptyHouse } from './house-store';

const segment = (start: Point2D, end: Point2D) => ({ start, end });
const rectangle = [
  segment([0, 0], [4, 0]),
  segment([4, 0], [4, 3]),
  segment([4, 3], [0, 3]),
  segment([0, 3], [0, 0]),
];

describe('wall snapping and projection', () => {
  it('snaps each axis to 0.1 m, including negative coordinates and zero', () => {
    expect(snapPoint([1.26, -0.36], [], 0.1)).toEqual([1.3, -0.4]);
    expect(snapPoint([-0.001, 0.30000000000004], [], 0.1)).toEqual([0, 0.3]);
  });

  it('prefers the closest actual endpoint within the snap radius', () => {
    const walls = [
      segment([1.034, 0.023], [1.091, 0.015]),
      segment([0, 0], [3, 1]),
    ];
    expect(snapPoint([1.06, 0.018], walls, 0.07)).toEqual([1.034, 0.023]);
    expect(snapPoint([1.06, 0.018], walls, 0.02)).toEqual([1.1, 0]);
  });

  it('projects onto diagonal segments, clamps to endpoints and handles zero lengths', () => {
    expect(projectOntoWall([2, 0], segment([0, 0], [3, 3])).offset).toBeCloseTo(
      Math.SQRT2,
    );
    expect(projectOntoWall([5, 2], segment([0, 0], [4, 0]))).toEqual({
      offset: 4,
      distance: Math.sqrt(5),
    });
    expect(projectOntoWall([4, 5], segment([1, 1], [1, 1]))).toEqual({
      offset: 0,
      distance: 5,
    });
  });
});

describe('closed rooms', () => {
  const sizes = (walls: ReturnType<typeof segment>[]) =>
    detectRooms(walls)
      .map((polygon) => roomArea({ polygon }))
      .sort((a, b) => a - b);

  it('returns a closed 12 m² polygon and ignores open or zero-length segments', () => {
    expect(sizes(rectangle.slice(0, -1))).toEqual([]);
    expect(sizes([...rectangle, segment([0, 0], [0, 0])])).toEqual([12]);
    const [room] = detectRooms(rectangle);
    expect(room?.[0]).toEqual(room?.at(-1));
  });

  it('merges endpoint gaps within schema tolerance and leaves actual gaps open', () => {
    expect(
      sizes([...rectangle.slice(0, -1), segment([0, 3], [0, 0.0000000004])]),
    ).toEqual([12]);
    expect(
      sizes([...rectangle.slice(0, -1), segment([0, 3], [0, 0.001])]),
    ).toEqual([]);
  });

  it('finds adjacent faces at T junctions and crossing walls without an outer room', () => {
    expect(sizes([...rectangle, segment([2, 0], [2, 3])])).toEqual([6, 6]);
    expect(
      sizes([...rectangle, segment([2, -1], [2, 4]), segment([-1, 1], [5, 1])]),
    ).toEqual([2, 2, 4, 4]);
  });

  it('ignores dangling branches and overlapping or reversed segments', () => {
    expect(
      sizes([
        segment([1, 0.9], [1, 0]),
        ...rectangle,
        segment([2, 0], [0, 0]),
        segment([4, 0], [6, 0]),
      ]),
    ).toEqual([12]);
  });

  it('recognizes the same room with reordered corners and additional collinear points', () => {
    const a: Point2D[] = [
      [0, 0],
      [4, 0],
      [4, 3],
      [0, 3],
      [0, 0],
    ];
    const b: Point2D[] = [
      [4, 3],
      [4, 0],
      [2, 0],
      [0, 0],
      [0, 3],
      [4, 3],
    ];
    expect(sameRoom(a, b)).toBe(true);
    expect(
      sameRoom(a, [
        [0, 0],
        [4, 0],
        [4, 1],
        [0, 1],
        [0, 0],
      ]),
    ).toBe(false);
  });

  it('places the label inside a concave room', () => {
    const polygon: Point2D[] = [
      [0, 0],
      [4, 0],
      [4, 4],
      [3, 4],
      [3, 1],
      [1, 1],
      [1, 4],
      [0, 4],
      [0, 0],
    ];
    expect(containsPoint(polygon, roomLabelLayout(polygon).point)).toBe(true);
    expect(containsPoint(polygon, [2, 2])).toBe(false);
  });

  it('includes wall thickness in the displayed bounds and filters by floor', () => {
    const house = emptyHouse();
    house.walls.push({
      ...segment([0, 0], [4, 0]),
      id: 'w',
      levelId: 'tang-1',
      material: 'gach',
      thickness: 0.2,
    });
    expect(planBounds(house, 'tang-1')).toEqual({
      left: 0,
      top: -0.1,
      width: 4,
      height: 0.2,
    });
    expect(planBounds(house, 'tang-2')).toBeUndefined();
  });

  it('hit-tests rotated stairs and includes stairs in planBounds for both connected levels', () => {
    const house = emptyHouse();
    const stair = {
      id: 'cau-thang-1',
      levelId: 'tang-1',
      toLevelId: 'tang-2',
      position: [5, 10] as Point2D,
      rotationDeg: 90,
      width: 1,
      length: 4,
    };
    house.stairs.push(stair);
    expect(stairAt(house.stairs, [6.5, 10])?.id).toBe('cau-thang-1');
    expect(stairAt(house.stairs, [5, 11])).toBeUndefined();
    expect(planBounds(house, 'tang-1')).toEqual({
      left: 3,
      top: 9.5,
      width: 4,
      height: 1,
    });
    expect(planBounds(house, 'tang-2')).toEqual({
      left: 3,
      top: 9.5,
      width: 4,
      height: 1,
    });

    const items = [
      {
        id: 'sofa-1',
        levelId: 'tang-1',
        kind: 'sofa',
        position: [2, 2] as Point2D,
        rotationDeg: 90,
        size: [2, 0.8, 0.85] as [number, number, number],
      },
    ];
    expect(furnitureAt(items, [2.2, 2.8])?.id).toBe('sofa-1');
    expect(furnitureAt(items, [2.9, 2])).toBeUndefined();
  });

  it('constrains angles to 45°/90° steps and finds alignment guides', () => {
    expect(constrainAngle([0, 0], [0, 0])).toEqual([0, 0]);
    expect(constrainAngle([0, 0], [4.1, 0.2])).toEqual([4.1, 0]);
    expect(constrainAngle([0, 0], [0.2, -3.5])).toEqual([0, -3.5]);
    expect(constrainAngle([0, 0], [3.1, 2.9])).toEqual([3, 3]);
    expect(constrainAngle([-1, -1], [-1.1, -4])).toEqual([-1, -4]);

    const { snapped, guides } = alignmentGuides(
      [2.05, 5.04],
      [segment([2, 0], [4, 5])],
      0.1,
    );
    expect(snapped).toEqual([2, 5]);
    expect(guides).toHaveLength(2);
  });
});

it('snaps to selected centimetre spacing without floating point drift', () => {
  expect(snapPoint([2.342, -1.563], [], 0, 0.01)).toEqual([2.34, -1.56]);
  expect(snapPoint([1.119, -2.463], [], 0, 0.05)).toEqual([1.1, -2.45]);
  expect(constrainAngle([0, 0], [2.34, 0.01], 45, 0.01)).toEqual([2.34, 0]);
});

it('pans and scales around a moving touch midpoint without jumping for coincident touches', () => {
  const view = { scale: 20, origin: [20, 10] as Point2D };
  const next = pinchView(
    view,
    [
      [30, 50],
      [50, 50],
    ],
    [
      [60, 80],
      [100, 80],
    ],
  );
  expect(next).toEqual({ scale: 40, origin: [40, 0] });
  expect(
    pinchView(
      view,
      [
        [1, 1],
        [1, 1],
      ],
      [
        [1, 1],
        [5, 5],
      ],
    ),
  ).toBe(view);
  expect(
    pinchView(
      view,
      [
        [0, 0],
        [1, 0],
      ],
      [
        [0, 0],
        [500, 0],
      ],
    ).scale,
  ).toBe(900);
});
