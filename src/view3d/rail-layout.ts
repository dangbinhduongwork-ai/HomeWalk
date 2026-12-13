import type { Stair, Wall } from '../schema/house-file';
import { GEOMETRY_TOLERANCE as EPS } from '../schema/geometry';
import { stairTransform } from './stair-layout';
import type { StairGeometryData } from './geometry';

type RailPost = { x: number; y: number; z: number };
function postAt(x: number, y: number, z: number): RailPost {
  return { x, y, z };
}

type Edge = 'left' | 'right' | 'back';

// Suppress only complete, parallel wall runs next to the outside of the
// stair. A crossing wall, parapet or wall on just one storey is not enough.
export function stairWallSides(stair: Stair, walls: readonly Wall[]): Edge[] {
  if (stair.railSide !== 'auto' || stair.style === 'spiral') return [];
  const { local } = stairTransform(stair);
  const edges: Edge[] = [];
  const halfWidth = stair.width / 2,
    halfLength = stair.length / 2;
  for (const edge of ['left', 'right', 'back'] as const) {
    const axis = edge === 'back' ? 1 : 0;
    const run = axis ? halfWidth : halfLength;
    const sign = edge === 'left' ? -1 : 1;
    const extent = axis ? halfLength : halfWidth;
    const covered = new Set<string>();
    for (const wall of walls) {
      if (wall.levelId !== stair.levelId && wall.levelId !== stair.toLevelId)
        continue;
      if (wall.height !== undefined) continue;
      const a = local(wall.start),
        b = local(wall.end);
      const gap = a[axis] * sign - extent - wall.thickness / 2;
      if (Math.abs(a[axis] - b[axis]) > EPS || gap < -EPS || gap > 0.08 + EPS)
        continue;
      const u = axis ? a[0] : a[1],
        v = axis ? b[0] : b[1];
      if (Math.min(u, v) <= -run + EPS && Math.max(u, v) >= run - EPS)
        covered.add(wall.levelId);
    }
    if (covered.has(stair.levelId) && covered.has(stair.toLevelId))
      edges.push(edge);
  }
  return edges;
}

// Ordered post centres in local coordinates. Return flights need a second
// corner post on the landing, otherwise the rail cuts across the walking path.
export function railLayout(
  stair: Stair,
  data: StairGeometryData,
  walls: readonly Edge[] = [],
): RailPost[][] {
  const paths = postPaths(stair, data, walls);
  if (stair.railing !== 'glass' || data.spiral || !data.boxes.length)
    return paths;
  // Continue the cap from the centre of each terminal tread to the edge
  // of the landing, without extending runs suppressed along a wall.
  const first = data.boxes[0]!,
    last = data.boxes.at(-1)!;
  for (const path of paths) {
    const a = path[0]!,
      b = path.at(-1)!;
    if (a.y === first.height && a.z === first.z)
      path.unshift({ ...a, z: -stair.length / 2 });
    if (b.y === last.height) {
      if (stair.style === 'l-shape' && b.x === last.x)
        path.push({ ...b, x: ((stair.mirrored ? -1 : 1) * stair.width) / 2 });
      else if (b.z === last.z)
        path.push({
          ...b,
          z: ((stair.style === 'u-shape' ? -1 : 1) * stair.length) / 2,
        });
    }
  }
  return paths;
}

function postPaths(
  stair: Stair,
  { boxes, spiral }: StairGeometryData,
  walls: readonly Edge[] = [],
): RailPost[][] {
  if (!stair.railing) return [];
  if (!spiral && !boxes.length) return [];
  const fullReturn =
    stair.railing === 'traditional' || stair.railing === 'glass';
  const margin = fullReturn
    ? Math.min(0.076, stair.width * 0.09, stair.length * 0.08)
    : Math.min(0.045, stair.width * 0.035, stair.length * 0.035);
  if (spiral) {
    return [
      spiral.wedges.map((w) => {
        const a = (w.startAngle + w.endAngle) / 2,
          r = w.outerRadius - margin;
        return postAt(Math.cos(a) * r, w.top, Math.sin(a) * r);
      }),
    ];
  }
  const side = stair.mirrored ? 1 : -1;
  const x = side * (stair.width / 2 - margin);
  if (stair.style !== 'l-shape' && stair.style !== 'u-shape') {
    const edges =
      stair.railSide === 'left'
        ? [-1]
        : stair.railSide === 'right'
          ? [1]
          : [-1, 1];
    return edges
      .filter((edge) => !walls.includes(edge < 0 ? 'left' : 'right'))
      .map((edge) =>
        boxes.map((b) => postAt(edge * Math.abs(x), b.height, b.z)),
      );
  }
  const z = stair.length / 2 - margin;
  const path: RailPost[] = [];
  let turned = false;
  const inner: RailPost[] = [];
  const withInner = fullReturn && stair.style === 'u-shape';
  for (const b of boxes) {
    if (Math.abs(b.z + b.depth / 2 - stair.length / 2) < 1e-7 && !turned) {
      const front = b.z - b.depth / 2 + Math.min(margin, b.depth / 2);
      const turnX = b.x - side * (b.width / 2 - margin);
      if (fullReturn) path.push(postAt(x, b.height, front));
      path.push(postAt(x, b.height, z));
      if (stair.style === 'u-shape') {
        path.push(postAt(-x, b.height, z));
        if (fullReturn) path.push(postAt(-x, b.height, front));
        if (withInner) {
          const inside =
            side *
            ((stair.gap ?? Math.min(0.22, stair.width * 0.14)) / 2 + margin);
          inner.push(
            postAt(inside, b.height, front),
            postAt(-inside, b.height, front),
          );
        }
      } else if (fullReturn) path.push(postAt(turnX, b.height, z));
      turned = true;
    } else {
      if (withInner)
        inner.push(
          postAt(
            b.x + (turned ? side : -side) * (b.width / 2 - margin),
            b.height,
            b.z,
          ),
        );
      if (!turned) path.push(postAt(x, b.height, b.z));
      else if (stair.style === 'l-shape') path.push(postAt(b.x, b.height, z));
      else path.push(postAt(-x, b.height, b.z));
    }
  }
  // Split at corners so a hidden landing edge never leaves a diagonal
  // handrail connecting the two flights across the walking path.
  const runs: RailPost[][] = [];
  let run: RailPost[] | undefined;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!,
      b = path[i]!;
    const edge =
      Math.abs(a.z - b.z) < EPS ? 'back' : a.x < 0 ? 'left' : 'right';
    if (walls.includes(edge)) {
      run = undefined;
      continue;
    }
    if (!run) {
      run = [a];
      runs.push(run);
    }
    run.push(b);
  }
  if (withInner) runs.push(inner);
  return runs;
}
