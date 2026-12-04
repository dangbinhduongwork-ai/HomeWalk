import { levelPlan } from '../editor2d/floor-plan';
import {
  containsPoint,
  planBounds,
  roomLabelLayout,
} from '../editor2d/geometry';
import { GEOMETRY_TOLERANCE, roomArea, wallLength } from '../schema/geometry';
import type {
  HouseFile,
  Level,
  Opening,
  Point2D,
  Wall,
} from '../schema/house-file';
import { stairFootprint, stairSteps } from '../view3d/geometry';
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
  const x = house.stairs[0]?.position[0] ?? bounds.left + bounds.width / 2;
  const gap = Math.max(0.95, bounds.height * 0.048);
  return [
    [x, bounds.top + bounds.height + gap],
    [x, bounds.top - gap],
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
      // Use the start jamb and favor the room side for the schematic swing.
      const center = opening.offset;
      const side = wall.thickness / 2 + 0.12;
      const probe = (sign: number): Point2D => [
        x + dx * center - dy * side * sign,
        y + dy * center + dx * side * sign,
      ];
      const sign =
        !rooms.some((room) => containsPoint(room.polygon, probe(1))) &&
        rooms.some((room) => containsPoint(room.polygon, probe(-1)))
          ? -1
          : 1;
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
      const area = roomArea(room);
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
      const angle = ((stair.rotationDeg % 360) * Math.PI) / 180;
      const axis: Point2D = [-Math.sin(angle), Math.cos(angle)];
      const side: Point2D = [Math.cos(angle), Math.sin(angle)];
      const at = (along: number, across = 0): Point2D => [
        (stair.position[0] + along * axis[0] + across * side[0]) * scale,
        (stair.position[1] + along * axis[1] + across * side[1]) * scale,
      ];
      const from = house.levels.find(({ id }) => id === stair.levelId);
      const to = house.levels.find(({ id }) => id === stair.toLevelId);
      const rise = (to?.elevation ?? 0) - (from?.elevation ?? 0);
      const steps = stairSteps(rise, stair.length);
      const direction = Math.sign(rise);
      const details = { stroke: rule, 'stroke-width': 0.18 };
      return (
        svg('polygon', {
          points: polygon
            .map(([x, y]) => point([x * scale, y * scale]))
            .join(' '),
          fill: 'none',
          ...details,
        }) +
        steps
          .slice(0, -1)
          .map(({ z, depth }) => {
            const along = z + depth / 2;
            return line(
              at(along, -stair.width / 2),
              at(along, stair.width / 2),
              details,
            );
          })
          .join('') +
        path(
          `M${point(at(-direction * stair.length * 0.37))}L${point(at(direction * stair.length * 0.37))}M${point(at(direction * stair.length * 0.26, -stair.width * 0.17))}L${point(at(direction * stair.length * 0.37))}L${point(at(direction * stair.length * 0.26, stair.width * 0.17))}`,
          { stroke: secondary, 'stroke-width': 0.24 },
        )
      );
    })
    .join('');

  const overall =
    dimension([left, left + width], top * scale - 13.5, top * scale, scale) +
    svg(
      'g',
      { transform: 'rotate(-90)' },
      dimension(
        [-top - height, -top],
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
      top: Math.min(bounds.top, top * scale - 17),
      right: Math.max(bounds.right, (left + width) * scale + 17),
      bottom: Math.max(bounds.bottom, (top + height) * scale + 9),
    },
    content:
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
