import {
  GEOMETRY_TOLERANCE,
  pointOnWall,
  sliderSymbol,
  stairStart,
  wallLength,
} from '../schema/geometry';
import type { HouseFile, Point2D } from '../schema/house-file';
import { levelPlan } from '../schema/level-plan';
import {
  stairFootprint,
  stairGeometryData,
  wallFootprint,
} from '../schema/model-geometry';
import {
  doorSwingSign,
  hasSwingLeaf,
  planBounds,
  roomLabelLayout,
} from '../schema/plan-geometry';
import { railLayout, stairWallSides } from '../schema/rail-layout';
import { siteOutline } from '../schema/site';
import { stairTransform } from '../schema/stair-layout';
import { extractStructuralGrid } from './grid';
import { defaultCrossCut, defaultCut } from './plan';
import type { CutLine } from './plan';
import {
  projector,
  projectProfile,
  sectionProjector,
  siteSection,
} from './profile-geometry';
import type { Projector } from './profile-geometry';
import type { Sheet } from './sheets';

type DxfLayer =
  | 'WALL'
  | 'OPENING'
  | 'STAIR'
  | 'FURNITURE'
  | 'GRID'
  | 'SITE'
  | 'DIM'
  | 'TEXT';

const LAYER_COLORS: Record<DxfLayer, number> = {
  WALL: 7,
  OPENING: 4,
  STAIR: 3,
  FURNITURE: 8,
  GRID: 1,
  SITE: 2,
  DIM: 5,
  TEXT: 7,
};

function fmt(value: number): string {
  return (Math.abs(value) < 1e-6 ? 0 : value).toFixed(3);
}

function cleanText(text: string, asciiOnly = false): string {
  const flat = text.replaceAll(/[\r\n]+/g, ' ').trim();
  if (asciiOnly) {
    return flat
      .normalize('NFD')
      .replaceAll(/[\u0300-\u036f]/g, '')
      .replaceAll('đ', 'd')
      .replaceAll('Đ', 'D');
  }
  return Array.from(flat)
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      if (code <= 0x7f) return ch;
      if (code <= 0xffff)
        return `\\U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
      return ch;
    })
    .join('');
}

class DxfWriter {
  private readonly entities: string[] = [];
  private readonly asciiOnly: boolean;

  constructor(asciiOnly = false) {
    this.asciiOnly = asciiOnly;
  }

  line(layer: DxfLayer, a: Point2D, b: Point2D, ltype?: 'DASHDOT') {
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) <= 1e-4) return;
    const parts = ['0', 'LINE', '8', layer];
    if (ltype) parts.push('6', ltype);
    parts.push(
      '10',
      fmt(a[0]),
      '20',
      fmt(a[1]),
      '11',
      fmt(b[0]),
      '21',
      fmt(b[1]),
    );
    this.entities.push(parts.join('\n'));
  }

  polyline(layer: DxfLayer, pts: readonly Point2D[], closed = false) {
    if (pts.length < 2) return;
    let vertices = pts;
    if (closed && pts.length > 2) {
      const first = pts[0]!;
      const last = pts.at(-1)!;
      if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-4)
        vertices = pts.slice(0, -1);
    }
    if (vertices.length < 2) return;
    const chunks = [
      `0\nPOLYLINE\n8\n${layer}\n66\n1\n10\n0\n20\n0\n30\n0\n70\n${closed ? '1' : '0'}`,
    ];
    for (const [x, y] of vertices) {
      chunks.push(`0\nVERTEX\n8\n${layer}\n10\n${fmt(x)}\n20\n${fmt(y)}`);
    }
    chunks.push(`0\nSEQEND\n8\n${layer}`);
    this.entities.push(chunks.join('\n'));
  }

  circle(layer: DxfLayer, center: Point2D, radius: number) {
    if (radius <= 1e-4) return;
    this.entities.push(
      [
        '0',
        'CIRCLE',
        '8',
        layer,
        '10',
        fmt(center[0]),
        '20',
        fmt(center[1]),
        '40',
        fmt(radius),
      ].join('\n'),
    );
  }

  arc(
    layer: DxfLayer,
    center: Point2D,
    radius: number,
    startDeg: number,
    endDeg: number,
  ) {
    if (radius <= 1e-4) return;
    this.entities.push(
      [
        '0',
        'ARC',
        '8',
        layer,
        '10',
        fmt(center[0]),
        '20',
        fmt(center[1]),
        '40',
        fmt(radius),
        '50',
        fmt(startDeg),
        '51',
        fmt(endDeg),
      ].join('\n'),
    );
  }

  text(layer: DxfLayer, pos: Point2D, height: number, content: string) {
    const safe = cleanText(content, this.asciiOnly);
    if (!safe) return;
    this.entities.push(
      [
        '0',
        'TEXT',
        '8',
        layer,
        '10',
        fmt(pos[0]),
        '20',
        fmt(pos[1]),
        '40',
        fmt(height),
        '1',
        safe,
      ].join('\n'),
    );
  }

  build(): string {
    const layerEntries = [
      '0\nLAYER\n2\n0\n70\n0\n62\n7\n6\nCONTINUOUS',
      ...(Object.keys(LAYER_COLORS) as DxfLayer[]).map(
        (name) =>
          `0\nLAYER\n2\n${name}\n70\n0\n62\n${LAYER_COLORS[name]}\n6\n${name === 'GRID' ? 'DASHDOT' : 'CONTINUOUS'}`,
      ),
    ];
    return [
      '0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n0\nENDSEC',
      '0\nSECTION\n2\nTABLES',
      '0\nTABLE\n2\nLTYPE\n70\n2',
      '0\nLTYPE\n2\nCONTINUOUS\n70\n0\n3\nSolid line\n72\n65\n73\n0\n40\n0',
      '0\nLTYPE\n2\nDASHDOT\n70\n0\n3\nDash dot\n72\n65\n73\n4\n40\n1200\n49\n600\n49\n-200\n49\n200\n49\n-200',
      '0\nENDTAB',
      `0\nTABLE\n2\nLAYER\n70\n${layerEntries.length}`,
      ...layerEntries,
      '0\nENDTAB\n0\nENDSEC',
      '0\nSECTION\n2\nENTITIES',
      ...this.entities,
      '0\nENDSEC\n0\nEOF\n',
    ].join('\n');
  }
}

function toCad([x, y]: Point2D): Point2D {
  return [x * 1000, -y * 1000];
}

export function exportPlanDxf(
  house: HouseFile,
  levelId: string,
  options: {
    showFurniture?: boolean;
    showGrid?: boolean;
    asciiOnly?: boolean;
  } = {},
): string {
  const writer = new DxfWriter(options.asciiOnly);
  const plan = levelPlan(house, levelId);
  const { showFurniture = true, showGrid = true } = options;

  for (const strip of plan.site) {
    writer.polyline('SITE', siteOutline(strip).map(toCad), true);
  }

  for (const room of plan.rooms) {
    const pts = room.polygon.slice(0, -1).map(toCad);
    if (pts.length >= 3) {
      writer.polyline('DIM', pts, true);
      for (const hole of room.holes ?? [])
        writer.polyline('DIM', hole.slice(0, -1).map(toCad), true);
      // The vertex average can lie outside an L-shaped room.
      const { point } = roomLabelLayout(room.polygon, room.holes);
      writer.text('TEXT', toCad(point), 220, room.name);
    }
  }

  for (const wall of plan.walls) {
    const len = wallLength(wall);
    if (len <= GEOMETRY_TOLERANCE) continue;
    const angle = Math.atan2(
      wall.end[1] - wall.start[1],
      wall.end[0] - wall.start[0],
    );
    const cuts = plan.openings
      .filter((o) => o.wallId === wall.id)
      .map((opening) => ({
        opening,
        left: Math.max(0, opening.offset - opening.width / 2),
        right: Math.min(len, opening.offset + opening.width / 2),
      }))
      .sort((a, b) => a.left - b.left);
    const stops = [0, len, ...cuts.flatMap((c) => [c.left, c.right])]
      .sort((a, b) => a - b)
      .filter((v, i, arr) => i === 0 || v - arr[i - 1]! > GEOMETRY_TOLERANCE);

    for (let i = 1; i < stops.length; i++) {
      const l = stops[i - 1]!;
      const r = stops[i]!;
      const mid = (l + r) / 2;
      if (cuts.some((c) => c.left < mid && mid < c.right)) continue;
      const seg = {
        ...wall,
        start: pointOnWall(wall, l),
        end: pointOnWall(wall, r),
      };
      writer.polyline('WALL', wallFootprint(seg, angle).map(toCad), true);
    }

    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const nx = -dy;
    const ny = dx;
    const openings = plan.openings.filter((o) => o.wallId === wall.id);
    for (const { opening, left, right } of cuts) {
      const startPt = pointOnWall(wall, left);
      const endPt = pointOnWall(wall, right);
      const half = wall.thickness / 2;
      const localToWorld = ([lx, ly]: Point2D): Point2D => [
        startPt[0] + lx * dx + ly * nx,
        startPt[1] + lx * dy + ly * ny,
      ];
      writer.line(
        'OPENING',
        toCad(localToWorld([0, -half])),
        toCad(localToWorld([0, half])),
      );
      writer.line(
        'OPENING',
        toCad(localToWorld([right - left, -half])),
        toCad(localToWorld([right - left, half])),
      );
      if (opening.type === 'window') {
        for (const offset of [-half * 0.42, half * 0.42]) {
          writer.line(
            'OPENING',
            toCad(localToWorld([0, offset])),
            toCad(localToWorld([right - left, offset])),
          );
        }
      } else if (opening.doorStyle === 'sliding') {
        for (const [a, b] of sliderSymbol(wall, opening, openings)) {
          writer.line(
            'OPENING',
            toCad(localToWorld(a)),
            toCad(localToWorld(b)),
          );
        }
      } else if (hasSwingLeaf(opening)) {
        const sign = doorSwingSign(wall, opening, plan.rooms);
        const w = right - left;
        const hinge = toCad(startPt);
        const leafEnd = toCad(localToWorld([0, w * sign]));
        const latch = toCad(endPt);
        writer.line('OPENING', hinge, leafEnd);
        const a1 =
          (Math.atan2(latch[1] - hinge[1], latch[0] - hinge[0]) * 180) /
          Math.PI;
        const a2 =
          (Math.atan2(leafEnd[1] - hinge[1], leafEnd[0] - hinge[0]) * 180) /
          Math.PI;
        const startA = ((a1 % 360) + 360) % 360;
        const endA = ((a2 % 360) + 360) % 360;
        const sweep = (endA - startA + 360) % 360;
        if (sweep <= 180) writer.arc('OPENING', hinge, w * 1000, startA, endA);
        else writer.arc('OPENING', hinge, w * 1000, endA, startA);
      }
    }
  }

  for (const stair of house.stairs) {
    if (stair.levelId !== levelId && stair.toLevelId !== levelId) continue;
    const from = house.levels.find((l) => l.id === stair.levelId);
    const to = house.levels.find((l) => l.id === stair.toLevelId);
    const rise =
      (to?.elevation ?? 0) - (from ? stairStart(stair, from).elevation : 0);
    const data = stairGeometryData(stair, rise);
    const { world } = stairTransform(stair);
    writer.polyline('STAIR', stairFootprint(stair).map(toCad), true);
    if (data.centerGap) {
      writer.polyline(
        'STAIR',
        data.centerGap.map((p) => toCad(world(p))),
        true,
      );
    }
    if (data.spiral) {
      writer.circle(
        'STAIR',
        toCad(stair.position),
        data.spiral.poleRadius * 1000,
      );
    }
    for (const [a, b] of data.treads) {
      writer.line('STAIR', toCad(world(a)), toCad(world(b)));
    }
    for (const rail of railLayout(
      stair,
      data,
      stairWallSides(stair, house.walls),
    )) {
      writer.polyline(
        'STAIR',
        rail.map(({ x, z }) => toCad(world([x, z]))),
        false,
      );
    }
  }

  if (showFurniture) {
    for (const item of plan.furniture) {
      const kind = item.kind.trim().toLowerCase();
      if (kind === 'person') continue;
      const [w, d] = item.size;
      const rad = (item.rotationDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      if (['shrub', 'tree', 'planter', 'cylinder'].includes(kind)) {
        writer.circle('FURNITURE', toCad(item.position), Math.min(w, d) * 500);
      } else {
        const localCorners: readonly Point2D[] = [
          [-w / 2, -d / 2],
          [w / 2, -d / 2],
          [w / 2, d / 2],
          [-w / 2, d / 2],
        ];
        const corners: Point2D[] = localCorners.map(([lx, ly]) =>
          toCad([
            item.position[0] + lx * cos - ly * sin,
            item.position[1] + lx * sin + ly * cos,
          ]),
        );
        writer.polyline('FURNITURE', corners, true);
      }
    }
  }

  if (showGrid) {
    const bounds = planBounds(house, levelId, false, false);
    if (bounds) {
      const grid = extractStructuralGrid(plan.walls);
      const top = -bounds.top * 1000 + 1800;
      const bottom = -(bounds.top + bounds.height) * 1000 - 1000;
      const left = bounds.left * 1000 - 1800;
      const right = (bounds.left + bounds.width) * 1000 + 1000;
      for (const axis of grid.vertical) {
        const x = axis.coord * 1000;
        writer.line('GRID', [x, top], [x, bottom], 'DASHDOT');
        writer.circle('GRID', [x, top + 250], 250);
        writer.text('TEXT', [x - 80, top + 150], 200, axis.label);
      }
      for (const axis of grid.horizontal) {
        const y = -axis.coord * 1000;
        writer.line('GRID', [left, y], [right, y], 'DASHDOT');
        writer.circle('GRID', [left - 250, y], 250);
        writer.text('TEXT', [left - 330, y - 100], 200, axis.label);
      }
    }
  }

  return writer.build();
}

export function exportProfileDxf(
  house: HouseFile,
  projection: Projector,
  section: boolean,
  options: { asciiOnly?: boolean } = {},
): string {
  const writer = new DxfWriter(options.asciiOnly);
  const { lines, openings } = projectProfile(house, projection, section);
  if (section) {
    for (const strip of house.site ?? []) {
      const level = house.levels.find((l) => l.id === strip.levelId);
      if (!level) continue;
      const cut = siteSection(strip, projection, level.elevation);
      if (!cut) continue;
      writer.polyline(
        'SITE',
        [
          [cut.a[0] * 1000, cut.a[1] * 1000],
          [cut.b[0] * 1000, cut.b[1] * 1000],
          [cut.b[0] * 1000, cut.base * 1000],
          [cut.a[0] * 1000, cut.base * 1000],
        ],
        true,
      );
    }
  }
  for (const seg of lines) {
    writer.line(
      'WALL',
      [seg.a[0] * 1000, seg.a[1] * 1000],
      [seg.b[0] * 1000, seg.b[1] * 1000],
    );
  }
  for (const o of openings) {
    for (const r of o.visibleRects) {
      writer.polyline(
        'OPENING',
        [
          [r.left * 1000, r.low * 1000],
          [r.right * 1000, r.low * 1000],
          [r.right * 1000, r.high * 1000],
          [r.left * 1000, r.high * 1000],
        ],
        true,
      );
    }
  }
  return writer.build();
}

const ELEVATION_ANGLES: Record<string, number> = {
  'elevation:bac': 0,
  'elevation:dong': Math.PI / 2,
  'elevation:nam': Math.PI,
  'elevation:tay': (3 * Math.PI) / 2,
};

export function exportSheetDxf(
  house: HouseFile,
  sheet: Sheet,
  options: {
    cut?: CutLine;
    cutB?: CutLine;
    showFurniture?: boolean;
    showGrid?: boolean;
    asciiOnly?: boolean;
  } = {},
): string | undefined {
  if (sheet.levelId) {
    return exportPlanDxf(house, sheet.levelId, options);
  }
  if (sheet.id in ELEVATION_ANGLES) {
    const origin = house.walls[0]?.start ??
      house.rooms[0]?.polygon[0] ??
      house.stairs[0]?.position ?? [0, 0];
    const north = ((house.meta.northAngleDeg % 360) * Math.PI) / 180;
    const theta = north + ELEVATION_ANGLES[sheet.id]!;
    const project = projector(origin, [Math.sin(theta), -Math.cos(theta)]);
    return project
      ? exportProfileDxf(house, project, false, options)
      : undefined;
  }
  if (sheet.id === 'section') {
    const cut = options.cut ?? defaultCut(house);
    const project = cut && sectionProjector(cut);
    return project
      ? exportProfileDxf(house, project, true, options)
      : undefined;
  }
  if (sheet.id === 'section-b') {
    const cutB = options.cutB ?? defaultCrossCut(house);
    const project = cutB && sectionProjector(cutB);
    return project
      ? exportProfileDxf(house, project, true, options)
      : undefined;
  }
  return undefined;
}
