import type { HouseFile, Level, Point2D } from '../schema/house-file';
import type { HouseSelection } from '../schema/house-selection';
import { defaultCrossCut, defaultCut, drawFloorPlan } from './plan';
import type { CutLine } from './plan';
import {
  projector,
  projectProfile,
  sectionProjector,
  siteSection,
} from './profile-geometry';
import { siteNames } from '../schema/site';
import type { Finish, OpeningDetail, Projector } from './profile-geometry';
import { buildOpeningCatalog, drawScheduleSheets } from './schedules';
import {
  accent,
  elevationMark,
  escapeXml,
  fitText,
  ink,
  label,
  line,
  millimeters,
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
export const scales = [50, 100, 125, 150, 200] as const;
export type Scale = (typeof scales)[number];
export type SheetOptions = {
  paper: Paper;
  scale: Scale;
  date: string;
  cut?: CutLine;
  cutB?: CutLine;
  showFurniture?: boolean;
  showGrid?: boolean;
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
  roof: '#cfd9dc',
  railing: '#d5eef2',
};

function openingDetailsSvg(openings: readonly OpeningDetail[], scale: number) {
  const parts: string[] = [];
  const defs: string[] = [];
  for (const [idx, o] of openings.entries()) {
    const x = o.left * scale;
    const y = -o.high * scale;
    const w = (o.right - o.left) * scale;
    const h = (o.high - o.low) * scale;
    if (w < 2.5 || h < 3) continue;
    const inset = 0.45;
    const ix = x + inset;
    const iy = y + inset;
    const iw = w - inset * 2;
    const ih = h - inset * 2;
    if (iw <= 0.5 || ih <= 0.5) continue;
    const frameStyle = {
      stroke: secondary,
      'stroke-width': 0.16,
      fill: 'none',
    };
    const itemParts: string[] = [rect(ix, iy, iw, ih, frameStyle)];
    if (o.type === 'window') {
      const panes = w >= 18 ? 3 : w >= 9 ? 2 : 1;
      for (let i = 1; i < panes; i++) {
        const mx = ix + (iw * i) / panes;
        itemParts.push(line([mx, iy], [mx, iy + ih], frameStyle));
      }
      itemParts.push(
        line(
          [ix + iw * 0.18, iy + ih * 0.72],
          [ix + iw * 0.36, iy + ih * 0.28],
          {
            stroke: '#7aa3b0',
            'stroke-width': 0.14,
          },
        ),
      );
    } else if (o.doorStyle === 'sliding') {
      const mid = ix + iw / 2;
      itemParts.push(
        line([mid, iy], [mid, iy + ih], frameStyle),
        line([ix + iw * 0.18, iy + ih * 0.5], [ix + iw * 0.38, iy + ih * 0.5], {
          stroke: secondary,
          'stroke-width': 0.15,
        }),
        line([ix + iw * 0.62, iy + ih * 0.5], [ix + iw * 0.82, iy + ih * 0.5], {
          stroke: secondary,
          'stroke-width': 0.15,
        }),
      );
    } else if (!o.frameOnly) {
      const swingStyle = {
        stroke: rule,
        'stroke-width': 0.14,
        'stroke-dasharray': '1.2 0.8',
      };
      if (w >= 12.5) {
        const mid = ix + iw / 2;
        itemParts.push(
          line([mid, iy], [mid, iy + ih], frameStyle),
          path(
            `M${point([ix, iy])}L${point([mid, iy + ih / 2])}L${point([ix, iy + ih])}` +
              `M${point([ix + iw, iy])}L${point([mid, iy + ih / 2])}L${point([ix + iw, iy + ih])}`,
            swingStyle,
          ),
        );
      } else {
        itemParts.push(
          path(
            `M${point([ix + iw, iy])}L${point([ix, iy + ih / 2])}L${point([ix + iw, iy + ih])}`,
            swingStyle,
          ),
          svg('circle', {
            cx: ix + iw * 0.18,
            cy: iy + ih * 0.52,
            r: 0.28,
            fill: secondary,
          }),
        );
      }
    }
    const occluded =
      o.visibleRects.length > 1 ||
      (o.visibleRects.length === 1 &&
        (Math.abs(o.visibleRects[0]!.left - o.left) > 1e-4 ||
          Math.abs(o.visibleRects[0]!.right - o.right) > 1e-4 ||
          Math.abs(o.visibleRects[0]!.low - o.low) > 1e-4 ||
          Math.abs(o.visibleRects[0]!.high - o.high) > 1e-4));
    if (occluded) {
      const clipId = `oc-${idx}`;
      defs.push(
        svg(
          'clipPath',
          { id: clipId },
          o.visibleRects
            .map((r) =>
              rect(
                r.left * scale,
                -r.high * scale,
                (r.right - r.left) * scale,
                (r.high - r.low) * scale,
              ),
            )
            .join(''),
        ),
      );
      parts.push(
        svg('g', { 'clip-path': `url(#${clipId})` }, itemParts.join('')),
      );
    } else {
      parts.push(...itemParts);
    }
  }
  return parts.length
    ? (defs.length ? svg('defs', {}, defs.join('')) : '') +
        svg(
          'g',
          { 'pointer-events': 'none', 'data-opening-details': '' },
          parts.join(''),
        )
    : '';
}

function profileDimensions(
  levels: Level[],
  left: number,
  right: number,
  bottom: number,
  scale: number,
  extraTop?: number,
) {
  const dimStyle = { stroke: secondary, 'stroke-width': 0.17 };
  const parts: string[] = [];
  let minLeft = left;
  let maxBottom = bottom;

  // Vertical floor-to-floor heights on the left
  const sorted = [...levels].sort((a, b) => a.elevation - b.elevation);
  const stops = [
    ...new Set([
      ...sorted.map((l) => Math.round(l.elevation * 1000)),
      ...sorted.map((l) => Math.round((l.elevation + l.height) * 1000)),
      ...(extraTop !== undefined ? [Math.round(extraTop * 1000)] : []),
    ]),
  ].sort((a, b) => a - b);

  if (stops.length >= 2) {
    const x1 = left - 6;
    minLeft = x1 - 4;
    let d = `M${number(x1)} ${number((-stops[0]! / 1000) * scale)}V${number((-stops.at(-1)! / 1000) * scale)}`;
    for (let i = 0; i < stops.length; i++) {
      const y = (-stops[i]! / 1000) * scale;
      d += `M${number(x1 - 1)} ${number(y)}H${number(left - 0.8)}`;
      d += `M${number(x1 - 0.6)} ${number(y + 0.6)}l1.2 -1.2`;
      if (i === 0) continue;
      const diff = stops[i]! - stops[i - 1]!;
      if (diff <= 0) continue;
      const prevY = (-stops[i - 1]! / 1000) * scale;
      const midY = (y + prevY) / 2;
      if (Math.abs(prevY - y) >= 2.2) {
        parts.push(
          label(String(diff), [x1 - 1.1, midY + 0.6], 1.75, {
            'text-anchor': 'end',
            fill: secondary,
            'data-profile-dim': String(diff),
          }),
        );
      }
    }
    if (stops.length > 2) {
      const totalMm = stops.at(-1)! - stops[0]!;
      const x2 = left - 11.5;
      minLeft = x2 - 4;
      const yBot = (-stops[0]! / 1000) * scale;
      const yTop = (-stops.at(-1)! / 1000) * scale;
      d += `M${number(x2)} ${number(yBot)}V${number(yTop)}`;
      d += `M${number(x2 - 0.8)} ${number(yBot)}H${number(x1 - 1)}`;
      d += `M${number(x2 - 0.8)} ${number(yTop)}H${number(x1 - 1)}`;
      d += `M${number(x2 - 0.6)} ${number(yBot + 0.6)}l1.2 -1.2`;
      d += `M${number(x2 - 0.6)} ${number(yTop + 0.6)}l1.2 -1.2`;
      parts.push(
        label(String(totalMm), [x2 - 1.1, (yTop + yBot) / 2], 1.75, {
          'text-anchor': 'middle',
          fill: secondary,
          transform: `rotate(-90 ${number(x2 - 1.1)} ${number((yTop + yBot) / 2)})`,
          'data-profile-dim': String(totalMm),
        }),
      );
    }
    parts.unshift(path(d, dimStyle));
  }

  // Horizontal overall width dimension at the bottom
  const spanM = (right - left) / scale;
  if (spanM > 0.05) {
    const dimY = bottom + 5;
    maxBottom = dimY + 2.5;
    const widthMm = millimeters(spanM);
    parts.push(
      path(
        `M${number(left)} ${number(dimY)}H${number(right)}` +
          `M${number(left)} ${number(bottom + 0.8)}V${number(dimY + 1)}` +
          `M${number(right)} ${number(bottom + 0.8)}V${number(dimY + 1)}` +
          `M${number(left - 0.6)} ${number(dimY + 0.6)}l1.2 -1.2` +
          `M${number(right - 0.6)} ${number(dimY + 0.6)}l1.2 -1.2`,
        dimStyle,
      ) +
        label(widthMm, [(left + right) / 2, dimY - 0.9], 1.9, {
          'text-anchor': 'middle',
          fill: secondary,
          stroke: '#fff',
          'stroke-width': 0.5,
          'paint-order': 'stroke',
          'data-profile-dim': widthMm,
        }),
    );
  }

  return {
    content: parts.length
      ? svg('g', { 'pointer-events': 'none' }, parts.join(''))
      : '',
    left: minLeft,
    bottom: maxBottom,
  };
}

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
  const { columns, lines, openings } = projectProfile(
    house,
    projection,
    section,
  );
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
  let roofTop = -Infinity;
  for (const { left, right, bands } of columns) {
    for (const { high, low, surface } of bands) {
      if (surface.finish === 'roof' || surface.key.startsWith('cut:roof:'))
        roofTop = Math.max(roofTop, high);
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
  const highestCeiling = house.levels.length
    ? Math.max(...house.levels.map((l) => l.elevation + l.height))
    : -Infinity;
  const hasRoofMark =
    Number.isFinite(roofTop) && roofTop > highestCeiling + 0.01;
  const extraMarks = [
    ...siteMarks,
    ...(hasRoofMark ? [{ z: roofTop, name: 'Đỉnh mái' }] : []),
  ];
  const markers = levelMarkers(house.levels, right, scale, extraMarks);
  const dims = profileDimensions(
    house.levels,
    left,
    right,
    bottom,
    scale,
    hasRoofMark ? roofTop : undefined,
  );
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
      left: Math.min(left - 6, dims.left),
      right: Math.max(right + 8, markers.right),
      top: Math.min(top - 2, markers.top),
      bottom: Math.max(bottom + 2, markers.bottom, dims.bottom),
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
      openingDetailsSvg(openings, scale) +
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
      dims.content +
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
  scaleText?: string;
  showScaleBar?: boolean;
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
  pageNumber?: number,
  totalPages?: number,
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
  const scaleLine =
    sheet.scaleText ?? `Tỷ lệ 1:${options.scale}  ·  ${options.paper}`;
  const pageText =
    pageNumber && totalPages
      ? `Ngày ${options.date}  ·  Tờ ${pageNumber}/${totalPages}`
      : `Ngày ${options.date}`;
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
    label(scaleLine, [cell + 3, titleTop + 6.2], 3, {
      ...font,
      ...fitText(scaleLine, 3, 44),
    }) +
    label(pageText, [cell + 3, titleTop + 15.5], 2.5, {
      fill: secondary,
      ...fitText(pageText, 2.5, 44),
    }) +
    (sheet.showScaleBar !== false
      ? scaleBar(margin + 5, titleTop + 7.4, scale)
      : '') +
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
  const cutB = options.cutB ?? defaultCrossCut(house);
  const catalog = buildOpeningCatalog(house);
  const cuts = [
    ...(cut ? [{ label: 'A', line: cut }] : []),
    ...(cutB ? [{ label: 'B', line: cutB }] : []),
  ];
  const planOpts = {
    showFurniture: options.showFurniture ?? true,
    showGrid: options.showGrid ?? true,
    cuts,
    openingTags: catalog.byId,
  };
  const contents: SheetContent[] = [...house.levels]
    .sort((a, b) => a.elevation - b.elevation)
    .map((level, index) => ({
      id: `plan:${level.id}`,
      code: `MB-${index + 1}`,
      title: `Mặt bằng ${level.name}`,
      caption: 'Kích thước · mm',
      level,
      drawing: drawFloorPlan(house, level, scale, cut, planOpts),
    }));
  const origin = house.walls[0]?.start ??
    house.rooms[0]?.polygon[0] ??
    house.stairs[0]?.position ?? [0, 0];
  const north = ((house.meta.northAngleDeg % 360) * Math.PI) / 180;
  directions.forEach(([id, direction, turn], index) => {
    const theta = north + turn;
    const project = projector(origin, [Math.sin(theta), -Math.cos(theta)])!;
    contents.push({
      id: `elevation:${id}`,
      code: `MĐ-${index + 1}`,
      title: `Mặt đứng hướng ${direction}`,
      caption: 'Cao độ · mm',
      drawing: drawProfile(house, project, scale, false),
    });
  });
  const section = cut && sectionProjector(cut);
  contents.push({
    id: 'section',
    code: 'MC-1',
    title: 'Mặt cắt A–A',
    caption: 'Cao độ · mm',
    drawing: section ? drawProfile(house, section, scale, true) : undefined,
  });
  if (cutB) {
    const sectionB = sectionProjector(cutB);
    contents.push({
      id: 'section-b',
      code: 'MC-2',
      title: 'Mặt cắt B–B',
      caption: 'Cao độ · mm',
      drawing: sectionB ? drawProfile(house, sectionB, scale, true) : undefined,
    });
  }
  drawScheduleSheets(house).forEach((drawing, page) =>
    contents.push({
      id: page ? `schedule-${page + 1}` : 'schedule',
      code: `TK-${page + 1}`,
      title: 'Thống kê cửa & diện tích' + (page ? ` (${page + 1})` : ''),
      caption: 'Bảng tổng hợp',
      scaleText: `Bảng thống kê  ·  ${options.paper}`,
      showScaleBar: false,
      drawing,
    }),
  );
  const total = contents.length;
  return contents.map((item, idx) =>
    makeSheet(house, options, item, idx + 1, total),
  );
}

export function isScheduleSheet(id: string): boolean {
  return id === 'schedule' || id.startsWith('schedule-');
}

// Start at 1:100 and only go smaller until the whole set fits the paper.
export function generateFittingSheets(
  house: HouseFile,
  options: Omit<SheetOptions, 'scale'>,
): { scale: Scale; sheets: Sheet[] } {
  let scale: Scale = 100;
  let sheets: Sheet[] = [];
  for (scale of scales.filter((s) => s >= 100)) {
    sheets = generateSheets(house, { ...options, scale });
    if (sheets.every(({ fits }) => fits)) break;
  }
  return { scale, sheets };
}
