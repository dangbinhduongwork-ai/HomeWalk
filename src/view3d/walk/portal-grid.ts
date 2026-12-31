import { Box2, Box3, Vector3 } from 'three';
import { GEOMETRY_TOLERANCE as EPS } from '../../schema/geometry';
import { stairCutouts } from '../../schema/surfaces';
import type { HouseFile } from '../../schema/house-file';
import { footprintBounds } from '../geometry';
import { roofBounds } from '../roof';
import type { solidPanels } from './occlusion';

const axes = ['x', 'y', 'z'] as const;
type Axis = (typeof axes)[number];
type Block = { box: Box3; fromAbove: boolean; fromBelow: boolean };
export type Passage = {
  axis: Axis;
  sign: number;
  face: Box3;
  open: Box3[];
  next?: Cell;
};
export type Cell = { bounds: Box3; passages: Passage[]; window: Box2 };

function box(x: number, y: number, z: number, r: number, h: number, b: number) {
  return new Box3(new Vector3(x, y, z), new Vector3(r, h, b));
}

// Difference of two rectangles in a cell face. Start with free space and
// subtract only known opaque surfaces. Unmodelled gaps remain portals.
function subtract(face: Box3, block: Box3, axis: Axis) {
  if (!face.intersectsBox(block)) return [face];
  const pieces: Box3[] = [];
  const middle = face.clone();
  for (const k of axes) {
    if (k === axis) continue;
    if (middle.min[k] < block.min[k]) {
      const strip = middle.clone();
      strip.max[k] = block.min[k];
      pieces.push(strip);
      middle.min[k] = block.min[k];
    }
    if (middle.max[k] > block.max[k]) {
      const strip = middle.clone();
      strip.min[k] = block.max[k];
      pieces.push(strip);
      middle.max[k] = block.max[k];
    }
  }
  return pieces;
}

function surfaces(house: HouseFile, walls: ReturnType<typeof solidPanels>) {
  const levels = new Map(house.levels.map((l) => [l.id, l]));
  const holes = stairCutouts(house.stairs, levels);
  const planes: Record<Axis, Map<number, Block[]>> = {
    x: new Map(),
    y: new Map(),
    z: new Map(),
  };
  function add(axis: Axis, b: Box3, fromAbove = true, fromBelow = true) {
    const plane = b.min[axis];
    const list = planes[axis].get(plane) ?? [];
    list.push({ box: b, fromAbove, fromBelow });
    planes[axis].set(plane, list);
  }
  // A diagonally oriented or curved stair gets a conservative bounding
  // rectangle. This can reveal extra geometry but never closes the stairwell.
  function slab(b: Box3, above: boolean, below: boolean, surfaceY = b.min.y) {
    const y = b.min.y;
    let pieces = [b];
    for (const cut of holes) {
      if (surfaceY - cut.bottom <= EPS || cut.top + EPS < surfaceY) continue;
      const { left, right, front, back } = cut.bounds;
      const opening = box(
        left - 0.001,
        y,
        front - 0.001,
        right + 0.001,
        y,
        back + 0.001,
      );
      pieces = pieces.flatMap((piece) => subtract(piece, opening, 'y'));
      if (pieces.length > 64) return;
    }
    for (const piece of pieces) add('y', piece, above, below);
  }
  for (const p of walls) {
    const { fixedX, plane, left, right, low, high } = p;
    add(
      fixedX ? 'x' : 'z',
      fixedX
        ? box(plane, low, left, plane, high, right)
        : box(left, low, plane, right, high, plane),
    );
  }
  for (const room of house.rooms) {
    const level = levels.get(room.levelId);
    if (!level || room.holes || !roofBounds(room.polygon)) continue;
    const { left, right, front, back } = footprintBounds(room.polygon);
    const floor = level.elevation,
      ceiling = floor + level.height;
    slab(box(left, floor, front, right, floor, back), true, false);
    if (level.floorThickness > 0) {
      const underside = floor - level.floorThickness;
      slab(
        box(left, underside, front, right, underside, back),
        false,
        true,
        floor,
      );
    }
    if (
      room.ceilingMaterial !== 'mai-tre' &&
      room.ceilingMaterial !== 'mai-bang'
    ) {
      slab(box(left, ceiling, front, right, ceiling, back), false, true);
    }
  }
  // The renderer also extrudes the strips below walls, including thresholds.
  for (const w of house.walls) {
    const l = levels.get(w.levelId);
    if (!l?.floorThickness) continue;
    const [x, z] = w.start,
      [r, b] = w.end;
    if (x !== r && z !== b) continue;
    const dx = x === r ? w.thickness / 2 : 0,
      dz = z === b ? w.thickness / 2 : 0;
    for (const y of [l.elevation, l.elevation - l.floorThickness]) {
      slab(
        box(
          Math.min(x, r) - dx,
          y,
          Math.min(z, b) - dz,
          Math.max(x, r) + dx,
          y,
          Math.max(z, b) + dz,
        ),
        y === l.elevation,
        y < l.elevation,
        l.elevation,
      );
    }
  }
  return planes;
}

// Build a sparse set of sightlines across room and storey boundaries once
// per design. A missing neighbour means the open air outside the building.
export function buildPortalGrid(
  house: HouseFile,
  walls: ReturnType<typeof solidPanels>,
) {
  if (
    !house.rooms.length ||
    house.walls.length > 512 ||
    house.rooms.length > 256 ||
    house.stairs.length > 64 ||
    walls.length > 2048
  )
    return;
  const planes = surfaces(house, walls);
  const sorted = (axis: Axis) => [...planes[axis].keys()].sort((a, b) => a - b);
  const xs = sorted('x'),
    ys = sorted('y'),
    zs = sorted('z');
  const nx = xs.length - 1,
    ny = ys.length - 1,
    nz = zs.length - 1;
  if (Math.min(nx, ny, nz) < 1 || nx * ny * nz > 2048) return;
  const cells: Cell[] = [];
  const id = (i: number, j: number, k: number) => (i * ny + j) * nz + k;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++)
      for (let k = 0; k < nz; k++) {
        cells.push({
          bounds: box(
            xs[i]!,
            ys[j]!,
            zs[k]!,
            xs[i + 1]!,
            ys[j + 1]!,
            zs[k + 1]!,
          ),
          passages: [],
          window: new Box2(),
        });
      }
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++)
      for (let k = 0; k < nz; k++) {
        const cell = cells[id(i, j, k)]!;
        for (const axis of axes)
          for (const sign of [-1, 1]) {
            const a = i + (axis === 'x' ? sign : 0),
              b = j + (axis === 'y' ? sign : 0),
              c = k + (axis === 'z' ? sign : 0);
            const next =
              a >= 0 && a < nx && b >= 0 && b < ny && c >= 0 && c < nz
                ? cells[id(a, b, c)]
                : undefined;
            const face = cell.bounds.clone();
            const plane = sign === 1 ? face.max[axis] : face.min[axis];
            face.min[axis] = face.max[axis] = plane;
            let open = [face];
            for (const block of planes[axis].get(plane)!) {
              if (sign === 1 ? !block.fromBelow : !block.fromAbove) continue;
              open = open.flatMap((piece) => subtract(piece, block.box, axis));
              if (!open.length) break;
              if (open.length > 64) {
                open = [face];
                break;
              }
            }
            cell.passages.push({ axis, sign, face, open, next });
          }
      }
  return cells;
}
