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
