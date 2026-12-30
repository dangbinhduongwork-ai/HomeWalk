import { levelPlan } from '../schema/level-plan';
import { siteOutline, siteCaption, stripAxes } from '../schema/site';
import {
  doorSwingSign,
  planBounds,
  roomLabelLayout,
} from '../schema/plan-geometry';
import {
  GEOMETRY_TOLERANCE,
  roomArea,
  sliderSymbol,
  stairStart,
  wallLength,
} from '../schema/geometry';
import type {
  HouseFile,
  Level,
  Opening,
  Point2D,
  Wall,
} from '../schema/house-file';
import { railLayout, stairWallSides } from '../schema/rail-layout';
import { stairTransform } from '../schema/stair-layout';
import {
  stairFootprint,
  stairGeometryData,
  wallFootprint,
} from '../schema/model-geometry';
import {
  accent,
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
import type { Bounds, Drawing } from './svg';

export type CutLine = readonly [Point2D, Point2D];

const dimensionInk = { stroke: secondary, 'stroke-width': 0.19 };

export function defaultCut(house: HouseFile): CutLine | undefined {
  const bounds = planBounds(house);
  if (!bounds) return undefined;
  // Keep off-axis patios on the plan, but don't extend the section
  // markers past strips the cut never crosses.
  const cutBounds = (axis: 0 | 1, value: number) => {
    const site = house.site?.filter((strip) => {
      const coords = siteOutline(strip).map((point) => point[axis]);
      return (
        Math.min(...coords) <= value + GEOMETRY_TOLERANCE &&
        Math.max(...coords) >= value - GEOMETRY_TOLERANCE
      );
    });
    return site && site.length !== house.site?.length
      ? (planBounds({ ...house, site }) ?? bounds)
      : bounds;
  };
  const ramp = house.site?.find((s) => s.frontage && s.kind === 'ramp');
  if (ramp && (ramp.frontage === 'left' || ramp.frontage === 'right')) {
    const y = ramp.start[1],
      span = cutBounds(1, y),
      gap = Math.max(0.95, span.width * 0.048);
    return [
      [span.left - gap, y],
      [span.left + span.width + gap, y],
    ];
  }
  const stairX = (house.stairs.find((s) => s.startHeight) ?? house.stairs[0])
    ?.position[0];
  const x =
    ramp &&
    (stairX === undefined || Math.abs(stairX - ramp.start[0]) > ramp.width / 2)
      ? ramp.start[0]
      : (stairX ?? bounds.left + bounds.width / 2);
  const span = cutBounds(0, x);
  const gap = house.site?.length ? 0.95 : Math.max(0.95, span.height * 0.048);
  return [
    [x, span.top + span.height + gap],
    [x, span.top - gap],
  ];
}

function dimension(
  stops: number[],
  offset: number,
  witness: number,
  scale: number,
) {
  const first = stops[0];
  const last = stops.at(-1);
  if (
    first === undefined ||
    last === undefined ||
    last - first <= GEOMETRY_TOLERANCE
  )
    return '';
  const y = offset;
  const sign = Math.sign(offset - witness);
  let geometry = `M${number(first * scale)} ${number(y)}H${number(last * scale)}`;
  const labels: string[] = [];
  for (const [i, stop] of stops.entries()) {
    const x = stop * scale;
    geometry +=
      `M${number(x)} ${number(witness + sign * 0.6)}V${number(y + sign * 0.95)}` +
      `M${number(x - 0.72)} ${number(y + 0.72)}l1.44 -1.44`;
    const previous = stops[i - 1];
    if (previous === undefined) continue;
    const value = millimeters(stop - previous);
    const room = (stop - previous) * scale;
    const textY = y - (room < value.length * 1.2 ? 3.35 + (i % 2) * 2.4 : 1.05);
    if (textY < y - 2)
      geometry += `M${number(x - room / 2)} ${number(y)}V${number(textY + 0.6)}`;
    labels.push(
      label(value, [x - room / 2, textY], 2.15, {
        'text-anchor': 'middle',
        fill: secondary,
        stroke: '#fff',
        'stroke-width': 0.6,
        'stroke-linejoin': 'round',
        'paint-order': 'stroke',
        'data-dimension': value,
      }),
    );
  }
  return path(geometry, dimensionInk) + labels.join('');
}

function mergeStops(stops: number[]) {
  return stops
    .sort((a, b) => a - b)
    .filter(
      (stop, index) =>
        index === 0 || stop - stops[index - 1]! > GEOMETRY_TOLERANCE,
    );
}

function nameLines(name: string, size: number, width: number) {
  const lines: string[] = [];
  for (const word of name.trim().split(/\s+/)) {
    const last = lines.at(-1);
    if (last && Array.from(`${last} ${word}`).length * size * 0.62 <= width)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  if (lines.length <= 3) return lines;
  return [lines[0]!, lines[1]!, lines.slice(2).join(' ')];
}

function planWall(
  wall: Wall,
  openings: Opening[],
  rooms: HouseFile['rooms'],
  scale: number,
  bounds: Bounds,
) {
  const length = wallLength(wall);
  if (length <= GEOMETRY_TOLERANCE)
    return { shapes: '', chain: '', shapeBounds: [] };
  const [x, y] = wall.start;
  const [dx, dy] = [(wall.end[0] - x) / length, (wall.end[1] - y) / length];
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const half = (wall.thickness * scale) / 2;
  const matrix = `translate(${number(x * scale)} ${number(y * scale)}) rotate(${number(angle)})`;
  const cuts = openings
    .map((opening) => ({
      opening,
      left: Math.max(0, opening.offset - opening.width / 2),
      right: Math.min(length, opening.offset + opening.width / 2),
    }))
    .sort((a, b) => a.left - b.left);
  const wallStops = mergeStops([
    0,
    length,
    ...cuts.flatMap(({ left, right }) => [left, right]),
  ]);
  const segments = wallStops.slice(1).flatMap((right, index) => {
    const left = wallStops[index]!;
    const center = (left + right) / 2;
    if (cuts.some((cut) => cut.left < center && center < cut.right)) return [];
    return [
      rect(left * scale, -half, (right - left) * scale, half * 2, {
        fill: ink,
        ...(wall.material === 'glass-railing' && {
          fill: '#c2e4e7',
          stroke: ink,
          'stroke-width': 0.2,
          'data-rail': wall.id,
        }),
        'data-highlight': 'wall',
      }),
    ];
  });

  const stroke = { stroke: ink, 'stroke-width': 0.25 };
  let minAcross = -half;
  let maxAcross = half;
  for (const { opening, left, right } of cuts) {
    const width = (right - left) * scale;
    const start = left * scale;
    const end = right * scale;
    segments.push(
      rect(start, -half, width, half * 2, {
        fill: 'transparent',
        'data-highlight': 'opening',
      }),
      line([start, -half], [start, half], stroke),
      line([end, -half], [end, half], stroke),
    );
    if (opening.type === 'window') {
      for (const offset of [-half * 0.42, half * 0.42])
        segments.push(line([start, offset], [end, offset], stroke));
    } else {
      if (opening.doorStyle === 'passage') continue;
      if (opening.doorStyle === 'sliding') {
        const paper = ([x, y]: Point2D): Point2D => [
          start + x * scale,
          y * scale,
        ];
        sliderSymbol(wall, opening, openings).forEach(([a, b], index) => {
          maxAcross = Math.max(maxAcross, a[1] * scale, b[1] * scale);
          segments.push(
            line(
              paper(a),
              paper(b),
              index === 0
                ? {
                    ...stroke,
                    'stroke-width': 0.42,
                    'data-slider': opening.id,
                  }
                : stroke,
            ),
          );
        });
        continue;
      }
      const sign = doorSwingSign(wall, opening, rooms);
      minAcross = Math.min(minAcross, width * sign);
      maxAcross = Math.max(maxAcross, width * sign);
      const radius = number(width);
      segments.push(
        line([start, 0], [start, width * sign], stroke),
        path(
          `M${number(end)} 0A${radius} ${radius} 0 0 ${sign > 0 ? 1 : 0} ${number(start)} ${number(width * sign)}`,
          {
            stroke: secondary,
            'stroke-width': 0.18,
          },
        ),
      );
    }
  }
  const shapes = svg(
    'g',
    {
      transform: matrix,
      ...selectionAttributes(
        { kind: 'walls', id: wall.id },
        `Tường ${wall.id}`,
      ),
    },
    segments.join(''),
  );

  const flip =
    dx < -GEOMETRY_TOLERANCE || (Math.abs(dx) <= GEOMETRY_TOLERANCE && dy < 0);
  const [sx, sy] = flip ? wall.end : wall.start;
  const centeredX =
    ((wall.start[0] + wall.end[0]) / 2) * scale -
    (bounds.left + bounds.right) / 2;
  const centeredY =
    ((wall.start[1] + wall.end[1]) / 2) * scale -
    (bounds.top + bounds.bottom) / 2;
  const dot = (centeredY * dx - centeredX * dy) * (flip ? -1 : 1);
  const sign = dot > 0 ? 1 : -1;
  const ticks = flip
    ? wallStops.map((stop) => length - stop).reverse()
    : wallStops;
  const offset = sign * (half + 4.2);
  const chain = svg(
    'g',
    {
      'data-wall-chain': wall.id,
      transform: `translate(${number(sx * scale)} ${number(sy * scale)}) rotate(${number(angle + (flip ? 180 : 0))})`,
    },
    dimension(ticks, offset, sign * half, scale),
  );
  const lengthMm = length * scale;
  const paperDirection = flip ? -1 : 1;
  const shapeBounds: Point2D[] = [0, lengthMm].flatMap((along): Point2D[] =>
    [
      minAcross,
      maxAcross,
      (offset - 8.1) * paperDirection,
      (offset + 1.3) * paperDirection,
    ].map(
      (across): Point2D => [
        x * scale + along * dx - across * dy,
        y * scale + along * dy + across * dx,
      ],
    ),
  );
  return { shapes, chain, shapeBounds };
}

function cutSymbol(cut: CutLine, scale: number) {
  const [[x, y], [ex, ey]] = cut;
  const length = Math.hypot(ex - x, ey - y);
  if (length < GEOMETRY_TOLERANCE) return '';
  const axis = (Math.atan2(ey - y, ex - x) * 180) / Math.PI;
  const span = length * scale;
  const stroke = { stroke: accent, 'stroke-width': 0.32 };
  const marks = [0, span]
    .map((end) =>
      svg(
        'g',
        { transform: `translate(${number(end)} 0)` },
        path('M0 0V-4 M-1.15 -2.4L0 -4L1.15 -2.4', stroke) +
          label('A', [0, -5.5], 2.6, {
            fill: accent,
            'font-weight': 700,
            'text-anchor': 'middle',
            transform: `rotate(${number(-axis)} 0 -5.5)`,
          }),
      ),
    )
    .join('');
  return svg(
    'g',
    {
      transform: `translate(${number(x * scale)} ${number(y * scale)}) rotate(${number(axis)})`,
      'pointer-events': 'none',
    },
    line([0, 0], [span, 0], {
      ...stroke,
      'stroke-dasharray': '4 1.4 0.8 1.4',
    }) + marks,
  );
}

// Leave a dimension for the open yard between detached buildings so
// the length of the main house stays readable on the same sheet.
function depthChain(walls: Wall[], top: number, bottom: number) {
  const intervals = walls
    .map((w) => {
      const angle = Math.atan2(w.end[1] - w.start[1], w.end[0] - w.start[0]);
      const depths = wallFootprint(w, angle).map((p) => p[1]);
      return [Math.min(...depths), Math.max(...depths)] as const;
    })
    .sort((a, b) => a[0] - b[0]);
  const stops = [top];
  let end = top;
  for (const [lo, hi] of intervals) {
    if (lo - end > GEOMETRY_TOLERANCE && end - top > GEOMETRY_TOLERANCE)
      stops.push(end, lo);
    end = Math.max(end, hi);
  }
  stops.push(bottom);
  return stops.reverse().map((z) => -z);
}

export function drawFloorPlan(
  house: HouseFile,
  level: Level,
  scale: number,
  cut?: CutLine,
): Drawing | undefined {
  const limits = planBounds(house, level.id);
  if (!limits) return undefined;
  const plan = levelPlan(house, level.id);
  const { left, top, width, height } = limits;
  const bounds = {
    left: left * scale,
    top: top * scale,
    right: (left + width) * scale,
    bottom: (top + height) * scale,
  };
  const include = ([x, y]: Point2D) => {
    bounds.left = Math.min(bounds.left, x);
    bounds.right = Math.max(bounds.right, x);
    bounds.top = Math.min(bounds.top, y);
    bounds.bottom = Math.max(bounds.bottom, y);
  };
  const rooms = [...plan.rooms].sort((a, b) => roomArea(b) - roomArea(a));
  const surfaces = rooms
    .map((room) =>
      svg('polygon', {
        points: room.polygon
          .map(([x, y]) => point([x * scale, y * scale]))
          .join(' '),
        fill: '#f4f7f7',
        stroke: '#c1ccd0',
        'stroke-width': 0.19,
        'data-highlight': 'room',
        ...selectionAttributes({ kind: 'rooms', id: room.id }, room.name),
      }),
    )
    .join('');
  const roomLabels = rooms
    .map((room) => {
      const {
        point: [x, y],
        width,
      } = roomLabelLayout(room.polygon);
      const area = plan.measurements.get(room.id)!.floorArea;
      const size = Math.min(
        3.05,
        (Math.sqrt(area) * scale) / 4,
        (width * scale) / 4,
      );
      if (size <= 0) return '';
      const areaLabel = `${area.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} m²`;
      const maxWidth = width * scale * 0.87;
      const names = nameLines(room.name, size, maxWidth);
      const spacing = size * 1.16;
      const top = y * scale - ((names.length - 1) * spacing) / 2;
      return svg(
        'g',
        {
          'text-anchor': 'middle',
          'pointer-events': 'none',
          'paint-order': 'stroke',
          stroke: '#f4f7f7',
          'stroke-width': 0.68,
          'stroke-linejoin': 'round',
        },
        names
          .map((name, i) =>
            label(name, [x * scale, top + i * spacing], size, {
              ...fitText(name, size, maxWidth),
              'font-weight': 700,
            }),
          )
          .join('') +
          label(
            areaLabel,
            [x * scale, top + names.length * spacing],
            size * 0.84,
            {
              ...fitText(areaLabel, size * 0.84, maxWidth),
              fill: secondary,
            },
          ),
      );
    })
    .join('');
  const walls = plan.walls.map((wall) =>
    planWall(
      wall,
      plan.openings.filter(({ wallId }) => wallId === wall.id),
      rooms,
      scale,
      bounds,
    ),
  );
  for (const wall of walls)
    for (const corner of wall.shapeBounds) include(corner);
  const stairs = house.stairs
    .filter(
      ({ levelId, toLevelId }) =>
        levelId === level.id || toLevelId === level.id,
    )
    .map((stair) => {
      const polygon = stairFootprint(stair);
      for (const [x, y] of polygon) include([x * scale, y * scale]);
      const { world } = stairTransform(stair);
      const paper = (local: Point2D): Point2D => {
        const [x, z] = world(local);
        return [x * scale, z * scale];
      };
      const from = house.levels.find((l) => l.id === stair.levelId);
      const to = house.levels.find((l) => l.id === stair.toLevelId);
      const data = stairGeometryData(
        stair,
        (to?.elevation ?? 0) - (from ? stairStart(stair, from).elevation : 0),
      );
      const details = { stroke: rule, 'stroke-width': 0.18 };
      const outline = (vertices: Point2D[]) =>
        svg('polygon', {
          points: vertices.map(point).join(' '),
          fill: 'none',
          ...details,
        });
      const arrows = data.arrows
        .map((polyline) => {
          const pts = polyline.map(paper);
          const tip = pts.at(-1)!,
            prev = pts.at(-2)!;
          const angle = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);
          const size = Math.min(2, stair.width * scale * 0.22);
          const wing = (direction: number) =>
            point([
              tip[0] - size * Math.cos(angle + direction),
              tip[1] - size * Math.sin(angle + direction),
            ]);
          return path(
            'M' +
              pts.map(point).join('L') +
              'M' +
              wing(0.55) +
              'L' +
              point(tip) +
              'L' +
              wing(-0.55),
            { stroke: secondary, 'stroke-width': 0.24 },
          );
        })
        .join('');
      return (
        outline(polygon.map(([x, y]) => [x * scale, y * scale])) +
        (data.centerGap ? outline(data.centerGap.map(paper)) : '') +
        (data.spiral
          ? svg('circle', {
              cx: stair.position[0] * scale,
              cy: stair.position[1] * scale,
              r: data.spiral.poleRadius * scale,
              fill: rule,
            })
          : '') +
        data.treads
          .map(([a, b]) => line(paper(a), paper(b), details))
          .join('') +
        railLayout(stair, data, stairWallSides(stair, house.walls))
          .map((rail) =>
            path('M' + rail.map(({ x, z }) => point(paper([x, z]))).join('L'), {
              stroke: secondary,
              'stroke-width': 0.4,
              'data-rail': stair.id,
            }),
          )
          .join('') +
        arrows
      );
    })
    .join('');

  const site = plan.site
    .map((strip) => {
      const points = siteOutline(strip)
        .map(([x, y]) => point([x * scale, y * scale]))
        .join(' ');
      const { length, world, cos, sin } = stripAxes(strip);
      const [x, y] = world(length / 2);
      const angle =
        (((Math.atan2(sin, cos) * 180) / Math.PI +
          (length >= strip.width ? 0 : 90) +
          450) %
          180) -
        90;
      const caption = siteCaption(strip),
        size = Math.min(2.5, Math.min(length, strip.width) * scale * 0.55);
      return (
        svg('polygon', {
          points,
          fill:
            strip.kind === 'road'
              ? '#c6d1d5'
              : strip.kind === 'ramp'
                ? '#e5ede9'
                : '#e9e2d4',
          stroke: secondary,
          'stroke-width': 0.2,
          'data-site': strip.id,
        }) +
        label(caption, [0, size * 0.34], size, {
          transform:
            'translate(' +
            point([x * scale, y * scale]) +
            ') rotate(' +
            number(angle) +
            ')',
          'text-anchor': 'middle',
          ...fitText(
            caption,
            size,
            Math.max(length, strip.width) * scale * 0.88,
          ),
        })
      );
    })
    .join('');
  // Keep the house dimension chains independent of the road's extents.
  const building = plan.site.length
    ? (planBounds(house, level.id, false, false) ?? limits)
    : limits;
  // Reserve the outside dimension chain only where it is drawn. The
  // patio edge has no dimension below it when it extends past the house.
  const siteMargin = plan.site.length && building.top > top ? 9 : 13.5;
  const overall =
    dimension(
      [building.left, building.left + building.width],
      top * scale - siteMargin,
      top * scale,
      scale,
    ) +
    svg(
      'g',
      { transform: 'rotate(-90)' },
      dimension(
        depthChain(plan.walls, building.top, building.top + building.height),
        (left + width) * scale + 13.5,
        (left + width) * scale,
        scale,
      ),
    );
  const symbol = cut ? cutSymbol(cut, scale) : '';
  for (const [x, y] of cut ?? []) {
    include([x * scale - 6.5, y * scale - 6.5]);
    include([x * scale + 6.5, y * scale + 6.5]);
  }
  return {
    bounds: {
      left: Math.min(bounds.left, left * scale - 9),
      top: Math.min(bounds.top, top * scale - siteMargin - 3.5),
      right: Math.max(bounds.right, (left + width) * scale + 17),
      bottom: Math.max(
        bounds.bottom,
        (building.top + building.height) * scale + 9,
      ),
    },
    content:
      site +
      surfaces +
      stairs +
      walls.map(({ shapes }) => shapes).join('') +
      symbol +
      svg(
        'g',
        { 'pointer-events': 'none' },
        overall + walls.map(({ chain }) => chain).join(''),
      ) +
      roomLabels,
  };
}
