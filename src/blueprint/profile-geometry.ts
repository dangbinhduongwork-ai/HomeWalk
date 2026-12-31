import {
  holesAt,
  openHoles,
  stairCutouts,
  surfacePieces,
} from '../schema/surfaces';
import { detectRooms, hasSwingLeaf } from '../schema/plan-geometry';
import type { SiteStrip } from '../schema/house-file';
import { siteOutline } from '../schema/site';
import {
  GEOMETRY_TOLERANCE,
  pointOnWall,
  stairStart,
  wallLength,
} from '../schema/geometry';
import type { HouseFile, Point2D, Wall } from '../schema/house-file';
import type { HouseSelection } from '../schema/house-selection';
import {
  footprintBounds,
  stairGeometryData,
  wallFootprint,
} from '../schema/model-geometry';
import { railLayout, stairWallSides } from '../schema/rail-layout';
import { stairSolids, stairTransform } from '../schema/stair-layout';
import { openingCut, wallPanels } from '../schema/wall-panels';
import type { CutLine } from './plan';

const epsilon = GEOMETRY_TOLERANCE;

export type Projector = (point: Point2D) => Point2D;
export type Finish =
  | 'wall'
  | 'slab'
  | 'door'
  | 'window'
  | 'stair'
  | 'cut'
  | 'roof'
  | 'railing';

export type OpeningDetail = {
  id: string;
  left: number;
  right: number;
  low: number;
  high: number;
  type: 'door' | 'window';
  doorStyle?: 'solid' | 'passage' | 'sliding';
  frameOnly?: boolean;
  width: number;
  height: number;
  visibleRects: { left: number; right: number; low: number; high: number }[];
};

type OpeningMeta = {
  id: string;
  type: 'door' | 'window';
  doorStyle?: 'solid' | 'passage' | 'sliding';
  frameOnly?: boolean;
  width: number;
  height: number;
};

type Surface = {
  key: string;
  finish: Finish;
  selection?: HouseSelection;
  opening?: OpeningMeta;
};

type Face = {
  a: Point2D;
  b: Point2D;
  low: number;
  high: number;
  surface: Surface;
};

export function projector(
  origin: Point2D,
  direction: Point2D,
): Projector | undefined {
  const [x, y] = direction;
  const length = Math.hypot(x, y);
  if (length <= epsilon) return undefined;
  const [ux, uy] = [x / length, y / length];
  return ([px, py]) => {
    const dx = px - origin[0];
    const dy = py - origin[1];
    return [ux * dx + uy * dy, uy * dx - ux * dy];
  };
}

export function sectionProjector([a, b]: CutLine) {
  return projector(a, [b[0] - a[0], b[1] - a[1]]);
}

// Interpolate both the position along the section and height at each
// crossing. A cut running exactly along an edge is also a valid section.
export function siteSection(
  strip: SiteStrip,
  project: Projector,
  elevation: number,
) {
  const corners = siteOutline(strip).map(project);
  const z = [
    strip.startHeight,
    strip.endHeight,
    strip.endHeight,
    strip.startHeight,
  ];
  const points: Point2D[] = [];
  for (const [i, [x, d]] of corners.entries()) {
    const j = (i + 1) % 4,
      [u, v] = corners[j]!;
    if (Math.abs(d) <= epsilon) points.push([x, elevation + z[i]!]);
    else if (Math.abs(v) > epsilon && d > 0 !== v > 0) {
      const t = d / (d - v);
      points.push([x + (u - x) * t, elevation + z[i]! + (z[j]! - z[i]!) * t]);
    }
  }
  points.sort((a, b) => a[0] - b[0]);
  const a = points[0],
    b = points.at(-1);
  if (!a || !b || b[0] - a[0] <= epsilon) return;
  return {
    a,
    b,
    strip,
    base: elevation + Math.min(0, strip.startHeight, strip.endHeight) - 0.16,
  };
}

function stops(values: number[]) {
  return values
    .sort((a, b) => a - b)
    .filter((value, i) => i === 0 || value - values[i - 1]! > epsilon);
}

function facesOf(
  outline: Point2D[],
  low: number,
  high: number,
  surface: Surface,
  project: Projector,
  section: boolean,
): Face[] {
  if (high - low <= epsilon) return [];
  const faces: Face[] = [];
  const crossings: number[] = [];
  const boundary: [number, number][] = [];
  const points = outline
    .map(project)
    .map(([x, depth]): Point2D => [x, Math.abs(depth) <= epsilon ? 0 : depth]);
  let signed = 0;
  let prev = points.at(-1);
  for (const curr of points) {
    if (prev) signed += prev[0] * curr[1] - prev[1] * curr[0];
    prev = curr;
  }
  const ccw = signed > 0;
  const add = (a: Point2D, b: Point2D, finish = surface) => {
    if (Math.abs(b[0] - a[0]) <= epsilon) return;
    faces.push(
      a[0] < b[0]
        ? { a, b, low, high, surface: finish }
        : { a: b, b: a, low, high, surface: finish },
    );
  };
  let a = points.at(-1);
  for (const b of points) {
    if (a) {
      if (!section) add(a, b);
      else if (a[1] === 0 && b[1] === 0) {
        if (Math.abs(b[0] - a[0]) > epsilon && b[0] > a[0] === ccw)
          boundary.push([Math.min(a[0], b[0]), Math.max(a[0], b[0])]);
      } else {
        if (a[1] > 0 !== b[1] > 0) {
          const x = a[0] + ((b[0] - a[0]) * a[1]) / (a[1] - b[1]);
          crossings.push(x);
          const intersection: Point2D = [x, 0];
          if (a[1] > 0) add(a, intersection);
          else add(intersection, b);
        } else if (a[1] >= 0 && b[1] >= 0) add(a, b);
      }
    }
    a = b;
  }
  if (section) {
    const intersections = crossings.sort((a, b) => a - b);
    const cut: Surface =
      surface.finish === 'window' || surface.finish === 'door'
        ? surface
        : { ...surface, key: `cut:${surface.key}`, finish: 'cut' };
    for (let i = 0; i + 1 < intersections.length; i += 2)
      add([intersections[i]!, 0], [intersections[i + 1]!, 0], cut);
    for (const [left, right] of boundary) add([left, 0], [right, 0], cut);
  }
  return faces;
}

function wallStrip(wall: Wall, left: number, right: number, width: number) {
  const angle = Math.atan2(
    wall.end[1] - wall.start[1],
    wall.end[0] - wall.start[0],
  );
  return wallFootprint(
    {
      ...wall,
      start: pointOnWall(wall, left),
      end: pointOnWall(wall, right),
      thickness: width,
    },
    angle,
  );
}

function projectHouse(house: HouseFile, project: Projector, section: boolean) {
  const faces: Face[] = [];
  const levels = new Map(house.levels.map((level) => [level.id, level]));
  const highest = house.levels.length
    ? Math.max(...house.levels.map((level) => level.elevation))
    : -Infinity;
  const cutouts = stairCutouts(house.stairs, levels);
  const stairs = house.stairs.flatMap((stair) => {
    const from = levels.get(stair.levelId);
    const to = levels.get(stair.toLevelId);
    if (!from || !to) return [];
    const start = stairStart(stair, from);
    const rise = to.elevation - start.elevation;
    if (Math.abs(rise) <= epsilon) return [];
    return [
      {
        stair,
        rise,
        low: Math.min(start.elevation, to.elevation),
      },
    ];
  });
  const add = (
    outline: Point2D[],
    low: number,
    high: number,
    surface: Surface,
  ) => faces.push(...facesOf(outline, low, high, surface, project, section));

  for (const level of house.levels) {
    const walls = house.walls.filter(({ levelId }) => levelId === level.id);
    const rooms = house.rooms.filter(({ levelId }) => levelId === level.id);
    const slabSurface: Surface = { key: `slab:${level.id}`, finish: 'slab' };
    const { elevation } = level;
    const slabBottom = elevation - level.floorThickness;
    const slab = (
      outline: Point2D[],
      surface: Surface,
      holes = holesAt(outline, elevation, cutouts),
    ) => {
      if (level.floorThickness <= epsilon) return;
      const pieces = surfacePieces(outline, holes);
      for (const piece of pieces) add(piece, slabBottom, elevation, surface);
    };
    for (const room of rooms) {
      slab(
        room.polygon,
        { ...slabSurface, selection: { kind: 'rooms', id: room.id } },
        openHoles(room, elevation, cutouts),
      );
      const topY = elevation + level.height;
      const bounds = footprintBounds(room.polygon);
      const isRect =
        room.polygon.length === 5 &&
        room.polygon.every(
          ([x, z]) =>
            (x === bounds.left || x === bounds.right) &&
            (z === bounds.front || z === bounds.back),
        );
      const canopy =
        isRect &&
        (room.ceilingMaterial === 'mai-bang' ||
          room.ceilingMaterial === 'mai-tre') &&
        !openHoles(room, topY, cutouts).length;
      if (canopy) {
        const overhang = room.ceilingMaterial === 'mai-bang' ? 0.26 : 0.2;
        add(
          [
            [bounds.left - overhang, bounds.front - overhang],
            [bounds.right + overhang, bounds.front - overhang],
            [bounds.right + overhang, bounds.back + overhang],
            [bounds.left - overhang, bounds.back + overhang],
            [bounds.left - overhang, bounds.front - overhang],
          ],
          topY,
          topY + 0.16,
          {
            key: `roof:${room.id}`,
            finish: 'roof',
            selection: { kind: 'rooms', id: room.id },
          },
        );
      } else if (level.elevation === highest) {
        const thickness = Math.max(0.14, level.floorThickness || 0.16);
        const pieces = surfacePieces(
          room.polygon,
          openHoles(room, topY, cutouts),
        );
        for (const piece of pieces) {
          add(piece, topY, topY + thickness, {
            key: `roof:${room.id}`,
            finish: 'roof',
            selection: { kind: 'rooms', id: room.id },
          });
        }
      }
    }
    if (rooms.length === 0)
      for (const outline of detectRooms(walls)) slab(outline, slabSurface);

    for (const wall of walls) {
      const length = wallLength(wall);
      if (length <= epsilon) continue;
      const height = wall.height ?? level.height;
      const openings = house.openings
        .filter(({ wallId }) => wallId === wall.id)
        .map((opening) => ({
          opening,
          cut: openingCut(length, height, opening),
        }))
        .filter(
          ({ cut }) =>
            cut.right - cut.left > epsilon && cut.high - cut.low > epsilon,
        );
      const selection: HouseSelection = { kind: 'walls', id: wall.id };
      const isRail = wall.material === 'glass-railing';
      const surface: Surface = {
        key: `${isRail ? 'rail' : 'wall'}:${wall.id}`,
        finish: isRail ? 'railing' : 'wall',
        selection,
      };
      for (const { left, right, low, high } of wallPanels(
        length,
        height,
        openings.map(({ cut }) => cut),
      ))
        add(
          wallStrip(wall, left, right, wall.thickness),
          elevation + low,
          elevation + high,
          surface,
        );
      slab(wallStrip(wall, 0, length, wall.thickness), {
        ...slabSurface,
        selection,
      });
      for (const { opening, cut } of openings) {
        if (opening.doorStyle === 'passage') continue;
        const { left, right, low, high } = cut;
        add(
          wallStrip(wall, left, right, Math.min(wall.thickness / 3, 0.055)),
          elevation + low,
          elevation + high,
          {
            key: `opening:${opening.id}`,
            finish: opening.type,
            selection,
            opening: {
              id: opening.id,
              type: opening.type,
              doorStyle: opening.doorStyle,
              frameOnly:
                opening.type === 'door' &&
                opening.doorStyle !== 'sliding' &&
                !hasSwingLeaf(opening),
              width: opening.width,
              height: opening.height,
            },
          },
        );
      }
    }
  }

  for (const { stair, rise, low } of stairs) {
    const surface: Surface = { key: 'stair:' + stair.id, finish: 'stair' };
    for (const { polygon, bottom, top } of stairSolids(stair, rise)) {
      add(polygon, low + bottom, low + top, surface);
    }
    if (stair.railing) {
      const data = stairGeometryData(stair, rise);
      const { world } = stairTransform(stair);
      const railHeight = stair.railHeight ?? 0.9;
      const railSurface: Surface = {
        key: `stair-rail:${stair.id}`,
        finish: 'railing',
      };
      for (const rail of railLayout(
        stair,
        data,
        stairWallSides(stair, house.walls),
      )) {
        for (let i = 1; i < rail.length; i++) {
          const p0 = rail[i - 1]!;
          const p1 = rail[i]!;
          const a = world([p0.x, p0.z]);
          const b = world([p1.x, p1.z]);
          const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (segLen <= epsilon) continue;
          const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
          const outline = wallFootprint(
            {
              id: '',
              levelId: stair.levelId,
              start: a,
              end: b,
              thickness: 0.045,
              material: 'glass-railing',
            },
            angle,
          );
          const railLow = low + Math.min(p0.y, p1.y);
          const railHigh = low + Math.max(p0.y, p1.y) + railHeight;
          add(outline, railLow, railHigh, railSurface);
        }
      }
    }
  }
  return faces;
}

const depthAt = ({ a, b }: Face, x: number) =>
  a[1] + (b[1] - a[1]) * ((x - a[0]) / (b[0] - a[0]));

function columnStops(faces: Face[]) {
  const values = faces.flatMap(({ a, b }) => [a[0], b[0]]);
  for (const [index, first] of faces.entries()) {
    for (let i = index + 1; i < faces.length; i++) {
      const second = faces[i]!;
      const left = Math.max(first.a[0], second.a[0]);
      const right = Math.min(first.b[0], second.b[0]);
      if (
        right - left <= epsilon ||
        Math.min(first.high, second.high) - Math.max(first.low, second.low) <=
          epsilon
      )
        continue;
      const start = depthAt(first, left) - depthAt(second, left);
      const end = depthAt(first, right) - depthAt(second, right);
      if (
        (start < -epsilon && end > epsilon) ||
        (start > epsilon && end < -epsilon)
      )
        values.push(left + ((right - left) * start) / (start - end));
    }
  }
  return stops(values);
}

type Band = { low: number; high: number; surface: Surface };
type Column = { left: number; right: number; bands: Band[] };

function visibleBands(faces: Face[], x: number) {
  const active = faces
    .filter(({ a, b }) => x > a[0] && x < b[0])
    .map((face) => ({ ...face, depth: depthAt(face, x) }))
    .sort(
      (a, b) =>
        a.depth - b.depth ||
        Number(b.surface.finish === 'cut') - Number(a.surface.finish === 'cut'),
    );
  const values = stops(active.flatMap(({ low, high }) => [low, high]));
  const bands: Band[] = [];
  for (const [index, high] of values.slice(1).entries()) {
    const low = values[index]!;
    const middle = (low + high) / 2;
    const nearest = active.find(
      (face) => face.low < middle && face.high > middle,
    );
    if (!nearest) continue;
    const previous = bands.at(-1);
    if (
      previous &&
      low - previous.high <= epsilon &&
      previous.surface.key === nearest.surface.key &&
      previous.surface.selection?.id === nearest.surface.selection?.id &&
      previous.surface.selection?.kind === nearest.surface.selection?.kind
    )
      previous.high = high;
    else bands.push({ low, high, surface: nearest.surface });
  }
  return bands;
}

export function projectProfile(
  house: HouseFile,
  project: Projector,
  section: boolean,
) {
  const faces = projectHouse(house, project, section);
  const columns: Column[] = [];
  const lines: { a: Point2D; b: Point2D }[] = [];
  const openingMap = new Map<string, OpeningDetail>();
  const values = columnStops(faces);
  let previous: Band[] = [];
  for (const [index, left] of values.entries()) {
    const right = values[index + 1];
    const bands =
      right === undefined ? [] : visibleBands(faces, (left + right) / 2);
    const heights = stops(
      [...previous, ...bands].flatMap(({ low, high }) => [low, high]),
    );
    for (const [i, high] of heights.slice(1).entries()) {
      const low = heights[i]!;
      const y = (low + high) / 2;
      const keyAt = (bands: Band[]) =>
        bands.find((band) => band.low < y && band.high > y)?.surface.key;
      if (keyAt(previous) !== keyAt(bands))
        lines.push({ a: [left, low], b: [left, high] });
    }
    if (right !== undefined) {
      const horizontal = stops(bands.flatMap(({ low, high }) => [low, high]));
      for (const y of horizontal) {
        const below = bands.find(({ high }) => Math.abs(high - y) <= epsilon);
        const above = bands.find(({ low }) => Math.abs(low - y) <= epsilon);
        if (below?.surface.key !== above?.surface.key)
          lines.push({ a: [left, y], b: [right, y] });
      }
      if (bands.length) {
        columns.push({ left, right, bands });
        for (const band of bands) {
          const meta = band.surface.opening;
          if (!meta) continue;
          const existing = openingMap.get(meta.id);
          if (existing) {
            existing.left = Math.min(existing.left, left);
            existing.right = Math.max(existing.right, right);
            existing.low = Math.min(existing.low, band.low);
            existing.high = Math.max(existing.high, band.high);
            const mergeable = existing.visibleRects.find(
              (r) =>
                Math.abs(r.right - left) <= epsilon &&
                Math.abs(r.low - band.low) <= epsilon &&
                Math.abs(r.high - band.high) <= epsilon,
            );
            if (mergeable) mergeable.right = right;
            else
              existing.visibleRects.push({
                left,
                right,
                low: band.low,
                high: band.high,
              });
          } else {
            openingMap.set(meta.id, {
              id: meta.id,
              left,
              right,
              low: band.low,
              high: band.high,
              type: meta.type,
              doorStyle: meta.doorStyle,
              frameOnly: meta.frameOnly,
              width: meta.width,
              height: meta.height,
              visibleRects: [{ left, right, low: band.low, high: band.high }],
            });
          }
        }
      }
    }
    previous = bands;
  }
  return { columns, lines, openings: [...openingMap.values()] };
}
