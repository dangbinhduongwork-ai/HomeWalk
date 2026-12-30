import { expect, it } from 'vitest';
import type { Room } from '../schema/house-file';
import { furnitureFootprint } from '../schema/furniture';
import { HouseStore } from './house-store';
import { newFurniture, pasteFurniture } from './edits';
import { kitchenLayout } from './kitchen';
import {
  placementPieces,
  roomEdges,
  fitToEdge,
  applyPlacement,
} from './room-placement';

const empty = new HouseStore().house;
const levelId = empty.levels[0]!.id;
const room: Room = {
  id: 'r',
  levelId,
  name: 'Bếp',
  floorMaterial: 'tile',
  polygon: [
    [0, 0],
    [6, 0],
    [6, 5],
    [0, 5],
    [0, 0],
  ],
};
const piece = newFurniture(empty, levelId, 'block', [1, 0.5]);

it.each(
  [room.polygon, room.polygon.slice().reverse()].map((polygon) => ({
    polygon,
  })),
)(
  'measures A, B, and center from the interior regardless of room winding',
  ({ polygon }) => {
    const edge = roomEdges([{ ...room, polygon }], piece)[0]!;
    const options = { edge, gap: 0.02, offset: 0.1, turn: 0 };
    for (const [anchor, x] of [
      ['a', 0.4],
      ['b', 5.6],
      ['center', 3],
    ] as const) {
      const result = fitToEdge([piece], { ...options, anchor });
      expect(result.fits).toBe(true);
      expect(result.moved[0]!.position).toEqual([x, 0.22]);
      expect(piece.position).toEqual([1, 0.5]);
    }
  },
);

it('aligns a rotated L kitchen as a unit against an angled wall, preserving the upper units', () => {
  const tilted: Room = {
    ...room,
    polygon: [
      [0, 0],
      [4, 3],
      [1, 7],
      [-3, 4],
      [0, 0],
    ],
  };
  const items = kitchenLayout(empty, levelId, 'set-l', [1, 1], {
    width: 4.5,
    wing: 1.7,
    height: 0.89,
    rotation: 123,
  });
  const { house, selection } = pasteFurniture(
    { ...empty, rooms: [tilted] },
    levelId,
    items,
    0,
  )!;
  const pieces = placementPieces(house, selection);
  const edge = roomEdges(house.rooms, pieces[0]!).find((e) => e.end[0] === 4)!;
  const result = fitToEdge(pieces, {
    edge,
    anchor: 'b',
    offset: 0.15,
    gap: 0.04,
    turn: 0,
  });
  expect(result.fits).toBe(true);
  const next = applyPlacement(house, selection, result);
  expect(next.furniture.map((i) => [i.groupId, i.elevation, i.size])).toEqual(
    house.furniture.map((i) => [i.groupId, i.elevation, i.size]),
  );
  const corners = next.furniture.flatMap(furnitureFootprint);
  const along = corners.map(([x, y]) => 0.8 * x + 0.6 * y);
  const inward = corners.map(([x, y]) => -0.6 * x + 0.8 * y);
  expect(Math.max(...along)).toBeCloseTo(4.85, 7);
  expect(Math.min(...along)).toBeCloseTo(0.35, 7);
  expect(Math.min(...inward)).toBeCloseTo(0.04, 7);
  const store = new HouseStore();
  expect(store.commit(house)).toBe(true);
  expect(store.commit(next)).toBe(true);
  store.undo();
  expect(store.house).toEqual(house);
});

it('rejects a footprint crossing an alcove even with all four corners inside the room', () => {
  const notched: Room = {
    ...room,
    polygon: [
      [0, 0],
      [6, 0],
      [6, 5],
      [3.1, 5],
      [3.1, 1],
      [2.9, 1],
      [2.9, 5],
      [0, 5],
      [0, 0],
    ],
  };
  const house = { ...empty, furniture: [piece], rooms: [notched] };
  const edge = roomEdges(house.rooms, piece)[0]!;
  const result = fitToEdge([piece], {
    edge,
    anchor: 'center',
    offset: 0,
    gap: 1.5,
    turn: 0,
  });
  expect(result.fits).toBe(false);
  expect(
    applyPlacement(house, { kind: 'furniture', id: piece.id }, result),
  ).toBe(house);
});

it('rotates just the stair footprint and rejects a run longer than the chosen edge', () => {
  const stair = {
    id: piece.id,
    levelId,
    toLevelId: empty.levels[1]!.id,
    width: 1,
    length: 3,
    position: piece.position,
    rotationDeg: 49,
    steps: 19,
  };
  const house = {
    ...empty,
    stairs: [stair],
    furniture: [piece],
    rooms: [room],
  };
  const selection = { kind: 'stairs', id: stair.id } as const;
  const pieces = placementPieces(house, selection);
  const edge = roomEdges(house.rooms, pieces[0]!)[0]!;
  const options = { edge, anchor: 'a' as const, turn: 90, gap: 0.3, offset: 1 };
  const result = fitToEdge(pieces, options);
  expect(result.fits).toBe(true);
  const next = applyPlacement(house, selection, result);
  expect(next.stairs[0]).toEqual({
    ...stair,
    rotationDeg: 90,
    position: [2.5, 0.8],
  });
  expect(next.furniture).toBe(house.furniture);
  expect(fitToEdge(pieces, { ...options, offset: 3.01 }).fits).toBe(false);
});

it('filters stair alignment edges by the active editor level', () => {
  const upperRoom: Room = {
    ...room,
    id: 'r2',
    levelId: empty.levels[1]!.id,
    name: 'Tầng 2',
  };
  const stair = {
    id: 's1',
    levelId,
    toLevelId: empty.levels[1]!.id,
    width: 1,
    length: 3,
    position: [1, 1] as [number, number],
    rotationDeg: 0,
    steps: 19,
  };
  const house = {
    ...empty,
    stairs: [stair],
    rooms: [room, upperRoom],
  };
  const pieces = placementPieces(house, { kind: 'stairs', id: stair.id });
  expect(
    roomEdges(house.rooms, pieces[0]!, empty.levels[1]!.id)[0]?.room.id,
  ).toBe('r2');
  expect(roomEdges(house.rooms, pieces[0]!, levelId)[0]?.room.id).toBe('r');
});
