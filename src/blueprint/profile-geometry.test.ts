import { expect, it } from 'vitest';
import type { HouseFile, Point2D, Wall } from '../schema/house-file';
import {
  projector,
  projectProfile,
  sectionProjector,
} from './profile-geometry';

const wall = (id: string, start: Point2D, end: Point2D): Wall => ({
  id,
  start,
  end,
  levelId: 'floor',
  material: 'gach',
  thickness: 0.2,
});
const house: HouseFile = {
  version: 1,
  meta: { name: 'Nhà thử', northAngleDeg: 270 },
  levels: [
    {
      id: 'floor',
      name: 'Tầng 1',
      elevation: 0,
      height: 3,
      floorThickness: 0.2,
    },
  ],
  walls: [wall('front', [0, 0], [4, 0]), wall('back', [0, 2], [4, 2])],
  openings: [
    {
      id: 'window',
      wallId: 'front',
      type: 'window',
      offset: 2,
      width: 1,
      height: 1,
      sillHeight: 1,
    },
  ],
  rooms: [],
  stairs: [],
  furniture: [],
};

it('projects distances along a diagonal and treats zero or near-zero cut lines as degenerate', () => {
  expect(
    sectionProjector([
      [5, 2],
      [5, 2],
    ]),
  ).toBeUndefined();
  expect(
    sectionProjector([
      [5, 2],
      [5 + 1e-10, 2],
    ]),
  ).toBeUndefined();
  const rotate = projector([2, 3], [3, 4])!;
  expect(rotate([5, 7])[0]).toBeCloseTo(5);
  expect(rotate([5, 7])[1]).toBeCloseTo(0);
  expect(rotate([6, 0])[1]).toBeCloseTo(5);
});

it('keeps the near facade and hides the window from the far side', () => {
  function at(direction: Point2D) {
    return projectProfile(
      house,
      projector([2, 1], direction)!,
      false,
    ).columns.find(({ left, right }) => left < 0 && right > 0)?.bands;
  }
  const near = at([-1, 0]);
  const far = at([1, 0]);
  expect(
    near?.find(({ surface }) => surface.finish === 'window'),
  ).toMatchObject({ low: 1, high: 2 });
  expect(
    far?.find(({ low, high }) => low === 0 && high === 3)?.surface.selection
      ?.id,
  ).toBe('back');
  expect(far?.some(({ surface }) => surface.finish === 'window')).toBe(false);
});

it('cuts the wall above and below a window without hatching over the opening', () => {
  const cut = sectionProjector([
    [2, 3],
    [2, -1],
  ])!;
  const { columns } = projectProfile(house, cut, true);
  const bands = columns.find(({ left, right }) => left < 3 && right > 3)?.bands;
  expect(
    bands
      ?.filter(({ surface }) => surface.finish === 'cut')
      .map(({ low, high }) => [low, high]),
  ).toEqual([
    [-0.2, 0],
    [0, 1],
    [2, 3],
  ]);
  expect(
    bands?.find(({ surface }) => surface.finish === 'window'),
  ).toMatchObject({ low: 1, high: 2 });
  // A cut exactly on an opening jamb must remain stable at model tolerance.
  const edge = sectionProjector([
    [1.5 - 1e-10, 3],
    [1.5 - 1e-10, -1],
  ])!;
  expect(projectProfile(house, edge, true).columns.length).toBeGreaterThan(0);
});

it('omits cut hatches on cut-away geometry touching depth=0, concave notches, and open passages', () => {
  // Wall flush with the cut plane on the cut-away side (x in [1.7, 1.9]).
  // sectionProjector([1.9, -1] -> [1.9, 3]) has depth = x - 1.9 <= 0 for the wall.
  const lookingAway = sectionProjector([
    [1.9, -1],
    [1.9, 3],
  ])!;
  const lookingInto = sectionProjector([
    [1.9, 3],
    [1.9, -1],
  ])!;
  const flushHouse: HouseFile = {
    ...house,
    walls: [wall('behind', [1.8, 0], [1.8, 2])],
    openings: [],
  };
  expect(projectProfile(flushHouse, lookingAway, true).columns).toEqual([]);
  expect(
    projectProfile(flushHouse, lookingInto, true).columns.length,
  ).toBeGreaterThan(0);

  // Passage opening must stay open in elevation and section.
  const passageHouse: HouseFile = {
    ...house,
    openings: [
      {
        id: 'arch',
        wallId: 'front',
        type: 'door',
        doorStyle: 'passage',
        offset: 2,
        width: 1,
        height: 2.1,
        sillHeight: 0,
      },
    ],
  };
  const elev = projectProfile(passageHouse, projector([2, 1], [-1, 0])!, false);
  expect(
    elev.columns.some(({ bands }) =>
      bands.some(({ surface }) => surface.finish === 'door'),
    ),
  ).toBe(false);

  // L-shaped room slab whose concave notch edge lies on depth = 0 (interior at depth < 0).
  // sectionProjector([4, 2] -> [0, 2]) has depth = y - 2, so the notch at x in [1,3], y in [2,3]
  // is empty air on depth > 0 while the slab body at y in [0,2] is on depth < 0.
  const notchedHouse: HouseFile = {
    ...house,
    walls: [],
    openings: [],
    rooms: [
      {
        id: 'l-room',
        levelId: 'floor',
        name: 'L',
        floorMaterial: 'gach',
        polygon: [
          [0, 0],
          [4, 0],
          [4, 3],
          [3, 3],
          [3, 2],
          [1, 2],
          [1, 3],
          [0, 3],
          [0, 0],
        ],
      },
    ],
  };
  const notchCut = sectionProjector([
    [4, 2],
    [0, 2],
  ])!;
  const notchCols = projectProfile(notchedHouse, notchCut, true).columns;
  const inNotch = notchCols.find(({ left, right }) => left < 2 && right > 2);
  expect(
    inNotch?.bands.some(({ surface }) => surface.finish === 'cut') ?? false,
  ).toBe(false);
});

it('projects roof slabs on highest level, glass railings, and visible opening details', () => {
  const roofHouse: HouseFile = {
    ...house,
    walls: [
      wall('front', [0, 0], [4, 0]),
      {
        ...wall('rail', [0, 0.2], [4, 0.2]),
        material: 'glass-railing',
        height: 1.0,
      },
    ],
    rooms: [
      {
        id: 'r1',
        levelId: 'floor',
        name: 'Phòng',
        floorMaterial: 'gach-men',
        polygon: [
          [0, 0],
          [4, 0],
          [4, 2],
          [0, 2],
          [0, 0],
        ],
      },
    ],
  };
  const proj = projectProfile(roofHouse, projector([2, 1], [-1, 0])!, false);
  const mid = proj.columns.find(({ left, right }) => left < 0 && right > 0);
  expect(mid?.bands.some(({ surface }) => surface.finish === 'roof')).toBe(
    true,
  );
  expect(proj.openings.length).toBeGreaterThan(0);
  expect(proj.openings[0]).toMatchObject({ type: 'window', width: 1 });

  const railOnly: HouseFile = {
    ...house,
    walls: [
      {
        ...wall('rail', [0, 0], [4, 0]),
        material: 'glass-railing',
        height: 1.0,
      },
    ],
    openings: [],
  };
  const railProj = projectProfile(railOnly, projector([2, 1], [-1, 0])!, false);
  const railMid = railProj.columns.find(
    ({ left, right }) => left < 0 && right > 0,
  );
  expect(
    railMid?.bands.some(({ surface }) => surface.finish === 'railing'),
  ).toBe(true);
});

it('splits visibleRects around a foreground occluder in front of a window', () => {
  const occludedHouse: HouseFile = {
    ...house,
    walls: [
      wall('front', [0, 0], [4, 0]),
      wall('column', [1.9, -0.5], [2.1, -0.5]),
    ],
  };
  const proj = projectProfile(
    occludedHouse,
    projector([2, 1], [-1, 0])!,
    false,
  );
  expect(proj.openings).toHaveLength(1);
  expect(proj.openings[0]!.visibleRects.length).toBeGreaterThanOrEqual(2);
});
