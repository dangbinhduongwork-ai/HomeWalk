import { expect, it } from 'vitest';
import { pointOnWall } from '../schema/geometry';
import { houseFileSchema, type HouseFile } from '../schema/house-file';
import type { Point2D, Wall } from '../schema/house-file';
import { hasSwingLeaf } from '../schema/plan-geometry';
import { alignmentGuides, constrainAngle } from './geometry';
import { moveWall, moveWallEndpoint, newOpening } from './edits';
import { emptyHouse } from './house-store';

const wall = (id: string, start: Point2D, end: Point2D): Wall => ({
  id,
  levelId: 'tang-1',
  start,
  end,
  thickness: 0.2,
  material: 'gach',
});

// 4 × 3 m with a partition at x = 1.4 and a door centred on x = 3.
function plan(reversed = false): HouseFile {
  const top = reversed
    ? wall('top', [4, 0], [0, 0])
    : wall('top', [0, 0], [4, 0]);
  return {
    ...emptyHouse(),
    walls: [
      top,
      wall('right', [4, 0], [4, 3]),
      wall('bottom', [4, 3], [0, 3]),
      wall('left', [0, 3], [0, 0]),
      wall('partition', [1.4, 0], [1.4, 3]),
    ],
    openings: [
      {
        id: 'door',
        wallId: 'top',
        type: 'door',
        offset: reversed ? 1 : 3,
        width: 0.9,
        height: 2.1,
        sillHeight: 0,
      },
    ],
  };
}
const byId = (house: HouseFile, id: string) =>
  house.walls.find((w) => w.id === id)!;
const doorAt = (house: HouseFile) => {
  const door = house.openings[0]!;
  return pointOnWall(byId(house, door.wallId), door.offset);
};

it.each([false, true])(
  'stretches a room without moving partitions or doors (reversed: %s)',
  (reversed) => {
    const wider = moveWall(plan(reversed), 'right', [2, 0]);
    expect(byId(wider, 'partition')).toMatchObject({
      start: [1.4, 0],
      end: [1.4, 3],
    });
    expect(doorAt(wider)[0]).toBeCloseTo(3, 9);
    expect(houseFileSchema.safeParse(wider).success).toBe(true);

    const left = moveWall(plan(reversed), 'left', [-2, 0]);
    expect(byId(left, 'partition').start).toEqual([1.4, 0]);
    expect(doorAt(left)[0]).toBeCloseTo(3, 9);
    expect(doorAt(left)[1]).toBeCloseTo(0, 9);
  },
);

it('extends and trims partitions when the wall they meet is shifted', () => {
  for (const dy of [-1, 0.5]) {
    const moved = moveWall(plan(), 'top', [0, dy]);
    expect(byId(moved, 'partition')).toMatchObject({
      start: [1.4, dy],
      end: [1.4, 3],
    });
    expect(doorAt(moved)).toEqual([3, dy]);
  }
});

it('keeps a partition straight when the carrier becomes slanted', () => {
  const moved = moveWallEndpoint(plan(), 'right', 'start', [4, -1], true);
  const { start, end } = byId(moved, 'partition');
  expect(start[0]).toBeCloseTo(1.4, 6);
  expect(start[1]).toBeCloseTo(-0.35, 6);
  expect(end).toEqual([1.4, 3]);
  expect(moved.openings[0]!.offset).toBe(3);
});

it('does not commit a shrink that cuts off the door', () => {
  const moved = moveWall(plan(), 'right', [-0.8, 0]);
  // The door edge at 3.45 m now lies past the 3.2 m wall end.
  expect(doorAt(moved)[0]).toBeCloseTo(3, 9);
  expect(houseFileSchema.safeParse(moved).success).toBe(false);
});

it('ignores a zero move and a collapsed wall', () => {
  const house = plan();
  expect(moveWall(house, 'right', [0, 0])).toEqual(house);
  expect(moveWallEndpoint(house, 'partition', 'end', [1.4, 0])).toBe(house);
});

it('places new doors on the grid with a leaf that every view can draw', () => {
  const house = plan();
  const door = newOpening(
    { ...house, openings: [] },
    byId(house, 'top'),
    'door',
    2.11662946,
    0.1,
  )!;
  expect(door.offset).toBe(2.1);
  expect(door.doorSwing).toBe('inward');
  expect(hasSwingLeaf(door)).toBe(true);
  expect(hasSwingLeaf(house.openings[0]!)).toBe(false);
  const corner = newOpening(house, byId(house, 'left'), 'window', 0, 0.1)!;
  expect(corner.offset).toBeGreaterThanOrEqual(corner.width / 2);
  expect(corner.doorSwing).toBeUndefined();
});

it('aligns along a locked direction only', () => {
  const walls = [wall('other', [5, 2.03], [5, 6])];
  // Horizontal lock: the nearby y = 2.03 must not tilt the wall.
  expect(alignmentGuides([4.8, 2], walls, 0.1, [1, 2]).snapped).toEqual([
    4.8, 2,
  ]);
  expect(alignmentGuides([4.95, 2], walls, 0.1, [1, 2]).snapped).toEqual([
    5, 2,
  ]);
  // Diagonal lock: slide along 45 degrees to the guide.
  expect(alignmentGuides([4.95, 5.95], walls, 0.1, [1, 2]).snapped).toEqual([
    5, 6,
  ]);
  expect(alignmentGuides([4.8, 2], walls, 0.1).snapped).toEqual([4.8, 2.03]);
});

it('locks angles exactly from an anchor that is off the grid', () => {
  expect(constrainAngle([1.03, 2.07], [4.2, 2.3], 45, 0.1)[1]).toBe(2.07);
  expect(constrainAngle([1.03, 2.07], [1.1, 5], 45, 0.1)[0]).toBe(1.03);
  const [x, y] = constrainAngle([1.03, 2.07], [3, 4.1], 45, 0.1);
  expect(x - 1.03).toBeCloseTo(y - 2.07, 9);
  expect(constrainAngle([1, 1], [1, 1], 45, 0.1)).toEqual([1, 1]);
});
