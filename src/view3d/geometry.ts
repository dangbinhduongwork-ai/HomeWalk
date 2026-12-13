import { GEOMETRY_TOLERANCE, roomArea } from '../schema/geometry';
import type { Point2D, Stair, Wall } from '../schema/house-file';

export type StairBoxSpec = {
  width: number;
  height: number;
  depth: number;
  x: number;
  y: number;
  z: number;
};

export type SpiralWedgeSpec = {
  innerRadius: number;
  outerRadius: number;
  startAngle: number;
  endAngle: number;
  bottom: number;
  top: number;
};

export type StairGeometryData = {
  boxes: StairBoxSpec[];
  spiral?: {
    poleRadius: number;
    poleHeight: number;
    wedges: SpiralWedgeSpec[];
  };
  treads: [Point2D, Point2D][];
  arrows: Point2D[][];
  centerGap?: Point2D[];
};

export function wallFootprint(
  { start, end, thickness }: Wall,
  angle: number,
): Point2D[] {
  const offsetX = (-Math.sin(angle) * thickness) / 2;
  const offsetZ = (Math.cos(angle) * thickness) / 2;
  return [
    [start[0] - offsetX, start[1] - offsetZ],
    [end[0] - offsetX, end[1] - offsetZ],
    [end[0] + offsetX, end[1] + offsetZ],
    [start[0] + offsetX, start[1] + offsetZ],
    [start[0] - offsetX, start[1] - offsetZ],
  ];
}

export function stairSteps(rise: number, length: number, steps?: number) {
  const height = Math.abs(rise);
  if (height <= GEOMETRY_TOLERANCE || length <= GEOMETRY_TOLERANCE) return [];

  const count = steps ?? Math.min(64, Math.ceil(height / 0.18));
  const depth = length / count;
  return Array.from({ length: count }, (_, index) => ({
    z: (index + 0.5) * depth - length / 2,
    depth,
    height: (height * (rise > 0 ? index + 1 : count - index)) / count,
  }));
}

export function stairFootprint({
  position,
  rotationDeg,
  width,
  length,
  style,
}: Stair): Point2D[] {
  if (style === 'spiral') {
    const radius = Math.min(width, length) / 2;
    const base = ((rotationDeg % 360) * Math.PI) / 180;
    const sides = 48;
    return Array.from({ length: sides }, (_, index) => {
      const angle = base + (index / sides) * Math.PI * 2;
      return [
        position[0] + Math.cos(angle) * radius,
        position[1] + Math.sin(angle) * radius,
      ];
    });
  }
  const angle = ((rotationDeg % 360) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const corners: Point2D[] = [
    [-width / 2, -length / 2],
    [width / 2, -length / 2],
    [width / 2, length / 2],
    [-width / 2, length / 2],
  ];
  return corners.map(([x, z]) => [
    position[0] + x * cos - z * sin,
    position[1] + x * sin + z * cos,
  ]);
}

export type StairShape = Pick<
  Stair,
  | 'width'
  | 'length'
  | 'style'
  | 'steps'
  | 'landing'
  | 'flightSteps'
  | 'gap'
  | 'sweep'
  | 'mirrored'
  | 'treadThickness'
>;

export function stairGeometryData(
  stair: StairShape,
  rise: number,
): StairGeometryData {
  const data = buildSteps(stair, rise);
  if (
    stair.mirrored &&
    (stair.style === 'l-shape' || stair.style === 'u-shape')
  ) {
    for (const box of data.boxes) box.x = -box.x;
    // Some line and arrow points can be shared by reference.
    const points = new Set([
      ...data.treads.flat(),
      ...data.arrows.flat(),
      ...(data.centerGap ?? []),
    ]);
    for (const point of points) point[0] = -point[0];
  }
  return data;
}

function buildSteps(stair: StairShape, rise: number): StairGeometryData {
  const height = Math.abs(rise);
  const { width, length } = stair;
  const style = stair.style ?? 'straight';
  if (
    height <= GEOMETRY_TOLERANCE ||
    width <= GEOMETRY_TOLERANCE ||
    length <= GEOMETRY_TOLERANCE
  ) {
    return { boxes: [], treads: [], arrows: [] };
  }

  const direction = rise >= 0 ? 1 : -1;

  if (style === 'spiral') {
    const radius = Math.min(width, length) / 2;
    const poleRadius = Math.min(
      radius * 0.4,
      Math.max(0.08, Math.min(0.18, radius * 0.2)),
    );
    const count =
      stair.steps ?? Math.min(32, Math.max(8, Math.ceil(height / 0.2)));
    const sweep =
      stair.sweep !== undefined
        ? (stair.sweep * Math.PI) / 180
        : Math.PI * 1.65;
    const startOffset = -Math.PI / 2;
    const treadThickness = Math.min(0.08, Math.max(0.04, height / count));
    const wedges: SpiralWedgeSpec[] = [];
    const treads: [Point2D, Point2D][] = [];
    const arrowPoints: Point2D[] = [];

    for (let i = 0; i < count; i++) {
      const a0 = startOffset + (i / count) * sweep;
      const a1 = startOffset + ((i + 1) / count) * sweep;
      const order = direction > 0 ? i + 1 : count - i;
      const top = (height * order) / count;
      const bottom = stair.treadThickness
        ? Math.max(0, top - stair.treadThickness)
        : order === 1
          ? 0
          : Math.max(0, top - treadThickness * 1.15);
      wedges.push({
        innerRadius: poleRadius * 0.9,
        outerRadius: radius,
        startAngle: a0,
        endAngle: a1,
        bottom,
        top,
      });
      treads.push([
        [Math.cos(a0) * poleRadius, Math.sin(a0) * poleRadius],
        [Math.cos(a0) * radius, Math.sin(a0) * radius],
      ]);
      const midA = (a0 + a1) / 2;
      const rMid = (poleRadius + radius) * 0.55;
      arrowPoints.push([Math.cos(midA) * rMid, Math.sin(midA) * rMid]);
    }
    const endA = startOffset + sweep;
    treads.push([
      [Math.cos(endA) * poleRadius, Math.sin(endA) * poleRadius],
      [Math.cos(endA) * radius, Math.sin(endA) * radius],
    ]);
    const orderedArrow =
      direction > 0 ? arrowPoints : [...arrowPoints].reverse();
    return {
      boxes: [],
      spiral: { poleRadius, poleHeight: height, wedges },
      treads,
      arrows: orderedArrow.length >= 2 ? [orderedArrow] : [],
    };
  }

  if (style === 'l-shape') {
    const runW =
      stair.landing ??
      Math.max(
        0.35 * Math.min(width, length),
        Math.min(width * 0.46, length * 0.46),
      );
    const flight1Len = length - runW;
    const flight2Len = width - runW;
    const totalRun = flight1Len + flight2Len;
    const totalSteps =
      stair.steps ?? Math.min(64, Math.max(5, Math.ceil(height / 0.18)));
    const n1 =
      stair.flightSteps ??
      Math.max(
        2,
        Math.min(
          totalSteps - 3,
          Math.round((totalSteps - 1) * (flight1Len / totalRun)),
        ),
      );
    const n2 = Math.max(2, totalSteps - 1 - n1);
    const count = n1 + 1 + n2;
    const boxes: StairBoxSpec[] = [];
    const treads: [Point2D, Point2D][] = [];

    const stepHeight = (index: number) =>
      (height * (direction > 0 ? index + 1 : count - index)) / count;

    const d1 = flight1Len / n1;
    const f1X = -width / 2 + runW / 2;
    for (let i = 0; i < n1; i++) {
      const h = stepHeight(i);
      const zCenter = -length / 2 + (i + 0.5) * d1;
      boxes.push({
        width: runW,
        height: h,
        depth: d1,
        x: f1X,
        y: h / 2,
        z: zCenter,
      });
      if (i > 0) {
        const zEdge = -length / 2 + i * d1;
        treads.push([
          [-width / 2, zEdge],
          [-width / 2 + runW, zEdge],
        ]);
      }
    }

    const landingH = stepHeight(n1);
    boxes.push({
      width: runW,
      height: landingH,
      depth: runW,
      x: f1X,
      y: landingH / 2,
      z: length / 2 - runW / 2,
    });
    treads.push([
      [-width / 2, length / 2 - runW],
      [-width / 2 + runW, length / 2 - runW],
    ]);
    treads.push([
      [-width / 2 + runW, length / 2 - runW],
      [-width / 2 + runW, length / 2],
    ]);

    const d2 = flight2Len / n2;
    const f2Z = length / 2 - runW / 2;
    for (let j = 0; j < n2; j++) {
      const h = stepHeight(n1 + 1 + j);
      const xCenter = -width / 2 + runW + (j + 0.5) * d2;
      boxes.push({
        width: d2,
        height: h,
        depth: runW,
        x: xCenter,
        y: h / 2,
        z: f2Z,
      });
      if (j > 0) {
        const xEdge = -width / 2 + runW + j * d2;
        treads.push([
          [xEdge, length / 2 - runW],
          [xEdge, length / 2],
        ]);
      }
    }

    const startPt: Point2D = [f1X, -length / 2 + flight1Len * 0.15];
    const cornerPt: Point2D = [f1X, f2Z];
    const endPt: Point2D = [width / 2 - flight2Len * 0.15, f2Z];
    return {
      boxes,
      treads,
      arrows: [
        direction > 0 ? [startPt, cornerPt, endPt] : [endPt, cornerPt, startPt],
      ],
    };
  }

  if (style === 'u-shape') {
    const gap = stair.gap ?? Math.min(0.22, width * 0.14);
    const runW = (width - gap) / 2;
    const landingD =
      stair.landing ??
      Math.min(length * 0.6, Math.max(0.3, Math.min(runW, length * 0.34)));
    const flightLen = length - landingD;
    const totalSteps =
      stair.steps ?? Math.min(64, Math.max(5, Math.ceil(height / 0.18)));
    const n1 =
      stair.flightSteps ?? Math.max(2, Math.floor((totalSteps - 1) / 2));
    const n2 = Math.max(2, totalSteps - 1 - n1);
    const count = n1 + 1 + n2;
    const boxes: StairBoxSpec[] = [];
    const treads: [Point2D, Point2D][] = [];

    const stepHeight = (index: number) =>
      (height * (direction > 0 ? index + 1 : count - index)) / count;

    const d1 = flightLen / n1;
    const leftX = -width / 2 + runW / 2;
    for (let i = 0; i < n1; i++) {
      const h = stepHeight(i);
      const zCenter = -length / 2 + (i + 0.5) * d1;
      boxes.push({
        width: runW,
        height: h,
        depth: d1,
        x: leftX,
        y: h / 2,
        z: zCenter,
      });
      if (i > 0) {
        const zEdge = -length / 2 + i * d1;
        treads.push([
          [-width / 2, zEdge],
          [-width / 2 + runW, zEdge],
        ]);
      }
    }

    const landingH = stepHeight(n1);
    boxes.push({
      width,
      height: landingH,
      depth: landingD,
      x: 0,
      y: landingH / 2,
      z: length / 2 - landingD / 2,
    });
    treads.push([
      [-width / 2, length / 2 - landingD],
      [width / 2, length / 2 - landingD],
    ]);

    const d2 = flightLen / n2;
    const rightX = width / 2 - runW / 2;
    for (let j = 0; j < n2; j++) {
      const h = stepHeight(n1 + 1 + j);
      const zCenter = length / 2 - landingD - (j + 0.5) * d2;
      boxes.push({
        width: runW,
        height: h,
        depth: d2,
        x: rightX,
        y: h / 2,
        z: zCenter,
      });
      if (j > 0) {
        const zEdge = length / 2 - landingD - j * d2;
        treads.push([
          [width / 2 - runW, zEdge],
          [width / 2, zEdge],
        ]);
      }
    }

    const p1: Point2D = [leftX, -length / 2 + flightLen * 0.14];
    const p2: Point2D = [leftX, length / 2 - landingD / 2];
    const p3: Point2D = [rightX, length / 2 - landingD / 2];
    const p4: Point2D = [rightX, -length / 2 + flightLen * 0.14];
    const centerGap: Point2D[] = [
      [-gap / 2, -length / 2],
      [gap / 2, -length / 2],
      [gap / 2, length / 2 - landingD],
      [-gap / 2, length / 2 - landingD],
    ];
    return {
      boxes,
      treads,
      arrows: [direction > 0 ? [p1, p2, p3, p4] : [p4, p3, p2, p1]],
      centerGap,
    };
  }

  // Straight stair
  const steps = stairSteps(rise, length, stair.steps);
  const boxes = steps.map(({ depth, height: h, z }) => ({
    width,
    height: h,
    depth,
    x: 0,
    y: h / 2,
    z,
  }));
  const treads: [Point2D, Point2D][] = steps
    .slice(0, -1)
    .map(({ z, depth }) => {
      const along = z + depth / 2;
      return [
        [-width / 2, along],
        [width / 2, along],
      ];
    });
  return {
    boxes,
    treads,
    arrows: [
      [
        [0, -direction * length * 0.36],
        [0, direction * length * 0.36],
      ],
    ],
  };
}

function splitPolygon(polygon: Point2D[], start: Point2D, end: Point2D) {
  const dx = end[0] - start[0];
  const dz = end[1] - start[1];
  const length = Math.hypot(dx, dz);
  const inside: Point2D[] = [];
  const outside: Point2D[] = [];
  const distance = ([x, z]: Point2D) => {
    const signed =
      (dx / length) * (z - start[1]) - (dz / length) * (x - start[0]);
    return Math.abs(signed) <= GEOMETRY_TOLERANCE ? 0 : signed;
  };

  let previous = polygon.at(-1);
  if (!previous) return { inside, outside };
  let last = distance(previous);
  for (const point of polygon) {
    const next = distance(point);
    if ((last < 0 && next > 0) || (last > 0 && next < 0)) {
      const t = last / (last - next);
      const intersection: Point2D = [
        previous[0] + (point[0] - previous[0]) * t,
        previous[1] + (point[1] - previous[1]) * t,
      ];
      inside.push(intersection);
      outside.push(intersection);
    }
    if (next >= 0) inside.push(point);
    if (next <= 0) outside.push(point);
    previous = point;
    last = next;
  }
  return { inside, outside };
}

// Each rejected piece lies outside a different edge of the convex cutout.
export function subtractFootprint(
  polygon: Point2D[],
  cutout: Point2D[],
): Point2D[][] {
  const pieces: Point2D[][] = [];
  let inside = polygon;
  let start = cutout.at(-1);
  if (!start) return [polygon];
  for (const end of cutout) {
    if (Math.hypot(end[0] - start[0], end[1] - start[1]) > GEOMETRY_TOLERANCE) {
      const split = splitPolygon(inside, start, end);
      if (roomArea({ polygon: split.outside }) > GEOMETRY_TOLERANCE ** 2)
        pieces.push(split.outside);
      inside = split.inside;
    }
    start = end;
  }
  return pieces;
}

export function footprintBounds(polygon: Point2D[]) {
  let left = Infinity;
  let right = -Infinity;
  let front = Infinity;
  let back = -Infinity;
  for (const [x, z] of polygon) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    front = Math.min(front, z);
    back = Math.max(back, z);
  }
  return { left, right, front, back };
}
