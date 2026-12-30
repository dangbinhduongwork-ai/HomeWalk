import { planBounds } from '../schema/plan-geometry';
import { landscapeOptions } from '../schema/landscape';
import { siteOutline, stripAxes } from '../schema/site';
import { streetEntry } from '../schema/street-entry';
import { furnitureFootprint } from '../schema/furniture';
import type { HouseFile, Point2D, SiteStrip } from '../schema/house-file';
import { footprintBounds, stairFootprint } from './geometry';
import { seededRandom } from './seeded-random';

export const GARDEN_RADIUS = 50;
export type Tree = { x: number; z: number; size: number; height: number };
type Bounds = ReturnType<typeof footprintBounds>;
// Keep decorative planting outside the building envelope and out of camera fit.
export function planting(w: number, d: number, count: number) {
  const rand = seededRandom(392);
  return Array.from({ length: count }, (_, i) => {
    const a = 0.34 + i * 2.399963;
    const x = Math.cos(a),
      z = Math.sin(a);
    const size = 2.35 + rand() * 1.9,
      margin = size * 0.6 + 1.8 + rand() * 4.5;
    const distance = Math.min(
      (w / 2 + margin) / Math.abs(x),
      (d / 2 + margin) / Math.abs(z),
    );
    return {
      x: x * distance,
      z: z * distance,
      size,
      height: size * (1.13 + rand() * 0.5),
    };
  });
}

export function gardenSite(house: HouseFile) {
  const entry = streetEntry(house);
  // Anchor the garden to the dwelling, not the road or the detached washroom.
  const body =
    planBounds(house, entry?.stair.toLevelId, false, false) ??
    planBounds(house);
  if (!body) return;
  const x = body.left + body.width / 2,
    z = body.top + body.height / 2;
  const local = (p: Point2D[]): Bounds => {
    const r = footprintBounds(p);
    return {
      left: r.left - x,
      right: r.right - x,
      front: r.front - z,
      back: r.back - z,
    };
  };
  const w = Math.max(1, body.width),
    d = Math.max(1, body.height);
  const base = { left: -w / 2, right: w / 2, front: -d / 2, back: d / 2 };
  const blocked: Bounds[] = [base];
  function protect(p: Point2D[]) {
    const r = local(p);
    if (
      r.left < base.left ||
      r.right > base.right ||
      r.front < base.front ||
      r.back > base.back
    )
      blocked.push(r);
  }
  for (const r of house.rooms) protect(r.polygon);
  for (const wall of house.walls) protect([wall.start, wall.end]);
  for (const s of house.site ?? []) protect(siteOutline(s));
  for (const s of house.stairs) protect(stairFootprint(s));
  for (const f of house.furniture) protect(furnitureFootprint(f));
  // Extend the flat entry road only in the 3D setting. Retain the drawing,
  // surveyed length and bill of quantities. Stop if a new object is in the way.
  const extensions: SiteStrip[] = [];
  if (entry && house.meta.landscape?.extendRoad) {
    const { road } = entry;
    const axes = stripAxes(road);
    const [along, cross] = axes.local([x, z]);
    const half = Math.sqrt(
      Math.max(0, GARDEN_RADIUS ** 2 - (Math.abs(cross) + road.width / 2) ** 2),
    );
    for (const side of [-1, 1]) {
      const start = side < 0 ? along - half : axes.length;
      const end = side < 0 ? 0 : along + half;
      if (end - start < 0.1 || half === 0) continue;
      const extension = {
        ...road,
        start: axes.world(start),
        end: axes.world(end),
      };
      const r = local(siteOutline(extension));
      if (
        blocked.some(
          (b) =>
            r.left < b.right - 0.001 &&
            r.right > b.left + 0.001 &&
            r.front < b.back - 0.001 &&
            r.back > b.front + 0.001,
        )
      )
        continue;
      extensions.push(extension);
      blocked.push(r);
    }
  }
  const {
    trees,
    groveTrees = 0,
    lawn,
    gardenPath = false,
  } = landscapeOptions(house.meta);
  return {
    x,
    z,
    extensions,
    layout: {
      w,
      d,
      blocked,
      trees,
      groveTrees,
      lawn,
      path: gardenPath && lawn,
      front: entry?.yaw ?? Math.PI,
    },
  };
}

export type GardenLayout = NonNullable<ReturnType<typeof gardenSite>>['layout'];
function clear(blocked: Bounds[], x: number, z: number, r: number) {
  return blocked.every(
    (b) =>
      x + r < b.left || x - r > b.right || z + r < b.front || z - r > b.back,
  );
}

export function gardenTrees(layout: GardenLayout) {
  const { w, d, blocked, trees, groveTrees, front } = layout;
  const result: Tree[] = [];
  const sin = Math.sin(front),
    cos = Math.cos(front);
  function accepts({ x, z, size }: Tree) {
    const radius = size / 2;
    if (
      x * x + z * z > (GARDEN_RADIUS - radius) ** 2 ||
      !clear(blocked, x, z, radius + 1.25)
    )
      return false;
    const along = x * sin + z * cos,
      cross = x * cos - z * sin;
    // Leave the street sightline and the three-quarter entrance view clear.
    if (
      along > 0 &&
      along < 37 &&
      Math.abs(cross) < radius + Math.max(5, along * 0.55)
    )
      return false;
    return result.every(
      (t) => (x - t.x) ** 2 + (z - t.z) ** 2 > ((size + t.size) * 0.37) ** 2,
    );
  }
  for (const tree of planting(w, d, trees * 4)) {
    if (result.length === trees) break;
    if (accepts(tree)) result.push(tree);
  }
  // For crowded plots, look for a second band of ornamental trees before
  // growing the taller trees farther out.
  const extra = seededRandom(217);
  for (let i = 0; result.length < trees && i < trees * 32; i++) {
    const a = extra() * Math.PI * 2,
      r = 10 + extra() * 9,
      size = 2.2 + extra();
    const tree = {
      x: r * Math.cos(a),
      z: r * Math.sin(a),
      size,
      height: size * (1.06 + extra() * 0.45),
    };
    if (accepts(tree)) result.push(tree);
  }
  const rand = seededRandom(7919);
  const total = result.length + groveTrees;
  for (let i = 0; i < groveTrees * 36 && result.length < total; i++) {
    const angle = rand() * 2 * Math.PI;
    const radius = Math.sqrt(18 ** 2 + rand() * (GARDEN_RADIUS ** 2 - 18 ** 2));
    const size = i < 900 ? 5.4 + rand() * 4.5 : 3.8 + rand() * 2.1;
    const tree = {
      x: radius * Math.cos(angle),
      z: radius * Math.sin(angle),
      size,
      height: size * (0.94 + rand() * 0.35),
    };
    if (accepts(tree)) result.push(tree);
  }
  return result;
}

// Paths, stones and small borders are decorative, flush with grade. Respect
// the actual model and its raised or sunken areas instead of covering them.
export function gardenDetails(layout: GardenLayout) {
  const { blocked, w, d, path } = layout;
  const slabs: { x: number; z: number; angle: number }[] = [];
  const shrubs: Tree[] = [],
    rocks: Tree[] = [];
  const rand = seededRandom(410);
  if (path) {
    for (const side of [-1, 1]) {
      const half = Math.min(d / 2, 42);
      const bend = (z: number) =>
        side *
        (w / 2 +
          1.68 +
          0.48 * Math.sin(z * 0.39 + side) -
          0.95 * (Math.max(0, Math.abs(z) - half) / 3.3) ** 2);
      for (let z = -half - 3.3; z <= half + 3.3; z += 0.47) {
        const x = bend(z);
        if (Math.hypot(x, z) > GARDEN_RADIUS - 1 || !clear(blocked, x, z, 0.72))
          continue;
        slabs.push({
          x,
          z,
          angle: Math.atan((bend(z + 0.1) - bend(z - 0.1)) * 5),
        });
        if (rand() > 0.48 && Math.abs(z) < half + 2.7) continue;
        const sign = rand() < 0.53 ? -1 : 1;
        for (let k = 0; k < 3; k++) {
          const size = 0.65 + rand() * 1.02;
          const bx = x + side * sign * (0.76 + size * 0.55 + rand() * 0.5),
            bz = z + rand() - 0.5;
          if (
            !clear(blocked, bx, bz, size * 0.52) ||
            Math.hypot(bx, bz) > GARDEN_RADIUS - 1
          )
            continue;
          const stone = k === 2;
          (stone ? rocks : shrubs).push({
            x: bx,
            z: bz,
            size: stone ? size * 0.64 : size,
            height: size * (stone ? 0.3 : 0.55 + rand() * 0.3),
          });
        }
      }
    }
  }
  return { slabs, shrubs, rocks };
}

export function grassPatches(layout: GardenLayout, compact: boolean) {
  const rand = seededRandom(1281);
  const { slabs } = gardenDetails(layout);
  if (!layout.lawn) return [];
  const patches: Point2D[] = [];
  const count = compact ? 3700 : 13500;
  for (let i = 0; i < count; i++) {
    const radius = GARDEN_RADIUS * Math.pow(rand(), 1.14);
    const a = rand() * Math.PI * 2,
      x = radius * Math.cos(a),
      z = radius * Math.sin(a);
    if (!clear(layout.blocked, x, z, 0.12)) continue;
    if (slabs.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 0.65)) continue;
    patches.push([x, z]);
  }
  return patches;
}
