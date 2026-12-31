import { furnitureFootprint } from './furniture';
import {
  GEOMETRY_TOLERANCE as EPSILON,
  pointsCoincide,
  roomArea,
  wallLength,
} from './geometry';
import type { HouseFile, Opening, Point2D, Room, Wall } from './house-file';
import { stairFootprint } from './model-geometry';
import type { Region } from './polygons';
import { siteOutline } from './site';

export type Segment = Pick<Wall, 'start' | 'end'>;

function difference(a: Point2D, b: Point2D): Point2D {
  return [a[0] - b[0], a[1] - b[1]];
}

function cross(a: Point2D, b: Point2D): number {
  return a[0] * b[1] - a[1] * b[0];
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

function signedArea(points: readonly Point2D[]): number {
  const origin = points[0];
  if (!origin) return 0;
  let area = 0;
  for (const [index, point] of points.entries()) {
    const previous = points.at(index - 1) ?? origin;
    area += cross(difference(previous, origin), difference(point, origin));
  }
  return area;
}

// A face can pass a vertex twice where a wall links it to an inner room or
// where two outlines touch. Split the walk there into simple loops.
function simpleLoops(boundary: readonly Vertex[]): Vertex[][] {
  const loops: Vertex[][] = [];
  const path: Vertex[] = [];
  for (const vertex of boundary) {
    const seen = path.indexOf(vertex);
    // Two vertices are a wall walked in both directions, not an outline.
    if (seen >= 0) {
      const loop = path.splice(seen);
      if (loop.length > 2) loops.push(loop);
    }
    path.push(vertex);
  }
  if (path.length > 2) loops.push(path);
  return loops;
}

// Closed wall outlines with the voids that other walls enclose inside them.
export function detectFaces(
  walls: readonly Segment[],
): { polygon: Point2D[]; holes: Point2D[][] }[] {
  const vertices = wallGraph(walls);
  const component = new Map<Vertex, number>();
  for (const [index, root] of vertices.entries()) {
    if (component.has(root)) continue;
    const queue = [root];
    component.set(root, index);
    for (let vertex = queue.pop(); vertex; vertex = queue.pop())
      for (const { to } of vertex.outgoing)
        if (!component.has(to)) {
          component.set(to, index);
          queue.push(to);
        }
  }

  const faces: {
    polygon: Point2D[];
    holes: Point2D[][];
    component: number | undefined;
    area: number;
  }[] = [];
  const islands: { hole: Point2D[]; component: number | undefined }[] = [];
  for (const start of vertices) {
    for (const first of start.outgoing) {
      if (first.visited) continue;
      const boundary: Vertex[] = [];
      let edge = first;
      do {
        edge.visited = true;
        boundary.push(edge.to);
        // Turn immediately clockwise from the reverse edge to trace one face.
        const { outgoing } = edge.to;
        const reverseIndex = outgoing.findIndex(
          (candidate) => candidate === edge.reverse,
        );
        const next = outgoing.at(reverseIndex - 1);
        if (!next) break;
        edge = next;
      } while (!edge.visited);

      const outlines: { polygon: Point2D[]; area: number }[] = [];
      const holes: Point2D[][] = [];
      for (const loop of simpleLoops(boundary)) {
        const contour = corners(loop.map(({ point }) => point));
        const area = signedArea(contour);
        if (contour.length < 3 || !Number.isFinite(area) || area === 0)
          continue;
        const polygon = [...contour, contour[0]!];
        if (area > 0) outlines.push({ polygon, area });
        else holes.push(polygon);
      }
      const id = component.get(start);
      if (outlines.length)
        for (const outline of outlines)
          faces.push({
            ...outline,
            component: id,
            holes: holes.filter(
              (hole) =>
                outlines.length === 1 ||
                containsPoint(outline.polygon, insidePoint(hole)),
            ),
          });
      // Seen from outside, a separate group of walls is a void in whatever
      // room surrounds it.
      else for (const hole of holes) islands.push({ hole, component: id });
    }
  }
  for (const { hole, component: id } of islands) {
    let around: (typeof faces)[number] | undefined;
    for (const face of faces)
      if (
        face.component !== id &&
        (!around || face.area < around.area) &&
        containsPoint(face.polygon, hole[0]!)
      )
        around = face;
    around?.holes.push(hole);
  }
  return faces.map(({ polygon, holes }) => ({ polygon, holes }));
}

export function detectRooms(walls: readonly Segment[]): Point2D[][] {
  return detectFaces(walls).map(({ polygon }) => polygon);
}

function insidePoint(polygon: Point2D[]): Point2D {
  return roomLabelLayout(polygon).point;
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

// Floor area only: a point in an enclosed void belongs to another room.
export function roomContains(room: Region, point: Point2D): boolean {
  return (
    containsPoint(room.polygon, point) &&
    !room.holes?.some((hole) => containsPoint(hole, point))
  );
}

// A door without a swing is a bare frame in every view. Sliding doors and
// passages have their own symbols.
export function hasSwingLeaf(opening: Opening): boolean {
  return opening.type === 'door' && opening.doorSwing !== undefined;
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
      (room) => room.levelId === wall.levelId && roomContains(room, point),
    );
  };
  const inward = !inside(1) && inside(-1) ? -1 : 1;
  return opening.doorSwing === 'outward' ? -inward : inward;
}

export function smallestRoomAt<T extends Region>(
  rooms: readonly T[],
  point: Point2D,
): T | undefined {
  let smallest: T | undefined;
  let area = Infinity;
  for (const room of rooms) {
    const size = roomArea(room);
    if (size < area && roomContains(room, point)) {
      smallest = room;
      area = size;
    }
  }
  return smallest;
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
    if (length <= EPSILON) continue;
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

export function roomLabelLayout(
  polygon: Point2D[],
  holes: readonly Point2D[][] = [],
): {
  point: Point2D;
  width: number;
} {
  const rings = [polygon, ...holes];
  const levels = [...new Set(rings.flat().map(([, y]) => y))].sort(
    (a, b) => a - b,
  );
  const middle = (levels[0] ?? 0) / 2 + (levels.at(-1) ?? 0) / 2;
  // Try scanlines between vertex elevations, starting near the middle.
  const lines = levels
    .slice(1)
    .map((y, index) => y / 2 + (levels[index] ?? y) / 2);
  lines.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  for (const y of lines) {
    const crossings: number[] = [];
    for (const ring of rings) {
      let previous = ring.at(-1);
      for (const current of ring) {
        if (previous && previous[1] > y !== current[1] > y) {
          crossings.push(
            previous[0] +
              ((y - previous[1]) / (current[1] - previous[1])) *
                (current[0] - previous[0]),
          );
        }
        previous = current;
      }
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
