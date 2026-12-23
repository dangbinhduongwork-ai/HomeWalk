import {
  parseHouseFile,
  type HouseFile,
  type FurnitureItem,
} from '../schema/house-file';
import { containsPoint } from './geometry';

export const bedroomId = 'nha-6x20-phong-ngu-3';
export const bedroomTitle = 'Nhà 6 × 20 m · Phòng ngủ thứ 3';

// Keep the street, stairs, downstairs rooms and garden in sync with the
// featured house. Replace only the rear bay of its upper floor.
export function withRearBedroom(source: HouseFile): HouseFile {
  const balcony = source.rooms.find((r) => r.id === 't2-ban-cong')!;
  const { levelId, polygon } = balcony;
  const partition = 't2-vach-ngu-3';
  const walls = source.walls.map((wall) => {
    if (wall.id === 't2-ra-ban-cong') return { ...wall, id: partition };
    if (!wall.id.startsWith('t2-lan-can-')) return wall;
    const { start, end, thickness } = wall;
    return {
      id: wall.id.replace('lan-can', 'tuong-ngu-3'),
      levelId,
      start,
      end,
      thickness,
      material: 'son',
      color: '#f3ebdf',
    };
  });
  const furniture: FurnitureItem[] = source.furniture.filter(
    (f) => f.levelId !== levelId || !containsPoint(polygon, f.position),
  );
  furniture.push(
    {
      id: 't2-giuong-3',
      levelId,
      kind: 'bed',
      name: 'Giường ngủ 3',
      position: [2, 16.02],
      rotationDeg: 0,
      size: [1.8, 2.08, 1.05],
      color: '#73978e',
    },
    ...[0.74, 3.26].map(
      (x, i): FurnitureItem => ({
        id: 't2-dau-giuong-3-' + (i ? 'phai' : 'trai'),
        levelId,
        kind: 'block',
        name: 'Táp đầu giường',
        position: [x, 15.2],
        rotationDeg: 0,
        size: [0.48, 0.48, 0.49],
        color: '#b5845e',
        finish: 'wood',
      }),
    ),
    {
      id: 't2-tu-ao-3',
      levelId,
      kind: 'wardrobe',
      name: 'Tủ áo 3',
      position: [5.44, 17.93],
      rotationDeg: 90,
      size: [2.48, 0.64, 2.42],
      sections: 5,
      color: '#bd966d',
    },
    {
      id: 't2-ban-3',
      levelId,
      kind: 'desk',
      name: 'Bàn làm việc nhìn ra vườn',
      position: [2.15, 19.43],
      rotationDeg: 180,
      size: [1.7, 0.64, 0.75],
      color: '#b5845e',
    },
    {
      id: 't2-xanh-3',
      levelId,
      kind: 'planter',
      name: 'Chậu cây cạnh cửa sổ',
      position: [0.62, 19.32],
      rotationDeg: 0,
      size: [0.6, 0.6, 1.38],
      color: '#62894f',
    },
  );
  return parseHouseFile({
    ...source,
    meta: { ...source.meta, name: bedroomTitle },
    walls,
    furniture,
    rooms: source.rooms.map((r) =>
      r === balcony
        ? {
            id: 't2-ngu-3',
            levelId,
            name: 'Phòng ngủ 3',
            polygon,
            floorMaterial: 'go',
            floorColor: '#d3ab81',
          }
        : r,
    ),
    openings: [
      ...source.openings.filter((o) => o.wallId !== 't2-ra-ban-cong'),
      {
        id: 't2-cua-ngu-3',
        wallId: partition,
        type: 'door',
        offset: 5.08,
        width: 1.04,
        height: 2.25,
        sillHeight: 0,
        doorStyle: 'solid',
        doorSwing: 'inward',
      },
      {
        id: 't2-kinh-ngu-3-sau',
        wallId: 't2-tuong-ngu-3-sau',
        type: 'window',
        offset: 2.05,
        width: 2.94,
        height: 1.65,
        sillHeight: 0.92,
      },
      {
        id: 't2-kinh-ngu-3-trai',
        wallId: 't2-tuong-ngu-3-trai',
        type: 'window',
        offset: 3.04,
        width: 1.9,
        height: 1.55,
        sillHeight: 0.98,
      },
    ],
  });
}
