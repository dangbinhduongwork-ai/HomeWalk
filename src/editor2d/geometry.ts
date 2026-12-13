import { furnitureFootprint } from '../schema/furniture';
import { siteOutline } from '../schema/site';
import {
  GEOMETRY_TOLERANCE as EPSILON,
  pointsCoincide,
  roomArea,
  wallLength,
} from '../schema/geometry';
import type {
  FurnitureItem,
  HouseFile,
  Opening,
  Room,
  Point2D,
  Stair,
  Wall,
} from '../schema/house-file';
import { stairFootprint } from '../view3d/geometry';

type Segment = Pick<Wall, 'start' | 'end'>;

export function roundToGrid(value: number, step = 0.1) {
  if (!Number.isFinite(step) || step <= 0) return value;
  return Math.round(Math.round(value / step) * step * 1e6) / 1e6 || 0;
}

export function snapPoint(
  point: Point2D,
  walls: readonly Segment[],
  endpointRadius: number,
  step = 0.1,
): Point2D {
  let nearest: Point2D | undefined;
  let distance = endpointRadius;
  for (const { start, end } of walls) {
    for (const endpoint of [start, end]) {
      const gap = wallLength({ start: point, end: endpoint });
      if (gap <= distance) {
        nearest = endpoint;
        distance = gap;
      }
    }
  }
  const [x, y] = point;
  return nearest ? [...nearest] : [roundToGrid(x, step), roundToGrid(y, step)];
}

export function projectOntoWall(point: Point2D, { start, end }: Segment) {
  const [dx, dy] = difference(end, start);
  const length = Math.hypot(dx, dy);
  const [x, y] = difference(point, start);
  const offset =
    length <= EPSILON
      ? 0
      : Math.max(0, Math.min(length, x * (dx / length) + y * (dy / length)));
  const distance =
    length <= EPSILON
      ? Math.hypot(x, y)
      : Math.hypot(x - (dx / length) * offset, y - (dy / length) * offset);
  return { offset, distance };
}

function difference(a: Point2D, b: Point2D): Point2D {
  return [a[0] - b[0], a[1] - b[1]];
}

function cross(a: Point2D, b: Point2D): number {
  return a[0] * b[1] - a[1] * b[0];
}

type Cut = { point: Point2D; offset: number };
type CutSegment = Segment & {
  length: number;
  direction: Point2D;
  cuts: Cut[];
};

function addIntersections(a: CutSegment, b: CutSegment): void {
  const between = difference(b.start, a.start);
  const determinant = cross(a.direction, b.direction);
  if (Math.abs(determinant) <= Number.EPSILON) {
    for (const [source, target] of [
      [a, b],
      [b, a],
    ] as const) {
      for (const point of [source.start, source.end]) {
        const { offset, distance } = projectOntoWall(point, target);
        if (distance <= EPSILON) target.cuts.push({ point, offset });
      }
    }
    return;
  }

  const aOffset = cross(between, b.direction) / determinant;
  const bOffset = cross(between, a.direction) / determinant;
  if (
    aOffset < -EPSILON ||
    aOffset > a.length + EPSILON ||
    bOffset < -EPSILON ||
    bOffset > b.length + EPSILON
  ) {
    return;
  }

  const point: Point2D =
    Math.abs(aOffset) <= EPSILON
      ? a.start
      : Math.abs(aOffset - a.length) <= EPSILON
        ? a.end
        : Math.abs(bOffset) <= EPSILON
          ? b.start
          : Math.abs(bOffset - b.length) <= EPSILON
            ? b.end
            : [
                a.start[0] + a.direction[0] * aOffset,
                a.start[1] + a.direction[1] * aOffset,
              ];
  a.cuts.push({ point, offset: aOffset });
  b.cuts.push({ point, offset: bOffset });
}

type Vertex = { point: Point2D; outgoing: Edge[] };
type Edge = { to: Vertex; reverse?: Edge; visited: boolean };

function wallGraph(walls: readonly Segment[]): Vertex[] {
  const segments: CutSegment[] = [];
  for (const wall of walls) {
    const length = wallLength(wall);
    if (!Number.isFinite(length) || length <= EPSILON) continue;
    const [dx, dy] = difference(wall.end, wall.start);
    const segment: CutSegment = {
      ...wall,
      length,
      direction: [dx / length, dy / length],
      cuts: [
        { point: wall.start, offset: 0 },
        { point: wall.end, offset: length },
      ],
    };
    for (const previous of segments) addIntersections(previous, segment);
    segments.push(segment);
  }

  const vertices: Vertex[] = [];
  function vertexAt(point: Point2D): Vertex {
    const existing = vertices.find((vertex) =>
      pointsCoincide(vertex.point, point),
    );
    if (existing) return existing;
    const vertex = { point, outgoing: [] };
    vertices.push(vertex);
    return vertex;
  }

  for (const { cuts } of segments) {
    let previous: Vertex | undefined;
    for (const { point } of cuts.sort((a, b) => a.offset - b.offset)) {
      const vertex = vertexAt(point);
      if (
        previous &&
        previous !== vertex &&
        !previous.outgoing.some((edge) => edge.to === vertex)
      ) {
        const forward: Edge = { to: vertex, visited: false };
        const reverse: Edge = {
          to: previous,
          reverse: forward,
          visited: false,
        };
        forward.reverse = reverse;
        previous.outgoing.push(forward);
        vertex.outgoing.push(reverse);
      }
      previous = vertex;
    }
  }

  for (const { point, outgoing } of vertices) {
    const angle = ({ to }: Edge) =>
      Math.atan2(to.point[1] - point[1], to.point[0] - point[0]);
    outgoing.sort((a, b) => angle(a) - angle(b));
  }
  return vertices;
}

function corners(points: Point2D[]): Point2D[] {
  return points.filter((point, index) => {
    const previous = points.at(index - 1);
    const next = points[(index + 1) % points.length];
    return (
      previous &&
      next &&
      projectOntoWall(point, { start: previous, end: next }).distance > EPSILON
    );
  });
}

export function detectRooms(walls: readonly Segment[]): Point2D[][] {
  const rooms: Point2D[][] = [];
  for (const start of wallGraph(walls)) {
    for (const first of start.outgoing) {
      if (first.visited) continue;
      const boundary: Edge[] = [];
      let edge = first;
      do {
        edge.visited = true;
        if (boundary.at(-1) === edge.reverse && boundary.length) boundary.pop();
        else boundary.push(edge);

        // Turn immediately clockwise from the reverse edge to trace one face.
        const { outgoing } = edge.to;
        const reverseIndex = outgoing.findIndex(
          (candidate) => candidate === edge.reverse,
        );
        const next = outgoing.at(reverseIndex - 1);
        if (!next) break;
        edge = next;
      } while (!edge.visited);

      // Remove a dangling branch if the traversal started on it.
      while (boundary.length > 1 && boundary[0] === boundary.at(-1)?.reverse) {
        boundary.pop();
        boundary.shift();
      }
      const face = boundary.map(({ to }) => to.point);
      const polygon = corners(face);
      const origin = polygon[0];
      if (polygon.length < 3 || !origin || new Set(face).size !== face.length)
        continue;

      let signedArea = 0;
      for (const [index, point] of polygon.entries()) {
        const previous = polygon.at(index - 1) ?? origin;
        signedArea += cross(
          difference(previous, origin),
          difference(point, origin),
        );
      }
      if (Number.isFinite(signedArea) && signedArea > 0) {
        rooms.push([...polygon, origin]);
      }
    }
  }
  return rooms;
}

export function sameRoom(first: Point2D[], second: Point2D[]): boolean {
  const a = corners(first.slice(0, -1));
  const b = corners(second.slice(0, -1));
  if (a.length !== b.length) return false;
  return b.some((point, index) => {
    if (!a[0] || !pointsCoincide(a[0], point)) return false;
    return [1, -1].some((direction) =>
      a.every((vertex, offset) => {
        const other = b.at((index + direction * offset) % b.length);
        return other !== undefined && pointsCoincide(vertex, other);
      }),
    );
  });
}

export function containsPoint(polygon: Point2D[], [x, y]: Point2D): boolean {
  let inside = false;
  let previous = polygon.at(-1);
  for (const current of polygon) {
    if (previous) {
      const [ax, ay] = previous;
      const [bx, by] = current;
      if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) {
        inside = !inside;
      }
    }
    previous = current;
  }
  return inside;
}

// The hinge is at the start jamb. Probe only this storey, so exterior
// doors keep opening onto the garden even if the wall is drawn in reverse.
export function doorSwingSign(
  wall: Wall,
  opening: Opening,
  rooms: readonly Room[],
) {
  const length = wallLength(wall);
  if (length <= EPSILON) return 1;
  const dx = (wall.end[0] - wall.start[0]) / length;
  const dy = (wall.end[1] - wall.start[1]) / length;
  const side = wall.thickness / 2 + 0.12;
  const inside = (sign: number) => {
    const point: Point2D = [
      wall.start[0] + dx * opening.offset - dy * side * sign,
      wall.start[1] + dy * opening.offset + dx * side * sign,
    ];
    return rooms.some(
      (room) =>
        room.levelId === wall.levelId && containsPoint(room.polygon, point),
    );
  };
  const inward = !inside(1) && inside(-1) ? -1 : 1;
  return opening.doorSwing === 'outward' ? -inward : inward;
}

export function smallestRoomAt<T extends { polygon: Point2D[] }>(
  rooms: readonly T[],
  point: Point2D,
): T | undefined {
  let smallest: T | undefined;
  let area = Infinity;
  for (const room of rooms) {
    const size = roomArea(room);
    if (size < area && containsPoint(room.polygon, point)) {
      smallest = room;
      area = size;
    }
  }
  return smallest;
}

export function stairAt(
  stairs: readonly Stair[],
  point: Point2D,
): Stair | undefined {
  for (let index = stairs.length - 1; index >= 0; index--) {
    const stair = stairs[index];
    if (stair && containsPoint(stairFootprint(stair), point)) return stair;
  }
  return undefined;
}

export function furnitureAt(
  items: readonly FurnitureItem[],
  point: Point2D,
): FurnitureItem | undefined {
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index];
    if (item && containsPoint(furnitureFootprint(item), point)) return item;
  }
  return undefined;
}

export function planBounds(
  house: HouseFile,
  levelId?: string,
  includeFurniture = false,
  includeSite = true,
) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  function include([x, y]: Point2D) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  for (const wall of house.walls) {
    if (levelId !== undefined && wall.levelId !== levelId) continue;
    const [dx, dy] = difference(wall.end, wall.start);
    const length = wallLength(wall);
    const x = (-dy / length) * (wall.thickness / 2);
    const y = (dx / length) * (wall.thickness / 2);
    for (const point of [wall.start, wall.end]) {
      include([point[0] + x, point[1] + y]);
      include([point[0] - x, point[1] - y]);
    }
  }
  for (const room of house.rooms) {
    if (levelId !== undefined && room.levelId !== levelId) continue;
    for (const point of room.polygon) include(point);
  }
  for (const stair of house.stairs) {
    if (!includeSite && stair.startHeight) continue;
    if (
      levelId !== undefined &&
      stair.levelId !== levelId &&
      stair.toLevelId !== levelId
    )
      continue;
    for (const point of stairFootprint(stair)) include(point);
  }
  if (includeSite)
    for (const s of house.site ?? [])
      if (levelId === undefined || s.levelId === levelId)
        for (const p of siteOutline(s)) include(p);
  if (includeFurniture)
    for (const item of house.furniture) {
      if (levelId !== undefined && item.levelId !== levelId) continue;
      for (const p of furnitureFootprint(item)) include(p);
    }
  const width = right - left;
  const height = bottom - top;
  if (!Number.isFinite(Math.max(width, height))) return undefined;
  return { left, top, width, height };
}

export function roomLabelLayout(polygon: Point2D[]): {
  point: Point2D;
  width: number;
} {
  const levels = [...new Set(polygon.map(([, y]) => y))].sort((a, b) => a - b);
  const middle = (levels[0] ?? 0) / 2 + (levels.at(-1) ?? 0) / 2;
  // Try scanlines between vertex elevations, starting near the middle.
  const lines = levels
    .slice(1)
    .map((y, index) => y / 2 + (levels[index] ?? y) / 2);
  lines.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  for (const y of lines) {
    const crossings: number[] = [];
    let previous = polygon.at(-1);
    for (const current of polygon) {
      if (previous && previous[1] > y !== current[1] > y) {
        crossings.push(
          previous[0] +
            ((y - previous[1]) / (current[1] - previous[1])) *
              (current[0] - previous[0]),
        );
      }
      previous = current;
    }
    crossings.sort((a, b) => a - b);
    let width = 0;
    let point: Point2D = polygon[0] ?? [0, 0];
    for (let index = 0; index < crossings.length; index += 2) {
      const left = crossings[index];
      const right = crossings[index + 1];
      if (left !== undefined && right !== undefined && right - left > width) {
        width = right - left;
        point = [left / 2 + right / 2, y];
      }
    }
    if (width > 0) return { point, width };
  }
  return { point: polygon[0] ?? [0, 0], width: 0 };
}

export function constrainAngle(
  start: Point2D,
  point: Point2D,
  stepDeg = 45,
  gridStep = 0.1,
): Point2D {
  const dx = point[0] - start[0];
  const dy = point[1] - start[1];
  const length = Math.hypot(dx, dy);
  if (length <= EPSILON) return [...start];
  const step = (stepDeg * Math.PI) / 180;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const proj = Math.max(0, dx * cos + dy * sin);
  return [
    roundToGrid(start[0] + cos * proj, gridStep),
    roundToGrid(start[1] + sin * proj, gridStep),
  ];
}

export function alignmentGuides(
  point: Point2D,
  walls: readonly Segment[],
  tolerance: number,
): { snapped: Point2D; guides: [Point2D, Point2D][] } {
  let xTarget: Point2D | undefined;
  let yTarget: Point2D | undefined;
  let xDist = tolerance;
  let yDist = tolerance;
  for (const { start, end } of walls) {
    for (const endpoint of [start, end]) {
      const dx = Math.abs(point[0] - endpoint[0]);
      if (dx <= xDist) {
        xDist = dx;
        xTarget = endpoint;
      }
      const dy = Math.abs(point[1] - endpoint[1]);
      if (dy <= yDist) {
        yDist = dy;
        yTarget = endpoint;
      }
    }
  }
  const snapped: Point2D = [
    xTarget ? xTarget[0] : point[0],
    yTarget ? yTarget[1] : point[1],
  ];
  const guides: [Point2D, Point2D][] = [];
  if (xTarget) guides.push([xTarget, snapped]);
  if (yTarget) guides.push([yTarget, snapped]);
  return { snapped, guides };
}
