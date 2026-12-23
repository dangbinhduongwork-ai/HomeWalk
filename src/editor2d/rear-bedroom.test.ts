import { expect, it } from 'vitest';
import { generateSheets } from '../blueprint/sheets';
import { roomMeasurements } from '../schema/surfaces';
import { measureHouse } from '../takeoff/quantities';
import {
  createWalkWorld,
  currentRoom,
  entranceSpawn,
  isSafePosition,
  movePlayer,
  roomDestination,
} from '../view3d/walk/navigation';
import { checkDesign } from './design-check';
import { roomFaces } from './room-topology';
import { sameRoom } from './geometry';
import { bedroomId } from './rear-bedroom';
import { featuredHouse, linkedSample, loadSample, tourLink } from './samples';

it('keeps the original house and replaces the rear balcony only in the new sample', async () => {
  const original = featuredHouse(),
    sample = await loadSample(bedroomId);
  expect(linkedSample(tourLink(bedroomId))?.title).toBe(sample.meta.name);
  expect(original.rooms.some((r) => r.id === 't2-ban-cong')).toBe(true);
  expect(original.furniture.some((f) => f.kind === 'drying-rack')).toBe(true);
  expect(sample.rooms.filter((r) => r.id !== 't2-ngu-3')).toEqual(
    original.rooms.filter((r) => r.id !== 't2-ban-cong'),
  );
  expect(sample.stairs).toEqual(original.stairs);
  expect(sample.site).toEqual(original.site);
  expect(sample.meta.landscape).toEqual(original.meta.landscape);
  expect(sample.furniture.filter((f) => f.levelId === 'tang-1')).toEqual(
    original.furniture.filter((f) => f.levelId === 'tang-1'),
  );
  expect(JSON.stringify(sample)).not.toMatch(
    /ban-cong|Ban công|giặt|giàn phơi|drying-rack|washer|mai-tre/i,
  );
  expect(
    sample.furniture.filter((f) => f.kind === 'bed' && f.levelId === 'tang-2'),
  ).toHaveLength(3);
  expect(checkDesign(sample)).toEqual([]);
});

it('encloses the full 27.44 square metres and shows the third bedroom in the drawings', async () => {
  const house = await loadSample(bedroomId);
  const bedroom = house.rooms.find((r) => r.id === 't2-ngu-3')!;
  const faces = roomFaces(
    house.walls.filter((w) => w.levelId === bedroom.levelId),
  );
  expect(faces.some((f) => sameRoom(f.polygon, bedroom.polygon))).toBe(true);
  expect(roomMeasurements(house).get(bedroom.id)?.floorArea).toBeCloseTo(27.44);
  expect(roomMeasurements(house).get(bedroom.id)?.ceilingArea).toBeCloseTo(
    27.44,
  );
  expect(
    house.openings.filter(
      (o) => o.wallId.startsWith('t2-tuong-ngu-3') && o.type === 'window',
    ),
  ).toHaveLength(2);
  expect(
    measureHouse(house).lines.some(
      (l) => l.item === 'glassRail' && l.detail === 'Theo biên sàn',
    ),
  ).toBe(false);
  const sheets = generateSheets(house, {
    paper: 'A3',
    scale: 125,
    date: '23/12/2026',
  });
  const plan = sheets.find((s) => s.id === 'plan:tang-2')!;
  expect(plan.svg).toContain('Phòng ngủ 3');
  expect(plan.svg).not.toContain('Ban công');
  expect(sheets.every((s) => s.fits)).toBe(true);
});

it('walks from the road along the upstairs hall into the new room and back past the landing', async () => {
  const world = createWalkWorld(await loadSample(bedroomId));
  let position = entranceSpawn(world)!.position;
  const walk = (x: number, z: number) => {
    position = movePlayer(world, position, [
      x - position.point[0],
      z - position.point[1],
    ]);
    expect(position.point).toEqual([expect.closeTo(x), expect.closeTo(z)]);
    return currentRoom(world, position)?.id;
  };
  walk(4.55, 2.6);
  walk(5.18, 2.6);
  expect(walk(5.18, 13.7)).toBe('t2-sanh');
  expect(walk(5.18, 16.2)).toBe('t2-ngu-3');
  expect(walk(4.1, 16.2)).toBe('t2-ngu-3');
  expect(walk(4.1, 18.9)).toBe('t2-ngu-3');
  walk(4.1, 16.2);
  walk(5.18, 16.2);
  expect(walk(5.18, 13.7)).toBe('t2-sanh');
  const spot = roomDestination(
    world,
    world.house.rooms.find((r) => r.id === 't2-ngu-3')!,
  )!;
  expect(isSafePosition(world, spot)).toBe(true);
  expect(currentRoom(world, spot)?.id).toBe('t2-ngu-3');
});
