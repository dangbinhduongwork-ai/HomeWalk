import { describe, expect, it } from 'vitest';
import type { HouseFile, Opening, Room, Wall } from './house-file';
import {
  containsPoint,
  detectRooms,
  doorSwingSign,
  planBounds,
  projectOntoWall,
  roomLabelLayout,
  sameRoom,
  smallestRoomAt,
} from './plan-geometry';

const wall = (
  id: string,
  start: [number, number],
  end: [number, number],
): Wall => ({
  id,
  levelId: 'l1',
  start,
  end,
  thickness: 0.2,
  material: 'gach',
});

describe('plan-geometry', () => {
  it('detects closed rooms, compares loops ignoring start/winding, and skips dangling walls', () => {
    const walls = [
      wall('w1', [0, 0], [4, 0]),
      wall('w2', [4, 0], [4, 3]),
      wall('w3', [4, 3], [0, 3]),
      wall('w4', [0, 3], [0, 0]),
      wall('stub', [4, 1.5], [6, 1.5]),
    ];
    const rooms = detectRooms(walls);
    expect(rooms).toHaveLength(1);
    expect(
      sameRoom(rooms[0]!, [
        [0, 3],
        [4, 3],
        [4, 0],
        [0, 0],
        [0, 3],
      ]),
    ).toBe(true);
    expect(containsPoint(rooms[0]!, [2, 1.5])).toBe(true);
    expect(containsPoint(rooms[0]!, [5, 1.5])).toBe(false);
  });

  it('chooses smallest containing room and computes wall projection cleanly on zero-length segments', () => {
    const outer: Room = {
      id: 'outer',
      levelId: 'l1',
      name: 'Outer',
      floorMaterial: 'tile',
      polygon: [
        [0, 0],
        [6, 0],
        [6, 6],
        [0, 6],
        [0, 0],
      ],
    };
    const inner: Room = {
      id: 'inner',
      levelId: 'l1',
      name: 'Inner',
      floorMaterial: 'tile',
      polygon: [
        [1, 1],
        [3, 1],
        [3, 3],
        [1, 3],
        [1, 1],
      ],
    };
    expect(smallestRoomAt([outer, inner], [2, 2])?.id).toBe('inner');
    expect(smallestRoomAt([outer, inner], [5, 5])?.id).toBe('outer');
    expect(projectOntoWall([3, 4], { start: [0, 0], end: [0, 0] })).toEqual({
      offset: 0,
      distance: 5,
    });
  });

  it('orients door swing inward/outward relative to room interiors and guards zero-length walls in planBounds', () => {
    const room: Room = {
      id: 'r1',
      levelId: 'l1',
      name: 'Room',
      floorMaterial: 'tile',
      polygon: [
        [0, 0],
        [4, 0],
        [4, 3],
        [0, 3],
        [0, 0],
      ],
    };
    const front = wall('front', [0, 0], [4, 0]);
    const inward: Opening = {
      id: 'd1',
      wallId: 'front',
      type: 'door',
      offset: 2,
      width: 0.9,
      height: 2.1,
      sillHeight: 0,
      doorSwing: 'inward',
    };
    const outward: Opening = { ...inward, doorSwing: 'outward' };
    expect(doorSwingSign(front, inward, [room])).toBe(1);
    expect(doorSwingSign(front, outward, [room])).toBe(-1);

    const degenerateHouse: HouseFile = {
      version: 1,
      meta: { name: 'Degenerate', northAngleDeg: 90 },
      levels: [
        { id: 'l1', name: 'T1', elevation: 0, height: 3, floorThickness: 0.2 },
      ],
      walls: [wall('zero', [2, 2], [2, 2]), front],
      openings: [],
      rooms: [room],
      stairs: [],
      furniture: [],
    };
    const bounds = planBounds(degenerateHouse, 'l1');
    expect(bounds).toEqual({ left: 0, top: -0.1, width: 4, height: 3.1 });
    expect(roomLabelLayout(room.polygon).width).toBeCloseTo(4, 9);
  });
});
