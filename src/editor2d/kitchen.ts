import type { FurnitureItem, HouseFile, Point2D } from '../schema/house-file';
import { newFurniture, furnitureCoord as precise } from './edits';

export type KitchenDimensions = {
  width: number;
  wing: number;
  height: number;
  rotation: number;
};
export const defaultKitchen: KitchenDimensions = {
  width: 3.6,
  wing: 1.5,
  height: 0.86,
  rotation: 0,
};
export const kitchenSets = [
  { kind: 'set-i', label: 'Bộ chữ I' },
  { kind: 'set-l', label: 'Bộ chữ L' },
  { kind: 'set-u', label: 'Bộ chữ U' },
];

// Anchor the centre of the back run. The upper units share the backs of
// the corresponding bases and remain separate editable items.
export function kitchenLayout(
  house: HouseFile,
  levelId: string,
  kind: string,
  [x, z]: Point2D,
  params = defaultKitchen,
): FurnitureItem[] {
  const items: FurnitureItem[] = [];
  const scale = params.width / defaultKitchen.width,
    sideScale = params.wing / defaultKitchen.wing;
  const a = ((params.rotation % 360) * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  // Preserve fractional joints when a run is split between several units.
  function add(
    type: string,
    offset: number,
    width: number,
    depth: number,
    along = 0,
    rotation = 0,
    extra: Partial<FurnitureItem> = {},
  ) {
    const dx = offset * scale,
      dz = rotation ? 0.31 + (along - 0.31) * sideScale : along;
    const item = newFurniture(house, levelId, type, [
      precise(x + dx * c - dz * s),
      precise(z + dx * s + dz * c),
    ]);
    const counter = ['base-cabinet', 'kitchen-counter', 'cooktop'].includes(
      type,
    );
    if (item.elevation)
      item.elevation = precise(
        item.elevation + params.height - defaultKitchen.height,
      );
    items.push({
      groupId: 'kitchen',
      ...item,
      rotationDeg: (rotation + params.rotation) % 360,
      size: [
        precise(width * (rotation ? sideScale : scale)),
        rotation ? precise(depth * scale) : depth,
        counter ? params.height : item.size[2],
      ],
      ...extra,
    });
  }
  add('base-cabinet', -1.49, 0.62, 0.62);
  add('kitchen-counter', -0.73, 0.9, 0.62);
  add('base-cabinet', 0.05, 0.66, 0.62, 0, 0, {
    front: 'drawers',
    sections: 3,
  });
  add('cooktop', 0.78, 0.8, 0.62);
  if (kind === 'set-u') add('base-cabinet', 1.49, 0.62, 0.62);
  else add('fridge', 1.49, 0.62, 0.7, 0.04);
  add('wall-cabinet', -1.04, 1.52, 0.35, -0.135, 0, { sections: 3 });
  add('wall-cabinet', 0.05, 0.66, 0.35, -0.135);
  add('hood', 0.78, 0.8, 0.45, -0.085);
  if (kind !== 'set-i') {
    add('base-cabinet', -1.49, 1.5, 0.62, 1.06, -90, { sections: 3 });
    add('wall-cabinet', -1.625, 1.5, 0.35, 1.06, -90, { sections: 3 });
  }
  if (kind === 'set-u') {
    add('base-cabinet', 1.49, 0.8, 0.62, 0.71, 90, {
      front: 'drawers',
      sections: 3,
    });
    add('fridge', 1.45, 0.7, 0.7, 1.46, 90);
  }
  return items;
}
