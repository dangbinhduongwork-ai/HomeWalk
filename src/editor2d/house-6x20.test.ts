import { describe, expect, it } from 'vitest';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import data from '../../public/samples/nha-6x20-tang-am.json';
import { generateSheets } from '../blueprint/sheets';
import { furnitureFootprint } from '../schema/furniture';
import { parseHouseFile, type Point2D } from '../schema/house-file';
import { overlapArea } from '../schema/polygons';
import { groundLayout, lawnGeometry } from '../view3d/landscape';
import {
  createWalkWorld,
  currentRoom,
  entranceSpawn,
  movePlayer,
  roomDestination,
} from '../view3d/walk/navigation';
import { planBounds, sameRoom } from './geometry';
import { roomFaces } from './room-topology';
import { linkedSample } from './samples';

const house = parseHouseFile(data);
const world = createWalkWorld(house);

describe('6 × 20 m house with a basement', () => {
  it('loads the intended sample and links every room to the inside of its walls', () => {
    expect(linkedSample('?mau=nha-6x20-tang-am')?.title).toBe('Nhà 6 × 20 m');
    expect(linkedSample('?mau=other')).toBeUndefined();
    expect(house.levels.map((l) => l.elevation)).toEqual([0, -3]);
    for (const { id } of house.levels) {
      expect(planBounds(house, id, true)).toEqual({
        left: 0,
        top: 0,
        width: 6,
        height: 20,
      });
      const faces = roomFaces(house.walls.filter((w) => w.levelId === id));
      const rooms = house.rooms.filter((r) => r.levelId === id);
      expect(faces).toHaveLength(rooms.length);
      for (const room of rooms) {
        expect(
          faces.some((f) => sameRoom(f.polygon, room.polygon)),
          room.id,
        ).toBe(true);
        expect(roomDestination(world, room), room.id).toBeDefined();
      }
    }
  });

  it('keeps furniture in its room and leaves clearances between solid pieces', () => {
    const pieces = house.furniture.map((item) => {
      const points = furnitureFootprint(item);
      return {
        ...item,
        polygon: [...points, points[0]!],
        base: item.elevation ?? 0,
      };
    });
    for (const [i, a] of pieces.entries()) {
      const areas = house.rooms
        .filter((r) => r.levelId === a.levelId)
        .map((r) => overlapArea(r.polygon, a.polygon));
      expect(Math.max(...areas), a.id).toBeCloseTo(a.size[0] * a.size[1], 5);
      for (const b of pieces.slice(0, i)) {
        if (
          a.levelId !== b.levelId ||
          a.base >= b.base + b.size[2] ||
          b.base >= a.base + a.size[2]
        )
          continue;
        expect(
          overlapArea(a.polygon, b.polygon),
          a.id + ' / ' + b.id,
        ).toBeLessThan(1e-6);
      }
    }
  });

  it('can walk from the front door through both halls, down and back up the U stair', () => {
    let pos = entranceSpawn(world)!.position;
    const go = ([x, y]: Point2D, room?: string) => {
      pos = movePlayer(world, pos, [x - pos.point[0], y - pos.point[1]]);
      expect(pos.point).toEqual([expect.closeTo(x), expect.closeTo(y)]);
      if (room) expect(currentRoom(world, pos)?.id).toBe(room);
    };
    expect(currentRoom(world, pos)?.id).toBe('t1-khach');
    go([5.15, 2.5]);
    for (const [i, y] of [6.02, 10.07].entries()) {
      go([5.15, y], 't1-hanh-lang');
      go([3.71, y], 't1-ngu-' + (i + 1));
      go([5.15, y]);
    }
    go([5.15, 16.69]);
    go([3.8, 16.69], 't1-ve-sinh');
    go([5.15, 16.69]);
    go([5.15, 18.88], 't1-ban-cong');
    go([5.15, 13.95]);
    const stairs: Point2D[] = [
      [2.18, 13.95],
      [2.18, 17.34],
      [0.92, 17.34],
      [0.92, 13.95],
    ];
    for (const point of stairs) go(point);
    expect(pos.feet).toBe(-3);
    go([5.15, 13.95], 'am-bep');
    for (const [i, y] of [12.4, 8, 3.6].entries()) {
      go([5.15, y], 'am-hanh-lang');
      go([3.65, y], 'am-phong-' + (3 - i));
      go([5.15, y]);
    }
    go([5.15, 13.95]);
    for (const point of stairs.reverse()) go(point);
    expect(pos.feet).toBe(0);
    expect(currentRoom(world, pos)?.id).toBe('t1-sanh');
  });

  it('raises the lawn to street level without covering the stair opening', () => {
    const { y, holes } = groundLayout(house, '');
    expect(y).toBeCloseTo(-0.012);
    const ground = new Mesh(
      lawnGeometry(holes, new Vector3(3, 0, 10), 100),
      new MeshBasicMaterial(),
    );
    const hits = (x: number, z: number) =>
      new Raycaster(
        new Vector3((x - 3) / 100, 1, (z - 10) / 100),
        new Vector3(0, -1, 0),
      ).intersectObject(ground);
    expect(hits(1.55, 16.25)).toHaveLength(0);
    expect(hits(7, 5).length).toBeGreaterThan(0);
    expect(groundLayout(house, 'tang-am')).toEqual({ y: -3.012, holes: [] });
    ground.geometry.dispose();
    ground.material.dispose();
  });

  it('prints both floor plans with their true outside dimensions', () => {
    const plans = generateSheets(house, {
      paper: 'A3',
      scale: 100,
      date: '13/12/2026',
    }).filter((s) => s.plan);
    expect(plans).toHaveLength(2);
    for (const plan of plans) {
      expect(plan.fits).toBe(true);
      expect(plan.svg).toContain('data-dimension="6000"');
      expect(plan.svg).toContain('data-dimension="20000"');
    }
  });
});
