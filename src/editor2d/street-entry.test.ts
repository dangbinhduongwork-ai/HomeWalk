import { describe, expect, it } from 'vitest';
import { Raycaster, Vector3, PerspectiveCamera } from 'three';
import source from '../../public/samples/nha-6x20-loi-vao-tang-2.json';
import {
  parseHouseFile,
  houseFileSchema,
  type HouseFile,
  type Point2D,
} from '../schema/house-file';
import { slidingTravel, wallLength } from '../schema/geometry';
import { openingFrameRail } from '../view3d/wall-panels';
import { roomMeasurements } from '../schema/surfaces';
import { roomFaces } from './room-topology';
import { siteOutline } from '../schema/site';
import { stairSolids } from '../view3d/stair-layout';
import { changeStreetHeight, streetEntry } from '../schema/street-entry';
import { generateSheets } from '../blueprint/sheets';
import { defaultCut } from '../blueprint/plan';
import { measureHouse } from '../takeoff/quantities';
import { entryView } from '../view3d/view-controls';
import { HouseScene } from '../view3d/house-scene';
import {
  createWalkWorld,
  currentRoom,
  entranceSpawn,
  isSafePosition,
  movePlayer,
  roomDestination,
  stairApproach,
  utilityView,
} from '../view3d/walk/navigation';
import { doorSwingSign, planBounds, sameRoom } from './geometry';
import { encodeHouse } from './house-store';
import { movePlan } from './plan-move';
import { linkedSample } from './samples';

const house = parseHouseFile(source);
const entry = streetEntry(house)!;

function route(h: HouseFile) {
  const world = createWalkWorld(h);
  const spawn = entranceSpawn(world)!;
  let pos = spawn.position;
  return {
    spawn,
    go(x: number, y: number) {
      pos = movePlayer(world, pos, [x - pos.point[0], y - pos.point[1]]);
      expect(pos.point).toEqual([expect.closeTo(x), expect.closeTo(y)]);
      return { ...pos, room: currentRoom(world, pos)?.id };
    },
  };
}

describe('street entrance to the upstairs living room', () => {
  it('keeps a two-storey 6 x 20 house and its original room sequence', () => {
    expect(linkedSample('?mau=nha-6x20-loi-vao-tang-2')?.title).toBe(
      house.meta.name,
    );
    expect(house.levels.map((l) => [l.name, l.elevation])).toEqual([
      ['Tầng 1', 0],
      ['Tầng 2', 3],
    ]);
    expect(
      house.rooms.filter((r) => r.levelId === 'tang-1').map((r) => r.name),
    ).toEqual([
      'Phòng 1',
      'Phòng 2',
      'Phòng 3',
      'Hành lang',
      'Bếp và bàn ăn',
      'Phòng tắm và WC sân sau',
    ]);
    expect(
      house.rooms.filter((r) => r.levelId === 'tang-2').map((r) => r.name),
    ).toEqual([
      'Phòng khách',
      'Phòng ngủ 1',
      'Phòng ngủ 2',
      'Hành lang',
      'Sảnh thang',
      'Ban công',
    ]);
    expect(house.stairs.map((s) => s.railing)).toEqual(['glass', 'glass']);
    expect(
      house.furniture.filter((f) => f.kind === 'glass-railing'),
    ).toHaveLength(6);
    const world = createWalkWorld(house);
    const main = {
      ...house,
      walls: house.walls.filter((w) => !w.id.startsWith('nha-tam-')),
      rooms: house.rooms.filter((r) => r.id !== 't1-tam-wc'),
    };
    expect(planBounds(house, 'tang-1', false, false)?.height).toBeCloseTo(25.2);
    for (const l of house.levels)
      expect(planBounds(main, l.id, false, false)).toEqual({
        left: 0,
        top: 0,
        width: 6,
        height: 20,
      });
    for (const room of house.rooms)
      expect(roomDestination(world, room), room.id).toBeDefined();
    expect(parseHouseFile(JSON.parse(encodeHouse(house)))).toEqual(house);
  });

  it('starts inside each utility space with a clear view toward the rear', () => {
    const world = createWalkWorld(house);
    for (const id of ['t1-tam-wc', 't2-ban-cong']) {
      const room = house.rooms.find((r) => r.id === id)!;
      const center = roomDestination(world, room)!;
      const view = utilityView(world, room, center)!;
      expect(currentRoom(world, view.position)?.id).toBe(id);
      expect(isSafePosition(world, view.position)).toBe(true);
      expect(view.position.point[1]).toBeLessThan(center.point[1]);
      expect(Math.cos(view.yaw)).toBeLessThan(-0.7);
    }
  });

  it('covers both spaces and lets the editor pick fittings under each roof', () => {
    const scene = new HouseScene(house);
    try {
      const down = (x: number, z: number) =>
        new Raycaster(new Vector3(x, 8, z), new Vector3(0, -1, 0));
      const height = (x: number, z: number) => scene.focusPoint(down(x, z))?.y;
      expect(height(1.6, 22)).toBeCloseTo(2.942);
      expect(height(1.6, 25)).toBeCloseTo(2.942);
      expect(height(3, 15)).toBeGreaterThan(6.2);
      expect(height(3, 19.8)).toBeCloseTo(6, 1);
      for (const [id, room] of [
        ['t2-may-giat', 't2-ban-cong'],
        ['t1-lavabo', 't1-tam-wc'],
      ] as const) {
        const item = house.furniture.find((f) => f.id === id)!;
        const ray = down(...item.position);
        scene.showThrough(item.levelId);
        expect(scene.pick(ray)?.id).toBe(room);
        scene.showThrough(item.levelId, true);
        expect(scene.pick(ray)?.id).toBe(item.id);
      }
    } finally {
      scene.dispose();
    }
  });

  it('keeps the full-width tiled courtyard level with the road and the stairs off centre', () => {
    expect(entry.landing).toMatchObject({
      name: 'Sân trước',
      finish: 'tile',
      startHeight: 1,
      endHeight: 1,
    });
    expect(siteOutline(entry.landing)).toEqual([
      [6, -8],
      [6, -5],
      [0, -5],
      [0, -8],
    ]);
    expect(entry.point).toEqual([4.55, -10.5]);
    const { go } = route(house);
    go(4.55, -6.5);
    expect(go(1, -6.5).feet).toBe(1);
    go(4.55, -6.5);
    expect(go(4.55, 1).room).toBe('t2-khach');
    const reversed = structuredClone(house);
    const yard = reversed.site!.find((s) => s.id === entry.landing.id)!;
    [yard.start, yard.end] = [yard.end, yard.start];
    expect(streetEntry(reversed)?.point).toEqual(entry.point);
    yard.width = 5;
    expect(streetEntry(reversed)).toBeUndefined();
    const raised = changeStreetHeight(house, entry, 1.3);
    for (const id of ['chau-san-1', 'lan-can-duoi-phai', 'lan-can-san-vuon'])
      expect(
        raised.furniture.find((item) => item.id === id)?.elevation,
      ).toBeCloseTo(1.3);
  });

  it('admits daylight from the corridors and the rear garden without placing tall furniture in front', () => {
    const windows = house.openings.filter((o) => o.type === 'window');
    for (const wallId of ['t1-hanh-lang', 't2-hanh-lang']) {
      const wall = house.walls.find((w) => w.id === wallId)!;
      const side = windows.filter((o) => o.wallId === wallId);
      expect(side).toHaveLength(2);
      for (const w of side) {
        const y = wall.start[1] + w.offset;
        const furniture = house.furniture.filter(
          (f) =>
            f.levelId === wall.levelId &&
            f.position[0] > 3.6 &&
            f.position[0] < 4.5 &&
            Math.abs(f.position[1] - y) < (w.width + f.size[0]) / 2,
        );
        expect(furniture.length).toBeGreaterThan(0);
        expect(
          furniture.every((f) => (f.elevation ?? 0) + f.size[2] < w.sillHeight),
        ).toBe(true);
      }
    }
    const transom = windows.find((o) => o.wallId === 't1-ngan-1')!;
    const door = house.openings.find((o) => o.id === 't1-cua-1')!;
    expect(transom.offset).toBe(door.offset);
    expect(transom.sillHeight).toBeGreaterThan(door.height);
    const rear = windows.find((o) => o.id === 't1-kinh-bep')!;
    expect(rear.wallId).toBe('t1-sau');
    const center = 0.1 + rear.offset;
    expect(
      house.furniture.find((f) => f.id === 't1-bon-rua')?.position[0],
    ).toBeCloseTo(center);
    for (const f of house.furniture.filter(
      (f) =>
        f.groupId === 'bep-chu-l' &&
        f.position[1] > 19 &&
        (f.elevation ?? 0) + f.size[2] > rear.sillHeight,
    )) {
      const span = f.rotationDeg === 90 ? f.size[1] : f.size[0];
      expect(Math.abs(f.position[0] - center), f.id).toBeGreaterThan(
        (span + rear.width) / 2,
      );
    }
  });

  it('keeps headroom below the high flights in the section, 3D mesh and walkthrough', () => {
    const world = createWalkWorld(house);
    const start = {
      levelId: 'tang-1',
      feet: 0,
      point: [5.18, 14.03] as Point2D,
    };
    const under = movePlayer(world, start, [-1.7, 0]);
    expect(under.point[0]).toBeCloseTo(3.48);
    expect(under.feet).toBe(0);
    expect(under.stairId).toBeUndefined();
    expect(isSafePosition(world, under)).toBe(true);
    expect(
      isSafePosition(world, { ...under, feet: 3, levelId: 'tang-2' }),
    ).toBe(false);
    expect(movePlayer(world, under, [-3, 0]).point[0]).toBeGreaterThan(2.6);
    expect(movePlayer(world, under, [0, -1.5]).point[1]).toBeGreaterThan(13.32);
    expect(movePlayer(world, under, [1.7, 0]).point[0]).toBeCloseTo(5.18);
    const outside = movePlayer(
      world,
      { ...start, point: [6.3, -2.2] },
      [-1.75, 0],
    );
    expect(outside.point[0]).toBeCloseTo(4.55);
    expect(outside.feet).toBe(0);
    expect(movePlayer(world, outside, [0, -2.5]).point[1]).toBeGreaterThan(
      -3.4,
    );
    const scene = new HouseScene(house);
    try {
      for (const [x, y, rise, stair, base] of [
        [4.41, 14.03, 3, house.stairs[0]!, 0],
        [4.55, -1.55, 2, entry.stair, 1],
      ] as const) {
        expect(stairSolids(stair, rise).at(-1)!.bottom).toBeCloseTo(
          rise - stair.treadThickness!,
        );
        const hit = scene.focusPoint(
          new Raycaster(new Vector3(x, 1.6, y), new Vector3(0, 1, 0)),
        );
        expect(hit?.y).toBeCloseTo(base + rise - stair.treadThickness!);
      }
    } finally {
      scene.dispose();
    }
  });

  it('walks straight from the road over each of the twelve stone steps, through the door, and back', () => {
    const { spawn, go } = route(house);
    expect(spawn.position.feet).toBe(1);
    expect(spawn.position.point[0]).toBeCloseTo(4.55);
    expect(Math.cos(spawn.yaw)).toBeCloseTo(-1);
    expect(go(4.55, -5.2).feet).toBe(1);
    for (let i = 0; i < 12; i++) {
      const step = go(4.55, -4.85 + i * 0.3);
      expect(step.feet).toBeCloseTo(1 + (i + 1) / 6);
      expect(step.stairId).toBe(entry.stair.id);
    }
    expect(go(4.55, -0.6)).toMatchObject({ feet: 3, levelId: 'tang-2' });
    expect(go(4.55, 1.3).room).toBe('t2-khach');
    expect(go(4.55, -10.5)).toMatchObject({ feet: 1, levelId: 'tang-1' });
    expect(go(4.55, 1.3).room).toBe('t2-khach');
  });

  it('climbs with the wall on the right, turns left on the landing and exits through the upper guardrail opening', () => {
    const world = createWalkWorld(house);
    const flight = world.stairs.find((f) => f.stair.id === 'thang-chu-u')!;
    const foot = stairApproach(world, flight, true)!;
    const head = stairApproach(world, flight, false)!;
    expect(foot.ascending).toBe(true);
    expect(head.ascending).toBe(false);
    expect(foot.position.point).toEqual([
      expect.closeTo(5.52),
      expect.closeTo(12.77),
    ]);
    expect(head.position.point).toEqual([
      expect.closeTo(5.52),
      expect.closeTo(14.03),
    ]);
    // Local +right is (cos yaw, -sin yaw). The first flight runs
    // toward -X, with the partition at z=12.12 and the turn toward +Z.
    expect(Math.sin(foot.yaw)).toBeCloseTo(1);
    const right: Point2D = [Math.cos(foot.yaw), -Math.sin(foot.yaw)];
    let pos = foot.position;
    const go = (x: number, z: number) => {
      pos = movePlayer(world, pos, [x - pos.point[0], z - pos.point[1]]);
      expect(pos.point).toEqual([expect.closeTo(x), expect.closeTo(z)]);
      return pos;
    };
    for (let i = 0; i < 9; i++) {
      expect(go(4.41 - i * 0.3, 12.77).feet).toBeCloseTo((3 * (i + 1)) / 19);
    }
    const wall = house.walls.find((w) => w.id === 't1-ngan-bep')!;
    expect(
      (wall.start[1] + wall.thickness / 2 - pos.point[1]) * right[1],
    ).toBeCloseTo(0.59);
    const landing = go(1.05, 12.77);
    expect(landing.feet).toBeCloseTo(30 / 19);
    const turned = go(1.05, 14.03);
    expect(turned.feet).toBeCloseTo(landing.feet);
    expect((turned.point[1] - landing.point[1]) * right[1]).toBeLessThan(0);
    for (let i = 0; i < 9; i++) {
      expect(go(2.01 + i * 0.3, 14.03).feet).toBeCloseTo((3 * (11 + i)) / 19);
    }
    expect(go(5.18, 14.03)).toMatchObject({ levelId: 'tang-2', feet: 3 });
    go(5.18, 12.77);
    expect(movePlayer(world, pos, [-1, 0]).point[0]).toBeGreaterThan(4.67);
    expect(go(5.18, 10).levelId).toBe('tang-2');
  });

  it('steps straight onto the descending flight after one right turn and reaches the end room on axis', () => {
    const { go } = route(house);
    const axis = 5.18;
    go(4.55, 2.6);
    go(axis, 2.6);
    expect(go(axis, 10).room).toBe('t2-hanh-lang');
    expect(go(axis, 14.03).room).toBe('t2-sanh');
    // Facing the rear (+y), turning right means walking toward decreasing x.
    expect(go(4.55, 14.03).stairId).toBe('thang-chu-u');
    for (let i = 0; i < 9; i++) {
      const step = go(4.41 - i * 0.3, 14.03);
      expect(step.stairId).toBe('thang-chu-u');
      expect(step.feet).toBeCloseTo((3 * (19 - i)) / 19);
    }
    expect(go(1.05, 14.03).feet).toBeCloseTo(30 / 19);
    expect(go(1.05, 12.77).feet).toBeCloseTo(30 / 19);
    for (let i = 0; i < 9; i++) {
      const step = go(2.01 + i * 0.3, 12.77);
      expect(step.stairId).toBe('thang-chu-u');
      expect(step.feet).toBeCloseTo((3 * (9 - i)) / 19);
    }
    expect(go(axis, 12.77)).toMatchObject({
      feet: 0,
      levelId: 'tang-1',
      room: 't1-bep',
    });
    expect(go(axis, 10).room).toBe('t1-hanh-lang');
    expect(go(axis, 4.3).room).toBe('t1-hanh-lang');
    expect(go(axis, 1.65).room).toBe('t1-phong-1');
    // Walk back to the kitchen and verify each side door independently.
    go(axis, 7.04);
    expect(go(3.02, 7.04).room).toBe('t1-phong-2');
    go(axis, 7.04);
    go(axis, 11.22);
    expect(go(3.02, 11.22).room).toBe('t1-phong-3');
    go(axis, 11.22);
    go(axis, 15.55);
    expect(go(2.39, 15.55).room).toBe('t1-bep');
    go(4.36, 15.55);
    expect(go(4.36, 18.4).room).toBe('t1-bep');
  });

  it('walks from the dining area out through the kitchen and back without hitting the fridge or the leaf', () => {
    const world = createWalkWorld(house);
    let pos = { point: [0.8, 15.55] as Point2D, feet: 0, levelId: 'tang-1' };
    const walk = (x: number, y: number) => {
      pos = movePlayer(world, pos, [x - pos.point[0], y - pos.point[1]]);
      expect(pos).toMatchObject({
        point: [expect.closeTo(x), expect.closeTo(y)],
        feet: 0,
        levelId: 'tang-1',
      });
    };
    walk(0.8, 19.45);
    expect(currentRoom(world, pos)?.id).toBe('t1-bep');
    walk(0.8, 20.5);
    expect(currentRoom(world, pos)).toBeUndefined();
    expect(movePlayer(world, pos, [-0.8, 0]).point[0]).toBeGreaterThan(0.5);
    walk(0.8, 22.2);
    expect(currentRoom(world, pos)?.id).toBe('t1-tam-wc');
    walk(0.8, 23.4);
    walk(2.36, 23.4);
    walk(2.36, 24.58);
    walk(2.36, 23.4);
    walk(0.8, 23.4);
    walk(0.8, 18.45);
    walk(4.36, 18.45);
    expect(currentRoom(world, pos)?.id).toBe('t1-bep');
  });

  it('opens the single glazed leaf onto the rear patio and respects a reversed wall or swing', () => {
    const door = house.openings.find((o) => o.id === 't1-cua-bep-san-sau')!;
    const wall = house.walls.find((w) => w.id === door.wallId)!;
    expect(door).toMatchObject({
      type: 'door',
      wallId: 't1-sau',
      width: 1,
      height: 2.25,
      sillHeight: 0,
      doorSwing: 'outward',
    });
    expect(doorSwingSign(wall, door, house.rooms)).toBe(1);
    expect(
      doorSwingSign(
        { ...wall, start: wall.end, end: wall.start },
        { ...door, offset: 5.1 },
        house.rooms,
      ),
    ).toBe(-1);
    const scene = new HouseScene(house);
    try {
      const openLeaf = () =>
        scene.model
          .getObjectByName('opening:' + door.id)!
          .getObjectByName('door-leaf')!;
      expect(openLeaf().rotation.y).toBeCloseTo(-Math.PI / 2);
      const hit = (x: number, z: number) =>
        scene.focusPoint(
          new Raycaster(new Vector3(x, 2.6, z), new Vector3(0, -1, 0)),
        )?.y;
      expect(hit(0.8, 19.9)).toBeCloseTo(2.25);
      expect(
        scene.focusPoint(
          new Raycaster(new Vector3(0.8, 1.6, 19.9), new Vector3(0, -1, 0)),
        )?.y,
      ).toBeCloseTo(0);
      expect(hit(0.8, 20.5)).toBeCloseTo(0);
      expect(hit(0.334, 20.55)).toBeCloseTo(2.195);
      scene.update({
        ...house,
        openings: house.openings.map((o) =>
          o === door ? { ...o, doorSwing: 'inward' } : o,
        ),
      });
      expect(openLeaf().rotation.y).toBeCloseTo(Math.PI / 2);
      expect(hit(0.334, 20.55)).toBeCloseTo(0);
      expect(hit(0.334, 19.25)).toBeCloseTo(2.195);
    } finally {
      scene.dispose();
    }
  });

  it('reaches both bedrooms and the washer, former WC and drying area on one open balcony', () => {
    const { go } = route(house);
    go(4.55, 2.6);
    go(5.18, 2.6);
    for (const [n, y] of [
      [1, 5.7],
      [2, 9.3],
    ] as const) {
      go(5.18, y);
      expect(go(3.56, y).room).toBe('t2-ngu-' + n);
      go(5.18, y);
    }
    go(5.18, 15.26);
    expect(go(1.45, 15.26).room).toBe('t2-ban-cong');
    expect(go(1.45, 16.37).room).toBe('t2-ban-cong');
    expect(go(3.98, 16.69).room).toBe('t2-ban-cong');
    expect(go(3.98, 18.5).room).toBe('t2-ban-cong');
    expect(
      house.furniture.filter((f) => f.kind === 'toilet').map((f) => f.levelId),
    ).toEqual(['tang-1']);
    expect(house.rooms.some((r) => r.id === 't2-ve-sinh')).toBe(false);
  });

  it('keeps the three glass balcony edges solid to the walker and excludes them from masonry and paint', () => {
    const rails = house.walls.filter((w) => w.material === 'glass-railing');
    expect(rails).toHaveLength(3);
    const world = createWalkWorld(house);
    const from = { point: [3, 16.4] as Point2D, levelId: 'tang-2', feet: 3 };
    expect(movePlayer(world, from, [4, 0]).point[0]).toBeCloseTo(5.6, 1);
    const lines = measureHouse(house).lines;
    const balcony = lines.find(
      (line) => line.item === 'glassRail' && line.detail === 'Theo biên sàn',
    )!;
    expect(balcony.total).toBeCloseTo((5.8 + 5.1 * 2) * 1.1);
    const solid = measureHouse({
      ...house,
      walls: house.walls.map((w) =>
        rails.includes(w) ? { ...w, material: 'son' } : w,
      ),
    }).lines;
    for (const [item, factor] of [
      ['wallVolume', 0.2],
      ['wallPaint', 2],
    ] as const) {
      const line = lines.find((l) => l.item === item && !l.detail)!;
      expect(
        solid.find((l) => l.key === line.key)!.total - line.total,
      ).toBeCloseTo(factor * balcony.total);
    }
  });

  it('encloses the back of the stair with a solid base, three fixed panes and an unobstructed corridor', () => {
    const wall = house.walls.find((w) => w.id === 't2-ra-ban-cong')!;
    const cuts = house.openings.filter((o) => o.wallId === wall.id);
    const glass = cuts.filter((o) => o.type === 'window');
    const door = cuts.find((o) => o.type === 'door')!;
    expect(door.doorStyle).toBe('sliding');
    expect(door.doorSwing).toBeUndefined();
    expect(wall.start[0] + door.offset).toBeCloseTo(5.18);
    expect(
      door.width - 2 * openingFrameRail(door.width, door.height),
    ).toBeCloseTo(1.07);
    expect(glass).toHaveLength(3);
    const world = createWalkWorld(house);
    const scene = new HouseScene(house);
    const towardsStair = (x: number, y: number) =>
      scene.focusPoint(
        new Raycaster(new Vector3(x, y, 15.8), new Vector3(0, 0, -1)),
      )?.z;
    try {
      for (const window of glass) {
        expect(window.sillHeight).toBeCloseTo(1.15);
        expect(window.sillHeight + window.height).toBeCloseTo(door.height);
        const x = wall.start[0] + window.offset;
        expect(towardsStair(x, 4)).toBeCloseTo(14.9);
        expect(towardsStair(x, 4.8)).toBeCloseTo(14.8);
      }
      for (const x of [0.5, 1.2, 2.4, 3.8, 4.54]) {
        const from = {
          point: [x, 15.5] as Point2D,
          feet: 3,
          levelId: 'tang-2',
        };
        const stopped = movePlayer(world, from, [0, -1.6]);
        expect(stopped.point[1]).toBeGreaterThanOrEqual(15.09);
        expect(stopped.stairId).toBeUndefined();
      }
      const doorAt = (z: number, levelId = 'tang-2') => {
        scene.positionSlidingDoors({ levelId, point: [5.18, z] });
        return towardsStair(5.18, 4.6);
      };
      expect(doorAt(17.35)).toBeCloseTo(14.945);
      expect(doorAt(14.8, 'tang-1')).toBeCloseTo(14.945);
      for (const z of [14.3, 14.8, 15.3]) {
        // On this axis the ray passes all the way out of the front door.
        expect(doorAt(z)).toBeUndefined();
        expect(towardsStair(3.84, 4.6)).toBeCloseTo(14.945);
      }
      scene.positionSlidingDoors();
      expect(towardsStair(5.18, 4.6)).toBeCloseTo(14.945);
      const balcony = {
        point: [5.18, 16] as Point2D,
        feet: 3,
        levelId: 'tang-2',
      };
      const hall = movePlayer(world, balcony, [0, -1.97]);
      expect(hall.point[1]).toBeCloseTo(14.03);
      expect(movePlayer(world, hall, [-0.8, 0]).stairId).toBe('thang-chu-u');
    } finally {
      scene.dispose();
    }
  });

  it('parks a sliding leaf along available wall space and rejects an impossible track or swing', () => {
    const wall = house.walls.find((w) => w.id === 't2-ra-ban-cong')!;
    const door = house.openings.find((o) => o.id === 't2-cua-ban-cong')!;
    const length = wallLength(wall);
    expect(slidingTravel(length, door, house.openings)).toBeCloseTo(-1.34);
    expect(slidingTravel(0, door, [])).toBe(0);
    expect(
      slidingTravel(2, { ...door, width: 1, offset: 1.5 - 1e-12 }, []),
    ).toBeCloseTo(-1);
    expect(
      slidingTravel(length, { ...door, offset: length - door.offset }, []),
    ).toBeCloseTo(1.34);
    expect(
      slidingTravel(length, door, [{ ...door, id: 'adjacent', offset: 3.6 }]),
    ).toBe(0);
    for (const invalid of [
      { ...door, width: 3.2, offset: 2.9 },
      { ...door, doorSwing: 'outward' },
      { ...door, type: 'window' },
    ]) {
      expect(
        houseFileSchema.safeParse({ ...house, openings: [invalid] }).success,
      ).toBe(false);
    }
  });

  it('matches the interior wall faces and allocates the whole front bay to the room furthest from the lower landing', () => {
    for (const level of house.levels) {
      const faces = roomFaces(
        house.walls.filter((w) => w.levelId === level.id),
      );
      for (const room of house.rooms.filter((r) => r.levelId === level.id)) {
        expect(
          faces.some((f) => sameRoom(f.polygon, room.polygon)),
          room.id,
        ).toBe(true);
      }
    }
    const areas = roomMeasurements(house);
    expect(areas.get('t1-tam-wc')?.floorArea).toBeCloseTo(8.99);
    expect(areas.get('t2-ban-cong')?.floorArea).toBeCloseTo(27.44);
    expect(areas.get('t1-phong-1')?.floorArea).toBeCloseTo(5.6 * 3.6);
    expect(areas.get('t1-hanh-lang')?.floorArea).toBeCloseTo(1.24 * 8.14);
    expect(areas.get('t1-phong-2')?.floorArea).toBeCloseTo(4.24 * 3.92);
    expect(areas.get('t1-phong-3')?.floorArea).toBeCloseTo(4.24 * 4.1);
  });

  it.each([0.6, 1.12, 2.4])(
    'frames the street, steps and upper doorway at aspect ratio %s',
    (aspect) => {
      const camera = new PerspectiveCamera(38, aspect, 0.01, 200);
      const { target, position } = entryView(
        entry,
        planBounds(house, 'tang-1', false, false)!,
        0,
        house.levels[1]!,
        camera,
        0.7,
      );
      camera.position.copy(position);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      for (const [x, y, z] of [
        [0, 1, -8],
        [6, 1, -8],
        [5.45, 5.55, 0],
        [0, 6.3, 0],
        [6, 6.3, 0],
        [3.5, 3, -1.4],
      ] as const) {
        const p = new Vector3(x, y, z).project(camera);
        expect(Math.abs(p.x)).toBeLessThan(1);
        expect(Math.abs(p.y)).toBeLessThan(0.7);
      }
    },
  );
  it('matches visible steps, apron and porch to the walk heights', () => {
    const scene = new HouseScene(house);
    const hit = (z: number) =>
      scene.focusPoint(
        new Raycaster(new Vector3(4.55, 4.5, z), new Vector3(0, -1, 0)),
      )?.y;
    expect(hit(-5.6)).toBeCloseTo(1);
    for (let i = 0; i < 12; i++)
      expect(hit(-4.85 + i * 0.3)).toBeCloseTo(1 + (i + 1) / 6);
    expect(hit(-0.7)).toBeCloseTo(3);
    // Check that the rendered opening also exposes the landing and both flights.
    const surface = (x: number, z: number) =>
      scene.focusPoint(
        new Raycaster(new Vector3(x, 4.5, z), new Vector3(0, -1, 0)),
      )?.y;
    expect(surface(5.18, 14.03)).toBeCloseTo(3);
    expect(surface(4.11, 14.03)).toBeCloseTo(54 / 19);
    expect(surface(1.05, 13.4)).toBeCloseTo(30 / 19);
    expect(surface(4.41, 12.77)).toBeCloseTo(3 / 19);
    scene.dispose();
  });

  it('moves the whole entrance, updates the road and foot landing together, and rejects an invalid rise', () => {
    const moved = movePlan(house, 'tang-1', 'house', [2, 3]);
    expect(streetEntry(moved)?.point).toEqual([
      expect.closeTo(6.55),
      expect.closeTo(-7.5),
    ]);
    const changed = parseHouseFile(changeStreetHeight(house, entry, 1.2, 11));
    expect(streetEntry(changed)?.landing.endHeight).toBe(1.2);
    expect(
      changed.furniture.find((f) => f.id === 'lan-can-duoi-trai')?.elevation,
    ).toBeCloseTo(1.2);
    const upperRail = house.furniture.find(
      (f) => f.id === 'lan-can-tren-trai',
    )!;
    expect(upperRail.kind).toBe('glass-railing');
    expect(changed.furniture).toContainEqual(upperRail);
    expect(route(changed).go(4.55, -4.95).feet).toBeCloseTo(1.2 + 1.8 / 11);
    expect(route(changed).go(4.55, 0.8).room).toBe('t2-khach');
    for (const height of [-1, 3 - 1e-10, 3, 4])
      expect(
        houseFileSchema.safeParse(changeStreetHeight(house, entry, height))
          .success,
      ).toBe(false);
    const separated = structuredClone(house);
    separated.stairs[1]!.position[1] += 0.2;
    expect(streetEntry(separated)).toBeUndefined();
    const world = createWalkWorld(house);
    const lawn = { point: [3, -4] as Point2D, levelId: 'tang-1', feet: 0 };
    expect(movePlayer(world, lawn, [2, 0]).point[0]).toBeLessThan(3.5);
  });

  it('counts two flights with different rises, and cuts the default section through the exterior flight', () => {
    expect(measureHouse(house).stairs.map((s) => s.rise)).toEqual([3, 2]);
    expect(defaultCut(house)?.[0][0]).toBe(4.55);
    const sheets = generateSheets(house, {
      paper: 'A3',
      scale: 125,
      date: '13/12/2026',
    });
    expect(sheets.filter((s) => !s.fits).map((s) => s.id)).toEqual([]);
    for (const plan of sheets.filter((s) => s.plan)) {
      expect(plan.svg.match(/data-rail="thang-chu-u"/g)).toHaveLength(2);
      expect(plan.svg).toContain('data-dimension="6000"');
      expect(plan.svg).toContain('data-dimension="20000"');
    }
    expect(sheets.find((s) => s.id === 'plan:tang-2')!.svg).toContain(
      'data-slider="t2-cua-ban-cong"',
    );
    const lower = sheets.find((s) => s.id === 'plan:tang-1')!;
    expect(lower.svg).toContain('data-dimension="1800"');
    expect(lower.svg).toContain('data-dimension="3400"');
    const cut = sheets.find((s) => s.id === 'section')!.svg;
    expect(cut).toContain('data-elevation="+1000"');
    expect(cut).toContain('data-elevation="+3000"');
    for (const strip of house.site!.filter((s) => s.id !== 'san-sau-bep'))
      expect(cut).toContain('data-section-site="' + strip.id + '"');
    expect(cut).not.toContain('data-section-site="san-sau-bep"');
    expect(sheets.find((s) => s.id === 'plan:tang-1')!.svg).toContain(
      'data-site="san-sau-bep"',
    );
    const rearCut = generateSheets(house, {
      paper: 'A3',
      scale: 100,
      date: '13/12/2026',
      cut: [
        [0.8, 23],
        [0.8, -12],
      ],
    });
    expect(rearCut.find((s) => s.id === 'section')!.svg).toContain(
      'data-section-site="san-sau-bep"',
    );
  });
});
