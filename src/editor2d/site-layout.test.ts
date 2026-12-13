import { describe, it, expect } from 'vitest';
import { Raycaster, Vector3 } from 'three';
import sample from '../../public/samples/nha-6x20-tang-am.json';
import {
  parseHouseFile,
  houseFileSchema,
  type Point2D,
} from '../schema/house-file';
import { siteAt, siteHeight, siteOutline, stripAxes } from '../schema/site';
import {
  frontageSettings,
  makeStrip,
  setFrontage,
  shiftStrip,
} from './site-layout';
import { movePlan } from './plan-move';
import { planBounds } from './geometry';
import { encodeHouse, HouseStore } from './house-store';
import { removeLevel, removeSelection } from './edits';
import { HouseScene } from '../view3d/house-scene';
import { groundLayout } from '../view3d/landscape';
import {
  createWalkWorld,
  movePlayer,
  entranceSpawn,
} from '../view3d/walk/navigation';
import { siteSection, sectionProjector } from '../blueprint/profile-geometry';
import { generateSheets } from '../blueprint/sheets';
const original = parseHouseFile(sample);
const id = 'tang-1';
const params = frontageSettings(original, id);
const house = parseHouseFile(setFrontage(original, id, params));
const road = house.site!.find((s) => s.kind === 'road')!;
const ramp = house.site!.find((s) => s.kind === 'ramp')!;
describe('roads, sloped access and yards', () => {
  it('keeps the original building and uses floor-relative heights at shared boundaries', () => {
    expect(house.levels).toEqual(original.levels);
    expect(house.rooms).toEqual(original.rooms);
    expect(house.site).toHaveLength(3);
    expect(planBounds(house, id)).toEqual({
      left: -5,
      top: -10,
      width: 16,
      height: 30,
    });
    expect(planBounds(house, 'tang-am')).toEqual(
      planBounds(original, 'tang-am'),
    );
    expect(frontageSettings(house, id)).toEqual(params);
    for (const [z, h] of [
      [-0.2, 0],
      [-1, 0],
      [-3, 0.3],
      [-5, 0.6],
      [-8, 0.6],
    ] as const) {
      expect(siteAt(house.site!, [3, z])?.height).toBeCloseTo(h);
    }
    expect(siteHeight(ramp, [3, -5 - 1e-10])).toBeCloseTo(0.6);
    expect(siteHeight(ramp, [3, -5.01])).toBeUndefined();
    expect(siteHeight(ramp, [6.01, -4])).toBeUndefined();
  });
  it.each(['top', 'left', 'right', 'bottom'] as const)(
    'fits the %s frontage and updates it without duplicating pieces',
    (side) => {
      const changed = parseHouseFile(
        setFrontage(house, id, {
          ...params,
          side,
          roadHeight: 0.88,
          yardHeight: -0.08,
        }),
      );
      const r = changed.site!.find((s) => s.kind === 'ramp')!;
      const street = changed.site!.find((s) => s.kind === 'road')!;
      expect(changed.site).toHaveLength(3);
      expect(siteHeight(street, r.end)).toBeCloseTo(0.88);
      expect(siteHeight(r, r.start)).toBeCloseTo(-0.08);
      expect(groundLayout(changed, '').holes).toContainEqual(siteOutline(r));
      expect(groundLayout(changed, 'tang-am').holes).toEqual([]);
      expect(parseHouseFile(JSON.parse(encodeHouse(changed)))).toEqual(changed);
    },
  );
  it('works at arbitrary angles, on a reversed cut and when the surface is shifted', () => {
    const s = makeStrip(original, id, 'ramp', [-5, -6], [-2, -2]);
    const { world, length } = stripAxes(s);
    expect(length).toBe(5);
    expect(siteHeight(s, world(2.5, 1))).toBeCloseTo(0.3);
    const reversed = sectionProjector([s.end, s.start])!;
    const section = siteSection(s, reversed, -3)!;
    expect(section.a[1]).toBeCloseTo(-2.4);
    expect(section.b[1]).toBeCloseTo(-3);
    expect(
      siteSection(
        s,
        sectionProjector([
          [5, 1],
          [5, 2],
        ])!,
        0,
      ),
    ).toBeUndefined();
    const moved = shiftStrip(
      { ...house, site: [...house.site!, s] },
      s,
      [1.2, -3],
    );
    expect(moved.site?.at(-1)?.end).toEqual([-0.8, -5]);
    expect(moved.site?.[0]).toEqual(road);
  });
  it('rejects a collapsed segment, invalid level, duplicate or indoor surface', () => {
    for (const patch of [
      { end: road.start },
      { width: 0 },
      { startHeight: Infinity },
      { levelId: 'bad' },
      { start: [0, 1], end: [5, 1] },
    ])
      expect(
        houseFileSchema.safeParse({ ...house, site: [{ ...road, ...patch }] })
          .success,
      ).toBe(false);
    expect(
      houseFileSchema.safeParse({ ...house, site: [road, road] }).success,
    ).toBe(false);
  });
  it('supports history, moving the entire house, grouped deletion and removal of a level', () => {
    const store = new HouseStore();
    expect(store.commit(house)).toBe(true);
    const moved = movePlan(house, id, 'house', [1, 2]);
    expect(moved.site?.[0]?.start).toEqual([-4, -5.5]);
    expect(store.commit(moved)).toBe(true);
    expect(
      store.commit(removeSelection(store.house, { kind: 'site', id: road.id })),
    ).toBe(true);
    expect(store.house.site).toHaveLength(0);
    store.undo();
    expect(store.house).toEqual(moved);
    store.undo();
    expect(store.house).toEqual(house);
    expect(removeLevel(house, id).site).toEqual([]);
  });
  it('walks from the house onto the street and back without changing the indoor floor', () => {
    const world = createWalkWorld(house);
    const start = entranceSpawn(world)!.position;
    let pos = start;
    for (const [z, h] of [
      [-0.5, 0],
      [-3, 0.3],
      [-7, 0.6],
      [-4, 0.45],
      [0.55, 0],
    ] as const) {
      pos = movePlayer(world, pos, [0, z - pos.point[1]]);
      expect(pos.point[1]).toBeCloseTo(z);
      expect(pos.feet).toBeCloseTo(h);
    }
    const edge = movePlayer(world, { ...start, point: [-3, -4] }, [0, -2]);
    expect(edge.point[1]).toBeGreaterThanOrEqual(-5);
  });
  it('renders the ramp at walking height and hides it when viewing the basement', () => {
    const model = new HouseScene(house);
    const ray = new Raycaster(new Vector3(3, 5, -3), new Vector3(0, -1, 0));
    expect(model.focusPoint(ray)?.y).toBeCloseTo(0.3);
    expect(model.pick(ray)).toEqual({ kind: 'site', id: ramp.id });
    model.showThrough('tang-am', true);
    expect(model.focusPoint(ray)).toBeUndefined();
    model.dispose();
  });
  it('measures the actual intersection with the ramp and annotates both floor and road', () => {
    const cut: [Point2D, Point2D] = [
      [1, -2],
      [5, -2],
    ];
    const profile = siteSection(ramp, sectionProjector(cut)!, 0)!;
    expect(profile.a[1]).toBeCloseTo(0.15);
    const sheets = generateSheets(house, {
      paper: 'A3',
      scale: 100,
      date: '13/12/2026',
    });
    const plan = sheets.find((s) => s.levelId === id)!;
    expect(plan.svg).toContain('Mặt đường +0,6 m');
    expect(plan.svg).toContain('data-dimension="6000"');
    expect(plan.svg).toContain('data-dimension="20000"');
    const section = sheets.find((s) => s.id === 'section')!;
    expect(section.svg).toContain('data-elevation="+600"');
    expect(section.svg).toContain('data-section-site="' + ramp.id + '"');
    expect(sheets.every((s) => s.fits)).toBe(true);
  });
});
