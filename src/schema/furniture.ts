import type { FurnitureItem, Point2D } from './house-file';

export const DEFAULT_RAIL_COLOR = '#914724';
export const GLASS_RAIL_COLOR = '#31484b';

export type FurniturePreset = {
  kind: string;
  label: string;
  size: [number, number, number];
  defaultColor: string;
  category?: 'kitchen' | 'garden';
  elevation?: number;
};

export const FURNITURE_PRESETS: readonly FurniturePreset[] = [
  {
    kind: 'sofa',
    label: 'Ghế sofa',
    size: [2.1, 0.9, 0.85],
    defaultColor: '#6b7d75',
  },
  {
    kind: 'bed',
    label: 'Giường ngủ',
    size: [1.8, 2.0, 0.95],
    defaultColor: '#8f6b4a',
  },
  {
    kind: 'dining-table',
    label: 'Bàn ăn',
    size: [1.6, 0.9, 0.75],
    defaultColor: '#9a603a',
  },
  {
    kind: 'wardrobe',
    label: 'Tủ quần áo',
    size: [1.6, 0.6, 2.1],
    defaultColor: '#a67b5b',
  },
  {
    kind: 'desk',
    label: 'Bàn làm việc',
    size: [1.3, 0.65, 0.75],
    defaultColor: '#9a603a',
  },
  {
    kind: 'kitchen-counter',
    category: 'kitchen',
    label: 'Tủ chậu rửa',
    size: [2.4, 0.65, 0.86],
    defaultColor: '#d9d4cc',
  },
  {
    kind: 'washer',
    label: 'Máy giặt cửa trước',
    size: [0.64, 0.68, 0.88],
    defaultColor: '#e4e8e6',
  },
  {
    kind: 'drying-rack',
    label: 'Giàn phơi đồ',
    size: [1.92, 0.68, 1.78],
    defaultColor: '#647576',
  },
  {
    kind: 'vanity',
    label: 'Lavabo và gương',
    size: [1.03, 0.54, 1.95],
    defaultColor: '#ae835d',
  },
  {
    kind: 'shower',
    label: 'Sen tắm đứng',
    size: [0.44, 0.58, 2.24],
    defaultColor: '#a5afaf',
  },
  {
    kind: 'toilet',
    label: 'Bồn cầu',
    size: [0.45, 0.7, 0.78],
    defaultColor: '#f2f2f0',
  },
  {
    kind: 'tv-stand',
    label: 'Kệ tivi',
    size: [1.6, 0.45, 1.15],
    defaultColor: '#6f523b',
  },
  {
    kind: 'block',
    label: 'Khối hộp',
    size: [0.6, 0.4, 0.4],
    defaultColor: '#ad7952',
  },
  {
    kind: 'round-block',
    label: 'Khối bo tròn',
    size: [0.8, 0.4, 0.1],
    defaultColor: '#bf9666',
  },
  {
    kind: 'glass-railing',
    label: 'Lan can kính hiện đại',
    size: [1.4, 0.11, 1.1],
    defaultColor: GLASS_RAIL_COLOR,
  },
  {
    kind: 'wood-railing',
    label: 'Lan can gỗ tiện',
    size: [1.4, 0.15, 1.16],
    defaultColor: DEFAULT_RAIL_COLOR,
  },
  {
    kind: 'cylinder',
    label: 'Khối trụ',
    size: [0.25, 0.25, 0.6],
    defaultColor: '#a9b8bc',
  },
  {
    kind: 'shelf',
    label: 'Kệ mở',
    size: [0.9, 0.33, 1.65],
    defaultColor: '#ba8e67',
  },
  {
    kind: 'base-cabinet',
    label: 'Tủ dưới',
    size: [0.6, 0.62, 0.86],
    defaultColor: '#c5a479',
    category: 'kitchen',
  },
  {
    kind: 'wall-cabinet',
    label: 'Tủ trên',
    size: [0.9, 0.35, 0.75],
    defaultColor: '#ede7da',
    category: 'kitchen',
    elevation: 1.5,
  },
  {
    kind: 'cooktop',
    label: 'Bếp từ + lò',
    size: [0.8, 0.62, 0.86],
    defaultColor: '#bd956d',
    category: 'kitchen',
  },
  {
    kind: 'hood',
    label: 'Máy hút mùi',
    size: [0.8, 0.45, 0.65],
    defaultColor: '#859396',
    category: 'kitchen',
    elevation: 1.6,
  },
  {
    kind: 'fridge',
    label: 'Tủ lạnh',
    size: [0.78, 0.72, 1.85],
    defaultColor: '#a1acaf',
    category: 'kitchen',
  },
  {
    kind: 'island',
    label: 'Đảo bếp',
    size: [1.8, 0.9, 0.9],
    defaultColor: '#567567',
    category: 'kitchen',
  },
  {
    kind: 'tree',
    label: 'Cây bóng mát',
    size: [3, 3, 4.8],
    defaultColor: '#508341',
    category: 'garden',
  },
  {
    kind: 'shrub',
    label: 'Bụi cây',
    size: [1, 0.7, 0.75],
    defaultColor: '#689846',
    category: 'garden',
  },
  {
    kind: 'planter',
    label: 'Chậu cây',
    size: [0.5, 0.5, 0.85],
    defaultColor: '#629644',
    category: 'garden',
  },
  {
    kind: 'paver',
    label: 'Đá lát sân',
    size: [0.65, 0.42, 0.05],
    defaultColor: '#aba698',
    category: 'garden',
  },
  {
    kind: 'person',
    label: 'Người mẫu 1,65 m',
    size: [0.48, 0.32, 1.65],
    defaultColor: '#2b7a78',
  },
];

export function normalizeFurnitureKind(kind: string): string {
  return kind.trim().toLowerCase();
}

export function furniturePreset(kind: string): FurniturePreset {
  const normalized = normalizeFurnitureKind(kind);
  return (
    FURNITURE_PRESETS.find((preset) => preset.kind === normalized) ?? {
      kind: normalized || 'sofa',
      label: kind.trim() || 'Nội thất',
      size: [1.0, 0.8, 0.8],
      defaultColor: '#9a603a',
    }
  );
}

export function furnitureFootprint({
  position,
  rotationDeg,
  size: [width, depth],
}: Pick<FurnitureItem, 'position' | 'rotationDeg' | 'size'>): Point2D[] {
  const angle = ((rotationDeg % 360) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const corners: Point2D[] = [
    [-width / 2, -depth / 2],
    [width / 2, -depth / 2],
    [width / 2, depth / 2],
    [-width / 2, depth / 2],
  ];
  return corners.map(([x, z]) => [
    position[0] + x * cos - z * sin,
    position[1] + x * sin + z * cos,
  ]);
}

export function sofaSeats(width: number, seats?: number) {
  const inner = width - 2 * Math.min(0.17, width * 0.11);
  return seats ?? Math.min(4, Math.max(1, Math.round(inner / 0.75)));
}
