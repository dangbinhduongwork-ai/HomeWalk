import { describe, expect, it } from 'vitest';
import sample from '../../../public/samples/nha-ong-5x20.json';
import type { HouseFile, Point2D } from '../../schema/house-file';
import { parseHouseFile } from '../../schema/house-file';
import { isBlocked, PLAYER_RADIUS, wallBarriers } from './collision';
import { movePlan } from '../../editor2d/plan-move';
import { movementVelocity, WALK_STEP } from './motion';
import {
  createWalkWorld,
  currentRoom,
  followRoomMove,
  entranceSpawn,
  isSafePosition,
  movePlayer,
  roomDestination,
  stairApproach,
} from './navigation';
import type { WalkPosition, WalkWorld } from './navigation';

function walkTo(world: WalkWorld, from: WalkPosition, point: Point2D) {
  return movePlayer(world, from, [
    point[0] - from.point[0],
    point[1] - from.point[1],
  ]);
}

const house = parseHouseFile(sample);
const sampleWorld = createWalkWorld(house);

describe('wall collision', () => {
  const walls: HouseFile['walls'] = [
    {
      id: 'wall',
      levelId: 'tang-1',
      start: [0, 0],
      end: [10, 0],
      thickness: 0.2,
      material: 'paint',
    },
  ];
  const model: HouseFile = {
    ...house,
    walls,
    rooms: [],
    openings: [],
    stairs: [],
  };
  const walk = (world: WalkWorld, x: number) =>
    walkTo(world, { point: [x, -2], feet: 0, levelId: 'tang-1' }, [x, 2]);

  it('stops a long movement at the wall and ignores walls below the player', () => {
    const world = createWalkWorld(model);
    expect(walk(world, 5).point[1]).toBeCloseTo(-0.3);
    expect(
      walkTo(world, { point: [5, -2], feet: 3.4, levelId: 'tang-2' }, [5, 2])
        .point,
    ).toEqual([5, expect.closeTo(2)]);
  });

  it('passes centered doors and blocks glass, door jambs and doors too low to walk through', () => {
    const opening = { wallId: 'wall', width: 1, height: 2.1, sillHeight: 0 };
    const world = createWalkWorld({
      ...model,
      openings: [
        { ...opening, id: 'door', type: 'door', offset: 2 },
        { ...opening, id: 'window', type: 'window', offset: 5 },
        { ...opening, id: 'low-door', type: 'door', offset: 8, height: 1.5 },
      ],
    });
    expect(walk(world, 2).point[1]).toBeCloseTo(2);
    expect(walk(world, 5).point[1]).toBeCloseTo(-0.3);
    expect(walk(world, 8).point[1]).toBeCloseTo(-0.3);
    expect(walk(world, 2.48).point[1]).toBeLessThan(0);
  });

  it('slides along a diagonal wall and stops at a joined corner', () => {
    const diagonal = createWalkWorld({
      ...model,
      walls: model.walls.map((wall) => ({ ...wall, end: [10, 10] })),
    });
    const slide = walkTo(
      diagonal,
      { point: [3, 2], feet: 0, levelId: 'tang-1' },
      [5, 7],
    );
    expect(slide.point[0]).toBeGreaterThan(5);
    expect((slide.point[0] - slide.point[1]) / Math.SQRT2).toBeCloseTo(0.3);

    const corner = createWalkWorld({
      ...model,
      walls: [
        ...walls,
        {
          id: 'side',
          levelId: 'tang-1',
          start: [10, 0],
          end: [10, 10],
          thickness: 0.2,
          material: 'paint',
        },
      ],
    });
    const stopped = walkTo(
      corner,
      { point: [8, 2], feet: 0, levelId: 'tang-1' },
      [12, -2],
    );
    expect(stopped.point).toEqual([expect.closeTo(9.7), expect.closeTo(0.3)]);
  });

  it('handles zero-length segments and floating-point contact', () => {
    const [wall] = walls;
    if (!wall) throw new Error('Wall fixture unavailable');
    expect(
      wallBarriers({ ...model, walls: [{ ...wall, end: [...wall.start] }] }),
    ).toEqual([]);
    const barrier = {
      start: [0, 0],
      end: [0, 0],
      halfThickness: 0.1,
      bottom: 0,
      top: 3,
    } satisfies ReturnType<typeof wallBarriers>[number];
    const contact = PLAYER_RADIUS + barrier.halfThickness;
    expect(isBlocked([contact - 1e-12, 0], 0, [barrier])).toBe(false);
    expect(isBlocked([contact - 1e-4, 0], 0, [barrier])).toBe(true);
  });
});

describe('sample house walkthrough', () => {
  it('starts at the entrance, walks through the interior doors and stops at the rear window', () => {
    const spawn = entranceSpawn(sampleWorld)!;
    expect(spawn.position.point).toEqual([2.5, expect.closeTo(0.55)]);
    expect(Math.cos(spawn.yaw)).toBeCloseTo(-1);
    let position = walkTo(sampleWorld, spawn.position, [2.5, 8]);
    expect(currentRoom(sampleWorld, position)?.id).toBe('bep');
    const blocked = walkTo(sampleWorld, position, [2.5, 9.5]);
    expect(blocked.point[1]).toBeCloseTo(8.875);
    expect(
      isSafePosition(sampleWorld, { ...position, point: [2.5, 9.5] }),
    ).toBe(false);
    position = walkTo(sampleWorld, position, [1.3, 8.4]);
    position = walkTo(sampleWorld, position, [1.3, 10.5]);
    position = walkTo(sampleWorld, position, [2.2, 10.5]);
    position = walkTo(sampleWorld, position, [2.2, 18]);
    expect(currentRoom(sampleWorld, position)?.id).toBe('ngu-1');
    position = walkTo(sampleWorld, position, [2.5, 19]);
    position = walkTo(sampleWorld, position, [2.5, 22]);
    expect(position.point[1]).toBeCloseTo(19.6);
  });

  it('climbs the rendered treads, reaches level two and descends the same stair', () => {
    const lower: WalkPosition = {
      point: [0.95, 12],
      feet: 0,
      levelId: 'tang-1',
    };
    const mid = walkTo(sampleWorld, lower, [0.95, 13]);
    expect(mid.stairId).toBe('cau-thang-chinh');
    expect(mid.feet).toBeCloseTo((3.4 * 5) / 19);
    const upper = walkTo(sampleWorld, mid, [0.95, 16]);
    expect(upper).toMatchObject({ feet: 3.4, levelId: 'tang-2' });
    expect(upper.stairId).toBeUndefined();
    expect(currentRoom(sampleWorld, upper)?.id).toBe('sanh-t2');
    expect(walkTo(sampleWorld, upper, lower.point)).toMatchObject({
      feet: 0,
      levelId: 'tang-1',
    });
  });

  it('handles rotated stairs with a descending model direction and guards the stairwell sides', () => {
    const rotated = createWalkWorld({
      ...house,
      walls: [],
      rooms: [],
      stairs: [
        {
          id: 'stairs',
          levelId: 'tang-2',
          toLevelId: 'tang-1',
          position: [0, 0],
          length: 4,
          width: 1,
          rotationDeg: 90,
        },
      ],
    });
    const upper: WalkPosition = {
      point: [2.2, 0],
      feet: 3.4,
      levelId: 'tang-2',
    };
    const mid = walkTo(rotated, upper, [0, 0]);
    expect(mid.stairId).toBe('stairs');
    expect(mid.feet).toBeGreaterThan(0);
    expect(mid.feet).toBeLessThan(3.4);
    const side = walkTo(rotated, mid, [0, 1]);
    expect(side.stairId).toBe('stairs');
    expect(side.point[1]).toBeCloseTo(0.5);
    expect(walkTo(rotated, side, [-2.2, 0.4])).toMatchObject({
      feet: 0,
      levelId: 'tang-1',
    });
    const outside = { ...upper, point: [0, 1] satisfies Point2D };
    expect(walkTo(rotated, outside, [0, 0]).point[1]).toBeGreaterThanOrEqual(
      0.5,
    );
  });

  it('finds safe teleport destinations on each floor, including the concave stair hall', () => {
    for (const room of house.rooms) {
      const position = roomDestination(sampleWorld, room)!;
      expect(currentRoom(sampleWorld, position)?.id).toBe(room.id);
      expect(isSafePosition(sampleWorld, position)).toBe(true);
    }
  });
});

it('accelerates and decelerates smoothly, with normalized diagonal running speed', () => {
  let velocity = movementVelocity([0, 0], [0, 1], Math.PI, false, WALK_STEP);
  expect(velocity[1]).toBeCloseTo(10 * WALK_STEP);
  for (let tick = 0; tick < 120; tick++)
    velocity = movementVelocity(velocity, [1, 1], 0, true, WALK_STEP);
  expect(Math.hypot(...velocity)).toBeCloseTo(3.4);
  const braking = movementVelocity(velocity, [0, 0], 0, false, WALK_STEP);
  expect(Math.hypot(...braking)).toBeCloseTo(3.4 - 14 * WALK_STEP);
});

import { stairGeometryData } from '../../schema/model-geometry';
import { stairTransform, stairTravel } from '../../schema/stair-layout';
import { stairDefaultSize } from '../../editor2d/edits';
it.each([
  ['straight', {}],
  ['l-shape', {}],
  ['u-shape', {}],
  ['spiral', {}],
  ['l-shape', { steps: 21, mirrored: true, landing: 0.85, flightSteps: 8 }],
  [
    'u-shape',
    {
      steps: 21,
      mirrored: true,
      landing: 0.85,
      flightSteps: 8,
      gap: 0.16,
      treadThickness: 0.07,
    },
  ],
  ['spiral', { steps: 21, sweep: 240, treadThickness: 0.07 }],
] as const)(
  'climbs and descends all rendered treads on a rotated %s stair with %o',
  (style, options) => {
    const stair = {
      ...house.stairs[0]!,
      ...stairDefaultSize(style),
      rotationDeg: 33,
      style,
      ...options,
    };
    const world = createWalkWorld({
      ...house,
      stairs: [stair],
      openings: [],
      walls: [],
      rooms: [],
      furniture: [],
    });
    const data = stairGeometryData(stair, 3.4);
    const travel = stairTravel(stair, 3.4);
    const { world: at } = stairTransform(stair);
    const steps = data.spiral
      ? data.spiral.wedges.map((w) => {
          const a = (w.startAngle + w.endAngle) / 2;
          return at([Math.cos(a) * 0.62, Math.sin(a) * 0.62]);
        })
      : data.boxes.map((b) => at([b.x, b.z]));
    const path = [
      travel.landing(true, 0.25),
      ...steps,
      travel.landing(false, 0.25),
    ];
    let p: WalkPosition = { point: path[0]!, feet: 0, levelId: 'tang-1' };
    for (const [i, target] of path.entries()) {
      p = walkTo(world, p, target);
      if (i > 0 && i < path.length - 1)
        expect(p.feet).toBeCloseTo(travel.heights[i - 1]!);
    }
    expect(p.levelId).toBe('tang-2');
    for (const target of path.reverse()) p = walkTo(world, p, target);
    expect(p.levelId).toBe('tang-1');
    expect(p.feet).toBe(0);
  },
);

it('retains the local walking position after a house move and undo', () => {
  const room = house.rooms.find((r) => r.id === 'bep')!;
  const current = roomDestination(sampleWorld, room)!;
  const shifted = movePlan(house, room.levelId, 'house', [18.1, -13.4]);
  const nextWorld = createWalkWorld(shifted);
  const moved = followRoomMove(sampleWorld, shifted, current);
  expect(currentRoom(nextWorld, moved)?.id).toBe(room.id);
  expect(isSafePosition(nextWorld, moved)).toBe(true);
  const original = followRoomMove(nextWorld, house, moved);
  expect(original.point[0]).toBeCloseTo(current.point[0], 9);
  expect(original.point[1]).toBeCloseTo(current.point[1], 9);
});

it('allows entering stacked stairs on an intermediate floor without blocking the upper flight', () => {
  const threeLevel: HouseFile = {
    version: 1,
    meta: { name: 'Three', northAngleDeg: 90 },
    levels: [
      { id: 'l1', name: 'T1', elevation: 0, height: 3, floorThickness: 0.2 },
      { id: 'l2', name: 'T2', elevation: 3, height: 3, floorThickness: 0.2 },
      { id: 'l3', name: 'T3', elevation: 6, height: 3, floorThickness: 0.2 },
    ],
    walls: [],
    openings: [],
    rooms: [],
    furniture: [],
    stairs: [
      {
        id: 's1',
        levelId: 'l1',
        toLevelId: 'l2',
        position: [2, 3],
        rotationDeg: 0,
        width: 1,
        length: 3,
      },
      {
        id: 's2',
        levelId: 'l2',
        toLevelId: 'l3',
        position: [2, 3],
        rotationDeg: 0,
        width: 1,
        length: 3,
      },
    ],
  };
  const world = createWalkWorld(threeLevel);
  const flight2 = world.stairs.find((s) => s.stair.id === 's2')!;
  const approach = stairApproach(world, flight2, true);
  expect(approach).toBeDefined();
  const entered = walkTo(world, approach!.position, [2, 1.6]);
  expect(entered.stairId).toBe('s2');
});
