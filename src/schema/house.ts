import type { HouseFile, Point2D } from './house-file';
export interface House {
  readonly name: string;
  readonly units: 'm';
  readonly width: number;
  readonly depth: number;
  readonly height: number;
}

function isPositiveLength(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function parseHouse(value: unknown): House {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Dữ liệu nhà phải là một đối tượng.');
  }

  const { name, units, width, depth, height } = value as Record<
    string,
    unknown
  >;

  if (typeof name !== 'string' || !name.trim() || units !== 'm') {
    throw new Error('Dữ liệu nhà cần có tên và dùng đơn vị mét.');
  }

  if (
    !isPositiveLength(width) ||
    !isPositiveLength(depth) ||
    !isPositiveLength(height)
  ) {
    throw new Error('Các kích thước phải là số hữu hạn lớn hơn 0.');
  }

  return { name, units, width, depth, height };
}

// The original file described a single clear room. Only upgrade that exact
// shape so an incomplete or future version can never lose fields on import.
export function upgradeLegacyHouse(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const fields = ['name', 'units', 'width', 'depth', 'height'];
  if (
    Object.keys(value).length !== fields.length ||
    !fields.every((key) => Object.hasOwn(value, key))
  )
    return value;
  let room: House;
  try {
    room = parseHouse(value);
  } catch {
    return value;
  }
  const { name, width: w, depth: d, height } = room;
  const levelId = 'tang-1';
  const half = 0.1;
  const corners: Point2D[] = [
    [-half, -half],
    [w + half, -half],
    [w + half, d + half],
    [-half, d + half],
  ];
  return {
    version: 1,
    meta: { name, northAngleDeg: 90 },
    levels: [
      {
        id: levelId,
        name: 'Tầng 1',
        elevation: 0,
        height,
        floorThickness: 0.2,
      },
    ],
    walls: corners.map((start, i) => ({
      id: 'tuong-' + (i + 1),
      levelId,
      start,
      end: corners[(i + 1) % 4]!,
      thickness: 2 * half,
      material: 'gach',
    })),
    rooms: [
      {
        id: 'phong-1',
        levelId,
        name,
        polygon: [
          [0, 0],
          [w, 0],
          [w, d],
          [0, d],
          [0, 0],
        ],
        floorMaterial: 'gach',
      },
    ],
    openings: [],
    stairs: [],
    furniture: [],
  } satisfies HouseFile;
}
