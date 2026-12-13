import type { HouseFile, Level, Point2D } from '../schema/house-file';
import type { HouseSelection } from '../schema/house-selection';
import { defaultCut, drawFloorPlan } from './plan';
import type { CutLine } from './plan';
import {
  projector,
  projectProfile,
  sectionProjector,
  siteSection,
} from './profile-geometry';
import { siteNames } from '../schema/site';
import type { Finish, Projector } from './profile-geometry';
import {
  accent,
  elevationMark,
  escapeXml,
  fitText,
  ink,
  label,
  line,
  number,
  path,
  point,
  rect,
  rule,
  secondary,
  selectionAttributes,
  svg,
} from './svg';
import type { Drawing } from './svg';

export type Paper = 'A3' | 'A4';
export type Scale = 50 | 100 | 125;
export type SheetOptions = {
  paper: Paper;
  scale: Scale;
  date: string;
  cut?: CutLine;
};
export type Sheet = {
  id: string;
  title: string;
  levelId?: string;
  width: number;
  height: number;
  fits: boolean;
  plan?: { scale: number };
  svg: string;
};

const sizes = { A3: [420, 297], A4: [297, 210] } as const;
const margin = 7;
const heading = 13;
const footer = 19;
const clearance = 4;

const directions = [
  ['bac', 'Bắc', 0],
  ['dong', 'Đông', Math.PI / 2],
  ['nam', 'Nam', Math.PI],
  ['tay', 'Tây', (3 * Math.PI) / 2],
] as const;

const finishes: Record<Finish, string> = {
  wall: '#f7f9f8',
  slab: '#dce4e6',
  door: '#e8eeed',
  window: '#cee1e7',
  stair: '#e9eff0',
  cut: 'url(#cut-hatch)',
};

function levelMarkers(
  levels: Level[],
  right: number,
  scale: number,
  siteMarks: { z: number; name: string }[] = [],
) {
  const marks = new Map<number, Set<string>>();
  for (const { name, elevation, height } of levels) {
    const put = (meters: number, text: string) => {
      const key = Math.round(meters * 1000);
      const names = marks.get(key) ?? new Set<string>();
      names.add(text);
      marks.set(key, names);
    };
    put(elevation, name);
    put(elevation + height, `Trần ${name}`);
  }
  for (const { z, name } of siteMarks) {
    const key = Math.round(z * 1000);
    const names = marks.get(key) ?? new Set<string>();
    names.add(name);
    marks.set(key, names);
  }
  let previous = -Infinity;
  let widest = 0;
  const content = [...marks]
    .sort(([a], [b]) => b - a)
    .map(([mm, names]) => {
      const y = (-mm / 1000) * scale;
      const textY = Math.max(y, previous + 4.8);
      previous = textY;
      const value = elevationMark(mm / 1000);
      const name = [...names].join(' / ');
      widest = Math.max(
        widest,
        siteMarks.length
          ? 7 + name.length * 1.5
          : name.length * 1.65 + value.length * 1.7,
      );
      return (
        path(
          `M${point([right + 1, y])}H${number(right + 5)}L${point([right + 9, textY])}H${number(right + 13)}`,
          {
            stroke: rule,
            'stroke-width': 0.22,
          },
        ) +
        path(`M${point([right + 2, y])}l1.1 -1.7h-2.2z`, { fill: accent }) +
        label(value, [right + 14, textY + 0.76], 2.55, {
          fill: accent,
          'font-weight': 700,
          'data-elevation': value,
        }) +
        label(name, [right + 26, textY + 0.76], 2.4, { fill: secondary })
      );
    })
    .join('');
  return {
    content,
    right: right + 21 + widest,
    top: (-Math.max(...marks.keys()) / 1000) * scale - 3,
    bottom: previous + 3,
  };
}

function drawProfile(
  house: HouseFile,
  projection: Projector,
  scale: number,
  section: boolean,
): Drawing | undefined {
  const { columns, lines } = projectProfile(house, projection, section);
  const site = section
    ? (house.site ?? []).flatMap((strip) => {
        const level = house.levels.find((l) => l.id === strip.levelId)!;
        const cut = siteSection(strip, projection, level.elevation);
        return cut ? [cut] : [];
      })
    : [];
  if (!columns.length && !site.length) return undefined;
  const at = ([x, y]: Point2D): Point2D => [x * scale, -y * scale];
  let top = Infinity;
  let bottom = -Infinity;
  const left =
    Math.min(columns[0]?.left ?? Infinity, ...site.map((s) => s.a[0])) * scale;
  const right =
    Math.max(columns.at(-1)?.right ?? -Infinity, ...site.map((s) => s.b[0])) *
    scale;
  const faces = new Map<
    string,
    { finish: Finish; selection?: HouseSelection; paths: string[] }
  >();
  for (const { left, right, bands } of columns) {
    for (const { high, low, surface } of bands) {
      const [x, y] = at([left, high]);
      const w = number((right - left) * scale);
      const h = number((high - low) * scale);
      top = Math.min(top, y);
      bottom = Math.max(bottom, -low * scale);
      const key = JSON.stringify([
        surface.key,
        surface.selection?.kind,
        surface.selection?.id,
      ]);
      const face = faces.get(key) ?? { ...surface, paths: [] };
      face.paths.push(`M${point([x, y])}h${w}v${h}h-${w}Z`);
      faces.set(key, face);
    }
  }
  const siteMarks: { z: number; name: string }[] = [];
  const terrain = site
    .map(({ a, b, strip, base }) => {
      const start = at(a),
        end = at(b);
      top = Math.min(top, start[1], end[1]);
      bottom = Math.max(bottom, -base * scale);
      if (Math.abs(a[1] - b[1]) < 1e-8)
        siteMarks.push({ z: a[1], name: strip.name ?? siteNames[strip.kind] });
      else if (!strip.frontage) {
        siteMarks.push(
          { z: a[1], name: siteNames[strip.kind] },
          { z: b[1], name: siteNames[strip.kind] },
        );
      }
      return (
        svg('polygon', {
          points: [start, end, at([b[0], base]), at([a[0], base])]
            .map(point)
            .join(' '),
          fill: strip.kind === 'road' ? '#65747a' : '#c2d2ca',
          stroke: ink,
          'stroke-width': 0.23,
          'data-section-site': strip.id,
        }) + line(start, end, { stroke: ink, 'stroke-width': 0.47 })
      );
    })
    .join('');
  const markers = levelMarkers(house.levels, right, scale, siteMarks);
  const fill = [...faces.values()]
    .map(({ finish, selection, paths }) =>
      path(paths.join(''), {
        fill: finishes[finish],
        'data-highlight': finish,
        ...(selection
          ? selectionAttributes(
              selection,
              selection.kind === 'rooms'
                ? (house.rooms.find(({ id }) => id === selection.id)?.name ??
                    selection.id)
                : `Tường ${selection.id}`,
            )
          : {}),
      }),
    )
    .join('');
  const datum =
    -Math.min(...house.levels.map(({ elevation }) => elevation)) * scale;
  return {
    bounds: {
      left: left - 6,
      right: Math.max(right + 8, markers.right),
      top: Math.min(top - 2, markers.top),
      bottom: Math.max(bottom + 2, markers.bottom),
    },
    content:
      (section
        ? svg(
            'defs',
            {},
            svg(
              'pattern',
              {
                id: 'cut-hatch',
                patternUnits: 'userSpaceOnUse',
                width: 2,
                height: 2,
                patternTransform: 'rotate(45)',
              },
              rect(0, 0, 2, 2, { fill: '#dde7e9' }) +
                line([0, 0], [0, 2], {
                  stroke: '#6b838d',
                  'stroke-width': 0.48,
                }),
            ),
          )
        : '') +
      terrain +
      fill +
      path(
        lines.map(({ a, b }) => `M${point(at(a))}L${point(at(b))}`).join(''),
        {
          stroke: ink,
          'stroke-width': section ? 0.33 : 0.27,
          'pointer-events': 'none',
        },
      ) +
      line([left - 5, datum], [left, datum], {
        stroke: secondary,
        'stroke-width': 0.4,
      }) +
      markers.content,
  };
}

function scaleBar(x: number, y: number, scale: number) {
  return svg(
    'g',
    { transform: `translate(${x} ${y})`, 'aria-label': 'Thước tỷ lệ 2 mét' },
    label('THƯỚC TỶ LỆ', [0, 0], 1.85, {
      fill: secondary,
      'letter-spacing': 0.26,
    }) +
      rect(0, 2, scale, 1.65, { fill: ink }) +
      rect(scale, 2, scale, 1.65, {
        fill: '#fff',
        stroke: ink,
        'stroke-width': 0.23,
      }) +
      label('0', [0, 6.6], 2.1) +
      label('1', [scale, 6.6], 2.1, { 'text-anchor': 'middle' }) +
      label('2 m', [scale * 2, 6.6], 2.1, { 'text-anchor': 'end' }),
  );
}

function northArrow(x: number, y: number, north: number) {
  const angle = ((north % 360) + 360) % 360;
  return svg(
    'g',
    { transform: `translate(${x} ${y})`, 'aria-label': 'Hướng Bắc' },
    svg('circle', {
      r: 4.25,
      fill: 'none',
      stroke: rule,
      'stroke-width': 0.23,
    }) +
      path('M5 0L-2.8 -2.1L-1.4 0L-2.8 2.1Z', {
        fill: accent,
        transform: `rotate(${number(angle)})`,
      }) +
      label('BẮC', [0, 8.2], 1.85, {
        'text-anchor': 'middle',
        'font-weight': 700,
        fill: accent,
      }),
  );
}

type SheetContent = {
  id: string;
  title: string;
  code: string;
  caption: string;
  level?: Level;
  drawing?: Drawing;
};

function layout(drawing: Drawing | undefined, paper: Paper) {
  const [wide, short] = sizes[paper];
  const box = drawing?.bounds;
  const drawWidth = box ? box.right - box.left : 0;
  const drawHeight = box ? box.bottom - box.top : 0;
  const maxWidth = (width: number) => width - 2 * (margin + clearance);
  const maxHeight = (height: number) =>
    height - 2 * (margin + clearance) - heading - footer;
  const score = (width: number, height: number) =>
    Math.max(drawWidth / maxWidth(width), drawHeight / maxHeight(height));
  const [width, height] =
    score(wide, short) <= score(short, wide) ? [wide, short] : [short, wide];
  return {
    width,
    height,
    fits: score(width, height) <= 1,
    x: box ? (width - box.left - box.right) / 2 : width / 2,
    y: box
      ? (height + heading - footer - box.top - box.bottom) / 2
      : (height + heading - footer) / 2,
  };
}

function makeSheet(
  house: HouseFile,
  options: SheetOptions,
  sheet: SheetContent,
): Sheet {
  const { drawing, level, title, code, caption, id } = sheet;
  const { width, height, x, y, fits } = layout(drawing, options.paper);
  const scale = 1000 / options.scale;
  const titleTop = height - margin - footer;
  const titleLeft = width - margin - 108;
  const sheetRight = width - margin;
  const sheetBottom = height - margin;
  const cell = titleLeft + 59;
  const frame = { stroke: ink, 'stroke-width': 0.28 };
  const font = { 'font-weight': 700 };
  const titleBlock =
    rect(margin, titleTop, width - 2 * margin, footer, { fill: '#fff' }) +
    line([margin, titleTop], [sheetRight, titleTop], frame) +
    line([titleLeft, titleTop], [titleLeft, sheetBottom], frame) +
    line([cell, titleTop], [cell, sheetBottom], frame) +
    line([titleLeft, titleTop + 9.5], [sheetRight, titleTop + 9.5], frame) +
    label('CÔNG TRÌNH', [titleLeft + 3, titleTop + 3], 1.65, {
      fill: secondary,
      'letter-spacing': 0.26,
    }) +
    label(house.meta.name, [titleLeft + 3, titleTop + 7.2], 3.15, {
      ...font,
      ...fitText(house.meta.name, 3.15, 53),
    }) +
    label('TẦNG', [titleLeft + 3, titleTop + 13], 1.65, {
      fill: secondary,
      'letter-spacing': 0.26,
    }) +
    label(
      level?.name ?? 'Tất cả các tầng',
      [titleLeft + 3, titleTop + 17],
      2.8,
      { ...font, ...fitText(level?.name ?? '', 2.8, 53) },
    ) +
    label(
      `Tỷ lệ 1:${options.scale}  ·  ${options.paper}`,
      [cell + 3, titleTop + 6.2],
      3,
      font,
    ) +
    label(`Ngày ${options.date}`, [cell + 3, titleTop + 15.5], 2.65, {
      fill: secondary,
    }) +
    scaleBar(margin + 5, titleTop + 7.4, scale) +
    (level
      ? northArrow(margin + 58, titleTop + 7.2, house.meta.northAngleDeg)
      : '');
  const content = drawing
    ? svg(
        'g',
        {
          transform: `translate(${number(x)} ${number(y)})`,
          'data-drawing': id,
        },
        drawing.content,
      )
    : label('Chưa có hình học để lập bản vẽ.', [x, y], 3.5, {
        'text-anchor': 'middle',
        fill: secondary,
      });
  return {
    id,
    title,
    width,
    height,
    fits,
    levelId: level?.id,
    plan: level && drawing ? { scale } : undefined,
    svg: svg(
      'svg',
      {
        xmlns: 'http://www.w3.org/2000/svg',
        width: `${width}mm`,
        height: `${height}mm`,
        viewBox: `0 0 ${width} ${height}`,
        'aria-label': title,
        'font-family': 'Arial, sans-serif',
        fill: ink,
      },
      svg('title', {}, escapeXml(title)) +
        svg(
          'defs',
          {},
          svg(
            'clipPath',
            { id: 'drawing-area' },
            rect(
              margin,
              margin + heading,
              width - margin * 2,
              height - margin * 2 - heading - footer,
            ),
          ),
        ) +
        rect(0, 0, width, height, { fill: '#fff' }) +
        svg(
          'g',
          { 'clip-path': 'url(#drawing-area)' },
          (level && drawing
            ? rect(0, 0, width, height, {
                fill: 'transparent',
                'data-cut-surface': '',
              })
            : '') + content,
        ) +
        titleBlock +
        rect(margin, margin, width - 2 * margin, height - 2 * margin, {
          fill: 'none',
          ...frame,
          'pointer-events': 'none',
        }) +
        line(
          [margin, margin + heading],
          [sheetRight, margin + heading],
          frame,
        ) +
        label(title, [margin + 4, margin + 8.35], 4.6, {
          ...font,
          ...fitText(title, 4.6, width - 72),
        }) +
        label(caption, [sheetRight - 22, margin + 7.9], 2.4, {
          fill: secondary,
          'text-anchor': 'end',
        }) +
        rect(sheetRight - 18, margin, 18, heading, { fill: ink }) +
        label(code, [sheetRight - 9, margin + 8.25], 3.8, {
          ...font,
          fill: 'white',
          'text-anchor': 'middle',
        }),
    ),
  };
}

export function generateSheets(
  house: HouseFile,
  options: SheetOptions,
): Sheet[] {
  const { scale: ratio } = options;
  const scale = 1000 / ratio;
  const cut = options.cut ?? defaultCut(house);
  const plans = [...house.levels]
    .sort((a, b) => a.elevation - b.elevation)
    .map((level, index) =>
      makeSheet(house, options, {
        id: `plan:${level.id}`,
        code: `MB-${index + 1}`,
        title: `Mặt bằng ${level.name}`,
        caption: 'Kích thước · mm',
        level,
        drawing: drawFloorPlan(house, level, scale, cut),
      }),
    );
  const origin = house.walls[0]?.start ??
    house.rooms[0]?.polygon[0] ??
    house.stairs[0]?.position ?? [0, 0];
  const north = ((house.meta.northAngleDeg % 360) * Math.PI) / 180;
  const elevations = directions.map(([id, direction, turn], index) => {
    const theta = north + turn;
    const project = projector(origin, [Math.sin(theta), -Math.cos(theta)])!;
    return makeSheet(house, options, {
      id: `elevation:${id}`,
      code: `MĐ-${index + 1}`,
      title: `Mặt đứng hướng ${direction}`,
      caption: 'Cao độ · mm',
      drawing: drawProfile(house, project, scale, false),
    });
  });
  const section = cut && sectionProjector(cut);
  return [
    ...plans,
    ...elevations,
    makeSheet(house, options, {
      id: 'section',
      code: 'MC-1',
      title: 'Mặt cắt A–A',
      caption: 'Cao độ · mm',
      drawing: section ? drawProfile(house, section, scale, true) : undefined,
    }),
  ];
}
