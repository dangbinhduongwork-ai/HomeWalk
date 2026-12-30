import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { houseFileSchema, parseHouseFile } from './house-file';
import type {
  HouseFile,
  Level,
  Opening,
  Point2D,
  Room,
  Wall,
} from './house-file';

const level: Level = {
  id: 'ground',
  name: 'Ground floor',
  elevation: 0,
  height: 3,
  floorThickness: 0.2,
};
const upper: Level = {
  ...level,
  id: 'upper',
  name: 'Upper floor',
  elevation: 3.2,
};
const wall: Wall = {
  id: 'wall-1',
  levelId: level.id,
  start: [0, 0],
  end: [3, 4],
  thickness: 0.2,
  material: 'brick',
};
const opening: Opening = {
  id: 'opening-1',
  wallId: wall.id,
  type: 'window',
  offset: 2.5,
  width: 1.2,
  height: 1.5,
  sillHeight: 1,
};
const room: Room = {
  id: 'room-1',
  levelId: level.id,
  name: 'Living room',
  polygon: [
    [0, 0],
    [3, 0],
    [3, 4],
    [0, 0],
  ],
  floorMaterial: 'wood',
};
const house: HouseFile = {
  version: 1,
  meta: { name: 'Test house', northAngleDeg: 90 },
  levels: [level, upper],
  walls: [wall],
  openings: [opening],
  rooms: [room],
  stairs: [
    {
      id: 'stairs-1',
      levelId: level.id,
      toLevelId: upper.id,
      position: [1, 2],
      rotationDeg: 90,
      width: 1,
      length: 3,
    },
  ],
  furniture: [
    {
      id: 'chair-1',
      levelId: level.id,
      kind: 'chair',
      position: [2, 1],
      rotationDeg: -90,
      size: [0.5, 0.6, 0.9],
    },
  ],
};

function expectIssue(input: unknown, path: (string | number)[]) {
  const result = houseFileSchema.safeParse(input);
  const issues = result.success ? [] : result.error.issues;
  expect(issues).toContainEqual(expect.objectContaining({ path }));
}

describe('houseFileSchema structure', () => {
  it('returns a complete model and accepts omitted optional fields', () => {
    expect(parseHouseFile(house)).toEqual(house);
  });

  it('accepts valid #RRGGBB colors and rejects invalid color formats', () => {
    const colored: HouseFile = {
      ...house,
      meta: { ...house.meta, groundColor: '#a1b2c3' },
      walls: [{ ...wall, color: '#ffffff' }],
      rooms: [{ ...room, floorColor: '#123456', ceilingColor: '#ABCDEF' }],
      stairs: [{ ...house.stairs[0]!, color: '#654321' }],
    };
    expect(parseHouseFile(colored)).toEqual(colored);
    expectIssue({ ...house, meta: { ...house.meta, groundColor: 'red' } }, [
      'meta',
      'groundColor',
    ]);
    expectIssue({ ...house, walls: [{ ...wall, color: '#fff' }] }, [
      'walls',
      0,
      'color',
    ]);
    expectIssue({ ...house, rooms: [{ ...room, floorColor: '#12345g' }] }, [
      'rooms',
      0,
      'floorColor',
    ]);
    expectIssue(
      { ...house, stairs: [{ ...house.stairs[0]!, color: '123456' }] },
      ['stairs', 0, 'color'],
    );
  });

  it('accepts all stair styles and furniture colors, and rejects invalid stair styles', () => {
    for (const style of ['straight', 'l-shape', 'u-shape', 'spiral'] as const) {
      const candidate: HouseFile = {
        ...house,
        stairs: [{ ...house.stairs[0]!, style }],
        furniture: [{ ...house.furniture[0]!, color: '#2b7a78' }],
      };
      expect(parseHouseFile(candidate)).toEqual(candidate);
    }
    expectIssue(
      { ...house, stairs: [{ ...house.stairs[0]!, style: 'curved' }] },
      ['stairs', 0, 'style'],
    );
    expectIssue(
      { ...house, furniture: [{ ...house.furniture[0]!, color: 'teal' }] },
      ['furniture', 0, 'color'],
    );
  });

  it.each([
    { ...house, version: 2 },
    { ...house, meta: { name: ' ', northAngleDeg: 90 } },
    { ...house, meta: { ...house.meta, northAngleDeg: Infinity } },
    { ...house, levels: [{ ...level, floorThickness: -1 }] },
    { ...house, walls: [{ ...wall, thickness: 0 }] },
    { ...house, walls: [{ ...wall, start: [0, 0, 0] }] },
    { ...house, walls: [{ ...wall, start: [NaN, 0] }] },
    { ...house, openings: [{ ...opening, type: 'arch' }] },
    { ...house, openings: [{ ...opening, sillHeight: -0.1 }] },
    { ...house, openings: [{ ...opening, width: '1.2' }] },
    { ...house, furniture: [{ ...house.furniture[0], size: [0.5, 0.6, 0] }] },
    { ...house, furniture: undefined },
    { ...house, extraKey: 'unexpected' },
    null,
  ])('rejects input that does not match the file contract (%j)', (input) => {
    expect(houseFileSchema.safeParse(input).success).toBe(false);
  });
});

describe('houseFileSchema semantics', () => {
  it.each<Point2D>([
    [0, 0],
    [1e-10, 0],
  ])('rejects a zero-length wall at %j', (x, y) => {
    expectIssue({ ...house, walls: [{ ...wall, end: [x, y] }] }, [
      'walls',
      0,
      'end',
    ]);
  });

  it.each([0.5, 4.5])(
    'rejects openings extending past either end of the wall (offset %s)',
    (offset) => {
      expectIssue({ ...house, openings: [{ ...opening, offset }] }, [
        'openings',
        0,
        'offset',
      ]);
    },
  );

  it('allows openings on the wall boundaries within floating-point tolerance', () => {
    const input = {
      ...house,
      walls: [{ ...wall, end: [0.3, 0], height: 0.3 }],
      openings: [
        { ...opening, offset: 0.2, width: 0.2, sillHeight: 0.1, height: 0.2 },
      ],
    };
    expect(houseFileSchema.safeParse(input).success).toBe(true);
    expect(
      houseFileSchema.safeParse({
        ...house,
        openings: [{ ...opening, offset: 0.6 }],
      }).success,
    ).toBe(true);
  });

  it('checks opening height against the level by default and honors wall overrides', () => {
    const tallOpening = { ...opening, height: 2.2 };
    expectIssue({ ...house, openings: [tallOpening] }, [
      'openings',
      0,
      'height',
    ]);
    expect(
      houseFileSchema.safeParse({
        ...house,
        openings: [tallOpening],
        walls: [{ ...wall, height: 3.3 }],
      }).success,
    ).toBe(true);
    expectIssue({ ...house, walls: [{ ...wall, height: 2.4 }] }, [
      'openings',
      0,
      'height',
    ]);
  });

  it('requires room polygons to repeat the first vertex within tolerance', () => {
    const vertices: Point2D[] = [
      [0, 0],
      [3, 0],
      [3, 4],
      [0, 4],
    ];
    expectIssue({ ...house, rooms: [{ ...room, polygon: vertices }] }, [
      'rooms',
      0,
      'polygon',
    ]);
    expect(
      houseFileSchema.safeParse({
        ...house,
        rooms: [{ ...room, polygon: [...vertices, [0, 1e-10]] }],
      }).success,
    ).toBe(true);
  });

  it('rejects closed room polygons with too few vertices or zero area', () => {
    const tooShort: Point2D[] = [
      [0, 0],
      [1, 0],
      [0, 0],
    ];
    const collinear: Point2D[] = [
      [0, 0],
      [1, 0],
      [2, 0],
      [0, 1e-10],
    ];
    for (const polygon of [tooShort, collinear]) {
      expectIssue({ ...house, rooms: [{ ...room, polygon }] }, [
        'rooms',
        0,
        'polygon',
      ]);
    }
  });

  it('reports duplicate IDs and references to missing entities', () => {
    expectIssue({ ...house, levels: [level, level] }, ['levels', 1, 'id']);
    expectIssue({ ...house, walls: [{ ...wall, levelId: 'missing' }] }, [
      'walls',
      0,
      'levelId',
    ]);
    expectIssue({ ...house, openings: [{ ...opening, wallId: 'missing' }] }, [
      'openings',
      0,
      'wallId',
    ]);
    expectIssue({ ...house, levels: [level] }, ['stairs', 0, 'toLevelId']);
  });
});

it('validates the bundled 5 × 20 m tube house', () => {
  const path = new URL(
    '../../public/samples/nha-ong-5x20.json',
    import.meta.url,
  );
  const input: unknown = JSON.parse(readFileSync(path, 'utf8'));
  const sample = parseHouseFile(input);
  expect(sample.levels).toHaveLength(2);
  expect(
    sample.rooms.filter(({ name }) => name.startsWith('Phòng ngủ')),
  ).toHaveLength(3);
  expect(
    sample.rooms.filter(({ name }) => name.startsWith('Phòng tắm')),
  ).toHaveLength(2);
  expect(sample.rooms.map(({ id }) => id)).toEqual(
    expect.arrayContaining(['khach', 'bep']),
  );
  expect(sample.stairs).toMatchObject([
    { levelId: 'tang-1', toLevelId: 'tang-2' },
  ]);

  for (const { id } of sample.levels) {
    const exterior = sample.walls.filter(
      ({ levelId, id: wallId }) =>
        levelId === id &&
        /(?:mat-tien|mat-sau|ben-trai|ben-phai)$/.test(wallId),
    );
    expect(exterior).toHaveLength(4);
    const [left, right, front, back] = [
      Math.min(
        ...exterior.map(
          ({ start, end, thickness }) =>
            Math.min(start[0], end[0]) - thickness / 2,
        ),
      ),
      Math.max(
        ...exterior.map(
          ({ start, end, thickness }) =>
            Math.max(start[0], end[0]) + thickness / 2,
        ),
      ),
      Math.min(
        ...exterior.map(
          ({ start, end, thickness }) =>
            Math.min(start[1], end[1]) - thickness / 2,
        ),
      ),
      Math.max(
        ...exterior.map(
          ({ start, end, thickness }) =>
            Math.max(start[1], end[1]) + thickness / 2,
        ),
      ),
    ];
    expect(right - left).toBeCloseTo(5);
    expect(back - front).toBeCloseTo(20);
  }
});

it('rejects sub-epsilon stair width or length', () => {
  const parsed = parseHouseFile(
    JSON.parse(
      readFileSync(
        new URL('../../public/samples/nha-ong-5x20.json', import.meta.url),
        'utf8',
      ),
    ),
  );
  const tiny = {
    ...parsed,
    stairs: [{ ...parsed.stairs[0]!, width: 1e-12 }],
  };
  expect(houseFileSchema.safeParse(tiny).success).toBe(false);
});
