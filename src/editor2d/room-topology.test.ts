import { expect, it } from 'vitest';
import sample from '../../public/samples/nha-ong-5x20.json';
import type { Wall } from '../schema/house-file';
import { parseHouseFile, houseFileSchema } from '../schema/house-file';
import { roomArea, wallLength } from '../schema/geometry';
import { sharedSpan, overlapArea } from '../schema/polygons';
import {
  addRoomBox,
  changeWalls,
  moveWallEndpoint,
  removeSelection,
  moveWall,
} from './edits';
import { roomFaces } from './room-topology';
import { emptyHouse } from './house-store';
import { measureHouse } from '../takeoff/quantities';
const level = 'tang-1';
const defaults = {
  wallThickness: 0.2,
  wallMaterial: 'gach',
  floorMaterial: 'go',
  floorColor: '#ffffff',
};
const box = () =>
  addRoomBox(emptyHouse(), level, [0, 0], [4, 3], defaults)!.house;
it('splits and joins the imported clear room without duplicating floor or ceiling', () => {
  const h = parseHouseFile(sample);
  const divided = changeWalls(
    h,
    [
      ...h.walls,
      {
        id: 'new',
        levelId: level,
        thickness: 0.2,
        material: 'gach',
        start: [0.1, 3],
        end: [4.9, 3],
      },
    ],
    level,
  );
  expect(parseHouseFile(divided).rooms).toHaveLength(10);
  expect(
    measureHouse(divided).lines.find((l) => l.item === 'floor' && !l.detail)
      ?.quantities[0],
  ).toBeCloseTo(85.52);
  expect(divided.rooms.find((r) => r.id === 'khach')?.name).toBe('Phòng khách');
  expect(
    divided.rooms.filter((r) => r.ceilingMaterial === 'thach-cao'),
  ).toHaveLength(2);
  const merged = removeSelection(divided, { kind: 'walls', id: 'new' });
  expect(merged.rooms).toHaveLength(9);
  expect(roomArea(merged.rooms.find((r) => r.id === 'khach')!)).toBeCloseTo(
    26.22,
  );
  const stretched = moveWallEndpoint(h, 't1-mat-tien', 'end', [5.9, 0.1]);
  expect(parseHouseFile(stretched).rooms).toHaveLength(9);
  expect(stretched.rooms.map((r) => r.id)).toEqual(h.rooms.map((r) => r.id));
});
it('keeps finish and room ID across dragging and handles partial shared walls', () => {
  const first = box();
  first.rooms[0]!.name = 'Phòng khách';
  expect(roomArea(first.rooms[0]!)).toBeCloseTo(3.8 * 2.8);
  const resized = moveWallEndpoint(first, first.walls[0]!.id, 'end', [5, 0]);
  expect(resized.rooms[0]).toMatchObject({
    name: 'Phòng khách',
    id: first.rooms[0]!.id,
    floorMaterial: 'go',
    floorColor: '#ffffff',
  });
  const adjacent = addRoomBox(first, level, [4, 0], [7, 2], defaults)!.house;
  expect(
    parseHouseFile(adjacent).walls.reduce((s, w) => s + wallLength(w), 0),
  ).toBeCloseTo(22);
  expect(adjacent.rooms).toHaveLength(2);
  const moved = moveWall(adjacent, first.walls[1]!.id, [0.5, 0]);
  expect(parseHouseFile(moved).rooms).toHaveLength(2);
});
it('rejects invalid rooms, duplicate walls, overlapping openings and zero rise', () => {
  const h = parseHouseFile(sample);
  expect(
    houseFileSchema.safeParse({
      ...h,
      rooms: [
        {
          ...h.rooms[0],
          polygon: [
            [0, 0],
            [4, 4],
            [0, 4],
            [2, 0],
            [0, 0],
          ],
        },
      ],
    }).success,
  ).toBe(false);
  for (const key of ['rooms', 'openings', 'walls'] as const)
    expect(
      houseFileSchema.safeParse({
        ...h,
        [key]: [...h[key], { ...h[key][0], id: 'other' }],
      }).success,
    ).toBe(false);
  expect(
    houseFileSchema.safeParse({
      ...h,
      stairs: [{ ...h.stairs[0], toLevelId: level }],
    }).success,
  ).toBe(false);
  expect(
    sharedSpan({ start: [0, 0], end: [0, 0] }, { start: [0, 0], end: [1, 0] }),
  ).toBeUndefined();
  expect(
    overlapArea(
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
        [0, 0],
      ],
      [
        [1 - 1e-10, 0],
        [2, 0],
        [2, 1],
        [1 - 1e-10, 1],
        [1 - 1e-10, 0],
      ],
    ),
  ).toBe(0);
});

it('does not create a redundant segment or a box with no clear floor', () => {
  const h = box();
  expect(addRoomBox(h, level, [0, 0], [4, 3], defaults)).toBeUndefined();
  expect(addRoomBox(h, level, [6, 0], [6.1, 4], defaults)).toBeUndefined();
  const duplicate = {
    ...h.walls[0]!,
    id: 'covered',
    start: [3, 0] as [number, number],
    end: [1, 0] as [number, number],
  };
  expect(changeWalls(h, [...h.walls, duplicate], level)).toEqual(h);
});

it('rejects collapsed or inverted room polygons with stepped wall thicknesses', () => {
  const walls: Wall[] = [
    {
      id: 't1',
      levelId: level,
      start: [0, 0],
      end: [2, 0],
      thickness: 0.5,
      material: 'gach',
    },
    {
      id: 't2',
      levelId: level,
      start: [2, 0],
      end: [4, 0],
      thickness: 0.6,
      material: 'gach',
    },
    {
      id: 'r',
      levelId: level,
      start: [4, 0],
      end: [4, 0.3],
      thickness: 0.2,
      material: 'gach',
    },
    {
      id: 'b',
      levelId: level,
      start: [4, 0.3],
      end: [0, 0.3],
      thickness: 0.3,
      material: 'gach',
    },
    {
      id: 'l',
      levelId: level,
      start: [0, 0.3],
      end: [0, 0],
      thickness: 0.2,
      material: 'gach',
    },
  ];
  expect(roomFaces(walls)).toEqual([]);
});
