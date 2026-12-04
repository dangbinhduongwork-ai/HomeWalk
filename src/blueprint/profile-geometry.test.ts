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
