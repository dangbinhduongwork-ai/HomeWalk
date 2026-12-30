import { describe, expect, it } from 'vitest';
import source from '../../public/samples/nha-6x20-loi-vao-tang-2.json';
import { parseHouseFile, type Point2D } from '../schema/house-file';
import { emptyHouse, HouseStore } from './house-store';
import { checkDesign } from './design-check';
import { targetAt, planDraft } from './plan-interactions';
import { levelPlan } from './floor-plan';

const sample = parseHouseFile(source);
const polygon: Point2D[] = [
  [0, 0],
  [4, 0],
  [4, 1],
  [1, 1],
  [1, 4],
  [0, 4],
  [0, 0],
];
const rooms = (shift: number) =>
  [0, shift].map((x, i) => ({
    id: 'r' + i,
    name: 'Room',
    floorMaterial: 'tile',
    levelId: 'tang-' + (i + 1),
    polygon: polygon.map(([u, v]): Point2D => [x + u, v]),
  }));
describe('Design inspection and 2D edits', () => {
  it('allows old empty and wall-only projects but explains their limitations', () => {
    expect(checkDesign({ ...emptyHouse(), levels: [] })).toHaveLength(1);
    expect(checkDesign({ ...sample, rooms: [] })[0]?.message).toContain(
      'tường',
    );
  });
  it('checks floor volume only when surfaces really intersect', () => {
    const base = emptyHouse();
    const over = {
      ...base,
      levels: base.levels.map((l) => ({ ...l, elevation: 0 })),
    };
    expect(checkDesign({ ...over, rooms: rooms(5) })).toEqual([]);
    expect(checkDesign({ ...over, rooms: rooms(4) })).toEqual([]);
    expect(checkDesign({ ...base, rooms: rooms(0) })).toEqual([]);
    expect(checkDesign({ ...over, rooms: rooms(0) })[0]?.target?.id).toBe('r1');
    expect(
      checkDesign({
        ...base,
        rooms: rooms(0),
        levels: base.levels.map((l) => ({ ...l, height: 5 })),
      }),
    ).toHaveLength(1);
  });
  it('distinguishes a concave cutout from a slight overlap', () => {
    const pair = rooms(0);
    pair[1]!.levelId = 'tang-1';
    pair[1]!.polygon = [
      [1, 1],
      [4, 1],
      [4, 4],
      [1, 4],
      [1, 1],
    ];
    const design = { ...emptyHouse(), rooms: pair };
    expect(() => parseHouseFile(design)).not.toThrow();
    pair[1]!.polygon = pair[1]!.polygon.map(([x, y]) => [x - 0.001, y]);
    expect(() => parseHouseFile(design)).toThrow();
  });
  it('checks the clear door aperture without flagging a jamb or a nearby guard', () => {
    expect(checkDesign(sample)).toEqual([]);
    const house = {
      ...sample,
      furniture: sample.furniture.map((f) =>
        f.id === 't2-giay' ? { ...f, position: [4.55, 0.4] as Point2D } : f,
      ),
    };
    expect(checkDesign(house).some((i) => i.target?.id === 't2-giay')).toBe(
      true,
    );
    expect(
      checkDesign({ ...sample, openings: [] }).some((i) =>
        i.message.includes('tường kín'),
      ),
    ).toBe(true);
    // Multiple furniture items obstructing the same doorway are all reported.
    const twoBlockers = {
      ...house,
      furniture: [
        ...house.furniture,
        {
          ...house.furniture.find((f) => f.id === 't2-giay')!,
          id: 'blocker-2',
          name: 'Chậu cây chặn',
          position: [4.75, 0.4] as Point2D,
        },
      ],
    };
    const doorFindings = checkDesign(twoBlockers);
    expect(doorFindings.some((i) => i.target?.id === 't2-giay')).toBe(true);
    expect(doorFindings.some((i) => i.target?.id === 'blocker-2')).toBe(true);
  });
  it('selects an opening ahead of its wall, snaps the draft, and leaves history unchanged until release', () => {
    const plan = levelPlan(sample, 'tang-2');
    expect(targetAt(plan, [4.55, 0.1], 50)?.id).toBe('t2-cua-chinh');
    const item = sample.furniture.find((f) => f.id === 't2-giay')!;
    const selection = { kind: 'furniture' as const, id: item.id };
    const draft = planDraft({
      house: sample,
      plan,
      selection,
      drag: {
        ...selection,
        pointerId: 2,
        startScreen: [4, 5],
        active: true,
        startWorld: item.position,
        originPos: item.position,
      },
      worldPoint: [4.32, 2.79],
      gridStep: 0.1,
      scale: 50,
      free: false,
      lock: false,
      snapWalls: () => [],
    }).draft!;
    const store = new HouseStore();
    store.initializeSample(sample);
    expect(store.canUndo).toBe(false);
    expect(store.commit(draft)).toBe(true);
    expect(
      store.house.furniture.find((f) => f.id === item.id)!.position[0],
    ).toBeCloseTo(4.3);
    store.undo();
    expect(store.house).toEqual(sample);
    expect(store.undo()).toBe(false);
  });
  it('opens a linked sample in memory if storage throws and protects corrupt stored data', () => {
    const blocked = () => {
      throw new Error('storage disabled');
    };
    const store = new HouseStore({ getItem: blocked, setItem: blocked });
    store.initializeSample(sample);
    expect(store.house).toEqual(sample);
    expect(store.saveStatus).toBe('failed');
    const original = new HouseStore({
      getItem: () => '{bad',
      setItem: blocked,
    });
    original.initializeSample(sample);
    expect(original.invalidSource).toBe('{bad');
    expect(original.house).toEqual(emptyHouse());
  });
});
