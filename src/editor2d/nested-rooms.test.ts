import { describe, expect, it } from 'vitest';
import { roomContains } from '../schema/plan-geometry';
import { regionOverlap } from '../schema/polygons';
import { houseFileSchema, type HouseFile } from '../schema/house-file';
import type { Point2D, Wall } from '../schema/house-file';
import { roomMeasurements } from '../schema/surfaces';
import { generateSheets } from '../blueprint/sheets';
import { exportSheetDxf } from '../blueprint/dxf';
import { createWalkWorld, roomDestination } from '../view3d/walk/navigation';
import { addRoomBox, changeWalls, duplicateLevel } from './edits';
import { detectFaces, detectRooms, smallestRoomAt } from './geometry';
import { emptyHouse } from './house-store';
import { movePlan } from './plan-move';
import { roomEdges } from './room-placement';

const defaults = {
  wallThickness: 0.2,
  wallMaterial: 'gach',
  floorMaterial: 'gach',
  stairStyle: 'straight' as const,
};
const wall = (id: string, start: Point2D, end: Point2D): Wall => ({
  id,
  levelId: 'tang-1',
  start,
  end,
  thickness: 0.2,
  material: 'gach',
});
const box = (id: string, x: number, y: number, w: number, h: number) => [
  wall(id + '1', [x, y], [x + w, y]),
  wall(id + '2', [x + w, y], [x + w, y + h]),
  wall(id + '3', [x + w, y + h], [x, y + h]),
  wall(id + '4', [x, y + h], [x, y]),
];

function nested(): HouseFile {
  const outer = addRoomBox(
    emptyHouse(),
    'tang-1',
    [0, 0],
    [8, 6],
    defaults,
  )!.house;
  return addRoomBox(outer, 'tang-1', [3, 2], [5, 4], defaults)!.house;
}

describe('rooms inside rooms', () => {
  it('finds an island and a room linked by a wall as voids of the outer room', () => {
    const outer = box('a', 0, 0, 8, 6),
      inner = box('b', 3, 2, 2, 2);
    for (const walls of [
      [...outer, ...inner],
      [...outer, ...inner, wall('link', [0, 3], [3, 3])],
    ]) {
      const faces = detectFaces(walls);
      expect(faces).toHaveLength(2);
      const room = faces.find((f) => f.holes.length)!;
      expect(regionOverlap(room, room)).toBeCloseTo(48 - 4, 9);
      expect(faces.find((f) => f !== room)!.holes).toEqual([]);
      expect(detectRooms(walls)).toHaveLength(2);
    }
  });

  it('nests to any depth and splits rooms that touch at one corner', () => {
    const faces = detectFaces([
      ...box('a', 0, 0, 10, 10),
      ...box('b', 2, 2, 6, 6),
      ...box('c', 4, 4, 2, 2),
    ]);
    expect(faces.map((f) => regionOverlap(f, f)).sort((a, b) => a - b)).toEqual(
      [4, 32, 64],
    );
    expect(
      detectFaces([...box('a', 0, 0, 2, 2), ...box('b', 2, 2, 2, 2)]),
    ).toHaveLength(2);
  });

  it('ignores a loose wall in the middle of a room', () => {
    const faces = detectFaces([
      ...box('a', 0, 0, 4, 4),
      wall('loose', [1, 1], [2, 1]),
    ]);
    expect(faces).toHaveLength(1);
    expect(faces[0]!.holes).toEqual([]);
  });

  it('creates a valid pair of rooms with clear areas on both sides', () => {
    const house = nested();
    expect(houseFileSchema.safeParse(house).success).toBe(true);
    expect(house.rooms).toHaveLength(2);
    const [outer, inner] = house.rooms as [
      HouseFile['rooms'][0],
      HouseFile['rooms'][0],
    ];
    expect(outer.holes).toHaveLength(1);
    const area = roomMeasurements(house);
    // Clear outer face 7.8 × 5.8, minus the outside of the 2.2 × 2.2 core.
    expect(area.get(outer.id)!.floorArea).toBeCloseTo(7.8 * 5.8 - 2.2 ** 2, 6);
    expect(area.get(inner.id)!.floorArea).toBeCloseTo(1.8 ** 2, 6);
    expect(roomContains(outer, [4, 3])).toBe(false);
    expect(smallestRoomAt(house.rooms, [4, 3])).toBe(inner);
    expect(smallestRoomAt(house.rooms, [1, 1])).toBe(outer);
    const { rooms } = createWalkWorld(house);
    expect(rooms.get('tang-1')).toHaveLength(2);
    for (const room of house.rooms)
      expect(
        roomContains(
          room,
          roomDestination(createWalkWorld(house), room)!.point,
        ),
      ).toBe(true);
    const inwards = roomEdges(
      [outer],
      {
        id: 'x',
        levelId: 'tang-1',
        position: [2.5, 3],
        rotationDeg: 0,
        size: [1, 1, 1],
      } as never,
      'tang-1',
    );
    expect(inwards).toHaveLength(8);
    for (const { start, end, length } of inwards) {
      const x = (start[0] + end[0]) / 2 - ((end[1] - start[1]) / length) * 0.05,
        y = (start[1] + end[1]) / 2 + ((end[0] - start[0]) / length) * 0.05;
      expect(roomContains(outer, [x, y])).toBe(true);
    }
  });

  it('keeps the void through moves, copies and drawings', () => {
    const house = nested();
    const moved = movePlan(house, 'tang-1', 'house', [1, 0]);
    expect(houseFileSchema.safeParse(moved).success).toBe(true);
    expect(roomContains(moved.rooms[0]!, [5, 3])).toBe(false);
    const copy = duplicateLevel(house, 'tang-1');
    if (!copy) throw new Error('missing copy');
    expect(copy.house.rooms.filter((r) => r.holes)).toHaveLength(2);
    const sheets = generateSheets(house, {
      paper: 'A3',
      scale: 100,
      date: '01/01/2026',
    });
    const plan = sheets.find((s) => s.id === 'plan:tang-1')!;
    expect(plan.svg).toContain('fill-rule="evenodd"');
    expect(exportSheetDxf(house, plan, {})).toBeTruthy();
  });

  it('gives the floor back when the inner walls are removed', () => {
    const house = nested();
    const id = house.rooms[0]!.id;
    const open = changeWalls(
      house,
      house.walls.slice(0, 4),
      'tang-1',
      defaults,
    );
    expect(open.rooms).toHaveLength(1);
    expect(open.rooms[0]!.id).toBe(id);
    expect(open.rooms[0]).not.toHaveProperty('holes');
  });

  it('rejects open, crossing or all-consuming voids', () => {
    const house = nested();
    const using = (holes: Point2D[][]) =>
      houseFileSchema.safeParse({
        ...house,
        rooms: [{ ...house.rooms[0]!, holes }],
      }).success;
    expect(using(house.rooms[0]!.holes!)).toBe(true);
    expect(
      using([
        [
          [1, 1],
          [2, 1],
          [2, 2],
          [1, 2],
        ],
      ]),
    ).toBe(false);
    expect(
      using([
        [
          [1, 1],
          [2, 2],
          [2, 1],
          [1, 2],
          [1, 1],
        ],
      ]),
    ).toBe(false);
    expect(using([house.rooms[0]!.polygon])).toBe(false);
  });
});
