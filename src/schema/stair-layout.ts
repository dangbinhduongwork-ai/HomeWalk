import type { Point2D, Stair } from './house-file';
import { GEOMETRY_TOLERANCE as EPS } from './geometry';
import { stairGeometryData } from './model-geometry';

export function stairTransform(stair: Stair) {
  const angle = ((stair.rotationDeg % 360) * Math.PI) / 180;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const [cx, cy] = stair.position;
  return {
    world: ([x, z]: Point2D): Point2D => [
      cx + c * x - s * z,
      cy + s * x + c * z,
    ],
    local: ([x, z]: Point2D): Point2D => [
      c * (x - cx) + s * (z - cy),
      c * (z - cy) - s * (x - cx),
    ],
  };
}

function arc(radius: number, from: number, to: number, count = 5): Point2D[] {
  return Array.from({ length: count + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / count;
    return [radius * Math.cos(a), radius * Math.sin(a)];
  });
}

export function stairSolids(stair: Stair, rise: number) {
  const { world } = stairTransform(stair);
  const { boxes, spiral } = stairGeometryData(stair, rise);
  if (spiral) {
    const pole = {
      polygon: arc(spiral.poleRadius, 0, 2 * Math.PI, 16)
        .slice(1)
        .map(world),
      bottom: 0,
      top: spiral.poleHeight,
    };
    return [
      pole,
      ...spiral.wedges.map(
        ({ innerRadius, outerRadius, startAngle, endAngle, bottom, top }) => ({
          polygon: [
            ...arc(outerRadius, startAngle, endAngle),
            ...arc(innerRadius, endAngle, startAngle),
          ].map(world),
          bottom,
          top,
        }),
      ),
    ];
  }
  return boxes.map(({ x, z, width, depth, height }) => {
    const outline: Point2D[] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    return {
      polygon: outline.map(([i, j]) =>
        world([x + (i * width) / 2, z + (j * depth) / 2]),
      ),
      bottom: stair.treadThickness
        ? Math.max(0, height - stair.treadThickness)
        : -(stair.startHeight ?? 0),
      top: height,
    };
  });
}

// Use the same local step rectangles and angular sectors as the rendered mesh.
// Both flight ends are accessible, but entering from a side or crossing a void is not.
export function stairTravel(stair: Stair, rise: number) {
  const { world, local } = stairTransform(stair);
  const { boxes, spiral } = stairGeometryData(stair, rise);
  const heights = spiral
    ? spiral.wedges.map((w) => w.top)
    : boxes.map((b) => b.height);
  const radius = Math.min(stair.width, stair.length) / 2;
  const inside = ([x, z]: Point2D) =>
    spiral
      ? Math.hypot(x, z) <= radius + EPS
      : Math.abs(x) <= stair.width / 2 + EPS &&
        Math.abs(z) <= stair.length / 2 + EPS;
  const indexAt = ([x, z]: Point2D) => {
    if (spiral) {
      if (Math.hypot(x, z) < spiral.poleRadius) return -1;
      const theta = Math.atan2(z, x);
      const a = theta < -Math.PI / 2 - EPS ? theta + 2 * Math.PI : theta;
      return spiral.wedges.findIndex(
        (w) => a >= w.startAngle - EPS && a < w.endAngle + EPS,
      );
    }
    return boxes.findIndex(
      (b) =>
        Math.abs(x - b.x) <= b.width / 2 + EPS &&
        Math.abs(z - b.z) <= b.depth / 2 + EPS,
    );
  };
  // Test the whole footprint of the walker against adjacent treads,
  // including the low flight across the centre gap of a U-shaped stair.
  function clearsBelow([x, z]: Point2D, head: number, radius: number) {
    const thickness = stair.treadThickness;
    if (!thickness || spiral || !boxes.length) return false;
    return boxes.every((b) => {
      if (head <= Math.max(0, b.height - thickness) + EPS) return true;
      const dx = Math.max(0, Math.abs(x - b.x) - b.width / 2);
      const dz = Math.max(0, Math.abs(z - b.z) - b.depth / 2);
      return dx * dx + dz * dz >= radius * radius - EPS;
    });
  }
  function atGate([x, z]: Point2D, first: boolean) {
    if (spiral) return Math.hypot(x, z) >= radius - EPS;
    const box = first ? boxes[0] : boxes.at(-1);
    if (!box) return false;
    if (!first && stair.style === 'l-shape')
      return (
        (stair.mirrored ? -x : x) >= stair.width / 2 - EPS &&
        Math.abs(z - box.z) <= box.depth / 2 + EPS
      );
    if (Math.abs(x - box.x) > box.width / 2 + EPS) return false;
    return first || stair.style === 'u-shape'
      ? z <= -stair.length / 2 + EPS
      : z >= stair.length / 2 - EPS;
  }
  function landing(first: boolean, clearance: number): Point2D {
    if (spiral) {
      if (!spiral.wedges.length) return world([0, 0]);
      const w = (first ? spiral.wedges[0] : spiral.wedges.at(-1))!;
      const angle = (w.startAngle + w.endAngle) / 2;
      return world([
        (radius + clearance) * Math.cos(angle),
        (radius + clearance) * Math.sin(angle),
      ]);
    }
    if (!boxes.length) return world([0, 0]);
    const box = (first ? boxes[0] : boxes.at(-1))!;
    if (!first && stair.style === 'l-shape')
      return world([
        (stair.mirrored ? -1 : 1) * (stair.width / 2 + clearance),
        box.z,
      ]);
    return world([
      box.x,
      (first || stair.style === 'u-shape' ? -1 : 1) *
        (stair.length / 2 + clearance),
    ]);
  }
  // The first box at the far end of a turned stair is its shared landing.
  function midLanding() {
    if (stair.style !== 'u-shape' && stair.style !== 'l-shape') return;
    const box = boxes.reduce(
      (best, b) => (b.z > best.z + EPS ? b : best),
      boxes[0]!,
    );
    if (!box) return;
    return { point: world([box.x, box.z]), height: box.height };
  }
  return {
    local,
    inside,
    indexAt,
    atGate,
    landing,
    midLanding,
    heights,
    clearsBelow,
  };
}
