import { roomMeasurements } from '../schema/surfaces';
import {
  siteOutline,
  siteMaterials,
  siteCaption,
  stripAxes,
} from '../schema/site';
import type { SiteStrip } from '../schema/house-file';
import { railLayout, stairWallSides } from '../view3d/rail-layout';
import { stairTransform } from '../view3d/stair-layout';
import {
  DEFAULT_RAIL_COLOR,
  furniturePreset,
  sofaSeats,
} from '../schema/furniture';
import {
  pointOnWall,
  roomArea,
  sliderSymbol,
  stairStart,
  wallLength,
} from '../schema/geometry';
import type {
  FurnitureItem,
  HouseFile,
  Level,
  Opening,
  Point2D,
  Room,
  Stair,
  Wall,
} from '../schema/house-file';
import { stairFootprint, stairGeometryData } from '../view3d/geometry';
import type { Selection } from './edits';
import { doorSwingSign, roomLabelLayout } from './geometry';

const meters = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });

export function formatMeters(value: number): string {
  return `${meters.format(value)} m`;
}

export function formatArea(value: number): string {
  return `${meters.format(value)} m²`;
}

export function svgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, String(value));
  }
  return element;
}

export function line(
  start: Point2D,
  end: Point2D,
  className: string,
  width: number,
) {
  return svgElement('line', {
    x1: start[0],
    y1: start[1],
    x2: end[0],
    y2: end[1],
    class: className,
    'stroke-width': width,
  });
}

export function levelPlan(house: HouseFile, levelId: string) {
  const walls = house.walls.filter((wall) => wall.levelId === levelId);
  const wallById = new Map(walls.map((wall) => [wall.id, wall]));
  return {
    walls,
    wallById,
    stairWalls: house.walls,
    site: (house.site ?? []).filter((s) => s.levelId === levelId),
    measurements: roomMeasurements(house),
    rooms: house.rooms.filter((room) => room.levelId === levelId),
    openings: house.openings.filter((opening) => wallById.has(opening.wallId)),
    stairs: house.stairs.filter(
      (stair) => stair.levelId === levelId || stair.toLevelId === levelId,
    ),
    furniture: house.furniture.filter((item) => item.levelId === levelId),
    levels: house.levels,
  };
}

export function siteSymbol(s: SiteStrip, pixel: number, selected = false) {
  const g = svgElement('g', { class: 'plan-site' });
  const { length, world, cos, sin } = stripAxes(s);
  const [x, y] = world(length / 2);
  g.append(
    svgElement('polygon', {
      points: siteOutline(s)
        .map((p) => p.join(','))
        .join(' '),
      fill: siteMaterials[s.finish].color,
      stroke: selected ? '#009274' : '#435c57',
      'stroke-width': (selected ? 2.3 : 1) * pixel,
    }),
  );
  if (s.kind === 'road' && s.markings) {
    for (const offset of [0, -0.44 * s.width, 0.44 * s.width]) {
      const stripe = line(
        world(0, offset),
        world(length, offset),
        '',
        Math.min(s.width * 0.035, Math.max(0.09, pixel)),
      );
      stripe.setAttribute('stroke', offset ? '#f9faf7' : '#f7d268');
      if (!offset) stripe.setAttribute('stroke-dasharray', '1.5 1.1');
      g.append(stripe);
    }
  }
  const caption = siteCaption(s);
  const angle = (Math.atan2(sin, cos) * 180) / Math.PI;
  const long = length >= s.width;
  const readable = ((angle + (long ? 0 : 90) + 450) % 180) - 90;
  const font = Math.min(
    12 * pixel,
    Math.max(length, s.width) / (caption.length * 0.58 + 1),
    Math.min(length, s.width) * 0.55,
  );
  const label = svgElement('text', {
    transform: 'translate(' + x + ' ' + y + ') rotate(' + readable + ')',
    'font-size': font,
    fill: '#fff',
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    'font-weight': 650,
    'paint-order': 'stroke',
    stroke: '#253934',
    'stroke-width': font * 0.23,
    'stroke-linejoin': 'round',
  });
  label.textContent = caption;
  g.append(label);
  if (selected && !s.frontage)
    for (const [letter, [cx, cy]] of [
      ['A', s.start],
      ['B', s.end],
    ] as const) {
      g.append(svgElement('circle', { cx, cy, r: 8 * pixel, fill: '#11695b' }));
      const text = svgElement('text', {
        x: cx,
        y: cy,
        fill: '#fff',
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-size': 11 * pixel,
      });
      text.textContent = letter;
      g.append(text);
    }
  return g;
}

function stairSymbol(
  stair: Stair,
  levels: readonly Level[],
  walls: readonly Wall[],
  selected: boolean,
  pixel: number,
) {
  const group = svgElement('g', {
    class: selected ? 'plan-stair plan-selected' : 'plan-stair',
  });
  const { world: toWorld } = stairTransform(stair);

  if (stair.style === 'spiral') {
    const radius = Math.min(stair.width, stair.length) / 2;
    group.append(
      svgElement('circle', {
        cx: stair.position[0],
        cy: stair.position[1],
        r: radius,
        class: 'plan-stair-body',
        'stroke-width': pixel * 1.4,
        ...(stair.color && !selected ? { style: `fill:${stair.color}` } : {}),
      }),
    );
  } else {
    const polygon = stairFootprint(stair);
    group.append(
      svgElement('polygon', {
        points: polygon.map((point) => point.join(',')).join(' '),
        class: 'plan-stair-body',
        'stroke-width': pixel * 1.4,
        ...(stair.color && !selected ? { style: `fill:${stair.color}` } : {}),
      }),
    );
  }

  const from = levels.find(({ id }) => id === stair.levelId);
  const to = levels.find(({ id }) => id === stair.toLevelId);
  const rise =
    (to?.elevation ?? 0) - (from ? stairStart(stair, from).elevation : 0);
  const effectiveRise = rise === 0 ? 3 : rise;
  const data = stairGeometryData(stair, effectiveRise);

  if (data.centerGap) {
    group.append(
      svgElement('polygon', {
        points: data.centerGap.map((p) => toWorld(p).join(',')).join(' '),
        class: 'plan-stair-well',
        'stroke-width': pixel,
      }),
    );
  }

  const treadStroke = pixel * 1.1;
  for (const [a, b] of data.treads) {
    group.append(line(toWorld(a), toWorld(b), 'plan-stair-step', treadStroke));
  }

  // Keep the rail on the same tread edge in plan and in the 3D view.
  // Avoid obscuring the travel arrow on small thumbnails.
  if (stair.railing && Math.min(stair.width, stair.length) >= 18 * pixel) {
    const traditional = stair.railing === 'traditional';
    const color = traditional
      ? (stair.railColor ?? DEFAULT_RAIL_COLOR)
      : stair.railing === 'glass'
        ? '#36848a'
        : stair.railing === 'metal'
          ? '#4d575f'
          : '#855938';
    for (const path of railLayout(stair, data, stairWallSides(stair, walls))) {
      const points = path.map(({ x, z }) => toWorld([x, z]));
      group.append(
        svgElement('polyline', {
          points: points.map((point) => point.join(',')).join(' '),
          fill: 'none',
          stroke: color,
          'stroke-width': Math.max(pixel * 1.3, traditional ? 0.085 : 0.055),
          'stroke-linejoin': 'round',
          'stroke-linecap': 'round',
        }),
      );
      if (traditional && pixel < 0.045) {
        for (const [i, [cx, cy]] of points.entries()) {
          group.append(
            svgElement('circle', {
              cx,
              cy,
              r: i === 0 || i === points.length - 1 ? 0.074 : 0.04,
              fill: color,
            }),
          );
        }
      }
    }
  }

  if (data.spiral) {
    group.append(
      svgElement('circle', {
        cx: stair.position[0],
        cy: stair.position[1],
        r: data.spiral.poleRadius,
        class: 'plan-stair-pole',
        'stroke-width': pixel,
      }),
    );
  }

  for (const polyline of data.arrows) {
    if (polyline.length < 2) continue;
    const worldPts = polyline.map(toWorld);
    const d = worldPts
      .map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`)
      .join(' ');
    const tip = worldPts.at(-1)!;
    const prev = worldPts.at(-2)!;
    const dx = tip[0] - prev[0];
    const dy = tip[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const headLen = Math.min(0.26, stair.width * 0.2, len * 0.45);
    const leftHead: Point2D = [
      tip[0] - ux * headLen - uy * headLen * 0.7,
      tip[1] - uy * headLen + ux * headLen * 0.7,
    ];
    const rightHead: Point2D = [
      tip[0] - ux * headLen + uy * headLen * 0.7,
      tip[1] - uy * headLen - ux * headLen * 0.7,
    ];
    group.append(
      svgElement('path', {
        d: `${d} M ${leftHead[0]} ${leftHead[1]} L ${tip[0]} ${tip[1]} L ${rightHead[0]} ${rightHead[1]}`,
        class: 'plan-stair-arrow',
        'stroke-width': pixel * 1.5,
      }),
    );
  }
  return group;
}

function furnitureSymbol(
  item: FurnitureItem,
  selected: boolean,
  pixel: number,
) {
  const [w, d, h] = item.size;
  const kind = item.kind.trim().toLowerCase();
  const group = svgElement('g', {
    transform: `translate(${item.position[0]} ${item.position[1]}) rotate(${item.rotationDeg})`,
    class: [
      'plan-furniture',
      kind === 'person' ? 'plan-person' : '',
      selected ? 'plan-selected' : '',
    ]
      .filter(Boolean)
      .join(' '),
  });
  const stroke = pixel * 1.25;
  const fill =
    kind === 'glass-railing'
      ? '#a3d9dc'
      : (item.color ?? furniturePreset(kind).defaultColor);

  const title = svgElement('title');
  title.textContent =
    (item.name ?? furniturePreset(kind).label) +
    ' · ' +
    formatMeters(w) +
    ' × ' +
    formatMeters(d) +
    ' · Cách sàn ' +
    formatMeters(item.elevation ?? 0);
  group.append(title);
  if (item.elevation) group.classList.add('plan-elevated');
  if (['shrub', 'tree', 'planter', 'cylinder'].includes(kind)) {
    group.append(
      svgElement('ellipse', {
        rx: w / 2,
        ry: d / 2,
        cx: 0,
        cy: 0,
        'stroke-width': stroke,
        class: 'plan-furniture-body',
        ...(selected ? {} : { style: 'fill:' + fill }),
      }),
    );
    if (kind !== 'cylinder') {
      for (let i = 0; i < 7; i++) {
        const a = (i * 2 * Math.PI) / 7;
        group.append(
          line(
            [0, 0],
            [Math.cos(a) * w * 0.33, Math.sin(a) * d * 0.33],
            'plan-furniture-detail',
            stroke * 0.6,
          ),
        );
      }
      group.append(
        svgElement('circle', {
          cx: 0,
          cy: 0,
          r: Math.min(w, d) * 0.08,
          fill: '#553e26',
        }),
      );
    }
    return group;
  }
  if (kind === 'person') {
    group.append(
      svgElement('ellipse', {
        cx: 0,
        cy: 0,
        rx: w / 2,
        ry: d / 2,
        class: 'plan-person-body',
        'stroke-width': stroke,
        ...(selected ? {} : { style: `fill:${fill}` }),
      }),
      svgElement('circle', {
        cx: 0,
        cy: d * 0.04,
        r: Math.min(w, d) * 0.34,
        class: 'plan-person-head',
        'stroke-width': stroke,
      }),
      svgElement('polygon', {
        points: `0,${d * 0.56} ${-w * 0.14},${d * 0.36} ${w * 0.14},${d * 0.36}`,
        class: 'plan-person-facing',
      }),
    );
    const heightTag = svgElement('text', {
      x: 0,
      y: -d / 2 - pixel * 4,
      'font-size': Math.min(pixel * 10, 0.22),
      class: 'plan-person-label',
    });
    heightTag.textContent = formatMeters(h);
    group.append(heightTag);
    return group;
  }

  group.append(
    svgElement('rect', {
      x: -w / 2,
      y: -d / 2,
      width: w,
      height: d,
      rx: Math.min(w, d) * 0.08,
      class: 'plan-furniture-body',
      'stroke-width': stroke,
      ...(selected ? {} : { style: `fill:${fill}` }),
    }),
  );

  if (kind === 'sofa') {
    const count = sofaSeats(w, item.sections);
    const back = Math.min(0.22, d * 0.26);
    group.append(
      line(
        [-w / 2, -d / 2 + back],
        [w / 2, -d / 2 + back],
        'plan-furniture-detail',
        stroke,
      ),
      ...Array.from({ length: count - 1 }, (_, i) => {
        const x = w * ((i + 1) / count - 0.5);
        return line(
          [x, -d / 2 + back],
          [x, d / 2],
          'plan-furniture-detail',
          stroke * 0.8,
        );
      }),
    );
  } else if (kind === 'bed') {
    const pw = Math.min(0.55, w * 0.34);
    const ph = Math.min(0.32, d * 0.18);
    group.append(
      svgElement('rect', {
        x: -w * 0.42,
        y: -d / 2 + 0.08,
        width: pw,
        height: ph,
        class: 'plan-furniture-detail-fill',
        'stroke-width': stroke * 0.8,
      }),
      svgElement('rect', {
        x: w * 0.42 - pw,
        y: -d / 2 + 0.08,
        width: pw,
        height: ph,
        class: 'plan-furniture-detail-fill',
        'stroke-width': stroke * 0.8,
      }),
      line([-w / 2, 0], [w / 2, 0], 'plan-furniture-detail', stroke),
    );
  } else if (kind === 'dining-table') {
    const pairs = item.sections ?? 2;
    for (let i = 0; i < pairs; i++) {
      const x = w * ((i + 0.5) / pairs - 0.5);
      for (const side of [-1, 1]) {
        group.append(
          svgElement('rect', {
            x: x - 0.16,
            y: side * (d / 2 + 0.04) - (side < 0 ? 0.16 : 0),
            width: 0.32,
            height: 0.16,
            class: 'plan-furniture-detail-fill',
            'stroke-width': stroke * 0.8,
          }),
        );
      }
    }
  } else if (kind === 'wardrobe') {
    group.append(
      line(
        [-w / 2, -d / 2],
        [w / 2, d / 2],
        'plan-furniture-detail',
        stroke * 0.8,
      ),
      line(
        [-w / 2, d / 2],
        [w / 2, -d / 2],
        'plan-furniture-detail',
        stroke * 0.8,
      ),
    );
  } else if (kind === 'washer' || kind === 'shower') {
    const r = Math.min(w, d) * 0.32;
    const ring = (radius: number) =>
      svgElement('circle', {
        cx: 0,
        cy: 0,
        r: radius,
        'stroke-width': stroke * 0.8,
        class: 'plan-furniture-detail-fill',
      });
    group.append(ring(r));
    if (kind === 'washer')
      group.append(
        ring(r * 0.72),
        line(
          [-w * 0.38, d * 0.38],
          [w * 0.38, d * 0.38],
          'plan-furniture-detail',
          stroke,
        ),
      );
    else
      group.append(line([0, -d / 2], [0, 0], 'plan-furniture-detail', stroke));
  } else if (kind === 'drying-rack') {
    for (const z of [-0.36, 0, 0.36])
      group.append(
        line(
          [-w * 0.44, d * z],
          [w * 0.44, d * z],
          'plan-furniture-detail',
          stroke * 0.7,
        ),
      );
  } else if (kind === 'kitchen-counter' || kind === 'vanity') {
    group.append(
      svgElement('rect', {
        x: (w > 1.5 ? -w * 0.22 : 0) - Math.min(w * 0.74, 0.64) / 2,
        y: -Math.min(d * 0.62, 0.43) / 2,
        width: Math.min(w * 0.74, 0.64),
        height: Math.min(d * 0.62, 0.43),
        class: 'plan-furniture-detail-fill',
        'stroke-width': stroke * 0.8,
      }),
    );
  } else if (kind === 'cooktop') {
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        group.append(
          svgElement('circle', {
            cx: a * w * 0.21,
            cy: b * d * 0.18,
            r: Math.min(w * 0.15, d * 0.16) * (a === b ? 1 : 0.76),
            'stroke-width': stroke * 0.8,
            class: 'plan-furniture-detail-fill',
          }),
        );
      }
  } else if (furniturePreset(kind).category === 'kitchen' || kind === 'shelf') {
    const n = item.sections ?? Math.max(1, Math.min(8, Math.round(w / 0.5)));
    for (let i = 1; i < n; i++)
      group.append(
        line(
          [w * (i / n - 0.5), -d / 2],
          [w * (i / n - 0.5), d / 2],
          'plan-furniture-detail',
          stroke * 0.65,
        ),
      );
    group.append(
      line(
        [-w / 2, d * 0.33],
        [w / 2, d * 0.33],
        'plan-furniture-detail',
        stroke,
      ),
    );
  } else if (kind === 'toilet') {
    group.append(
      line(
        [-w / 2, -d * 0.2],
        [w / 2, -d * 0.2],
        'plan-furniture-detail',
        stroke,
      ),
      svgElement('ellipse', {
        cx: 0,
        cy: d * 0.14,
        rx: w * 0.35,
        ry: d * 0.26,
        class: 'plan-furniture-detail-fill',
        'stroke-width': stroke * 0.8,
      }),
    );
  } else if (kind === 'tv-stand') {
    group.append(
      line(
        [-w * 0.38, 0],
        [w * 0.38, 0],
        'plan-furniture-detail',
        stroke * 1.4,
      ),
    );
  }
  return group;
}

function openingSymbol(
  opening: Opening,
  openings: readonly Opening[],
  wall: Wall,
  rooms: readonly Room[],
  selected: boolean,
  pixel: number,
) {
  const [x, y] = pointOnWall(wall, opening.offset - opening.width / 2);
  const angle =
    (Math.atan2(wall.end[1] - wall.start[1], wall.end[0] - wall.start[0]) *
      180) /
    Math.PI;
  const { width } = opening;
  const half = wall.thickness / 2;
  const group = svgElement('g', {
    transform: `translate(${x} ${y}) rotate(${angle})`,
  });
  group.classList.add('plan-opening', `plan-${opening.type}`);
  if (selected) group.classList.add('plan-selected');

  group.append(
    svgElement('rect', {
      x: 0,
      y: -half,
      width,
      height: wall.thickness,
      class: 'plan-opening-gap',
    }),
  );
  const stroke = Math.min(pixel * 1.4, wall.thickness / 3);
  group.append(
    line([0, -half], [0, half], 'plan-opening-detail', stroke),
    line([width, -half], [width, half], 'plan-opening-detail', stroke),
  );
  if (opening.type === 'door') {
    if (opening.doorStyle === 'passage') return group;
    if (opening.doorStyle === 'sliding') {
      sliderSymbol(wall, opening, openings).forEach(([a, b], index) => {
        group.append(
          line(
            a,
            b,
            'plan-opening-detail',
            index === 0 ? stroke * 1.5 : stroke,
          ),
        );
      });
      return group;
    }
    const side = opening.doorSwing ? doorSwingSign(wall, opening, rooms) : 1;
    group.append(
      line([0, 0], [0, side * width], 'plan-opening-detail', stroke),
      svgElement('path', {
        d: `M ${width} 0 A ${width} ${width} 0 0 ${side > 0 ? 1 : 0} 0 ${side * width}`,
        class: 'plan-door-swing',
        'stroke-width': pixel,
      }),
    );
  } else {
    for (const offset of [-half / 2, half / 2]) {
      group.append(
        line([0, offset], [width, offset], 'plan-opening-detail', stroke),
      );
    }
  }
  return group;
}

export type TraceImage = {
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  visible: boolean;
};

export type DrawPlanOptions = {
  showDimensions?: boolean;
  compact?: boolean;
  underlay?: ReturnType<typeof levelPlan>;
  traceImage?: TraceImage;
};

export function drawPlan(
  target: SVGGElement,
  plan: ReturnType<typeof levelPlan>,
  pixel: number,
  selection?: Selection,
  wallHint?: string,
  options?: DrawPlanOptions,
) {
  const traceLayer = svgElement('g');
  if (options?.traceImage?.visible) {
    traceLayer.append(
      svgElement('image', {
        href: options.traceImage.url,
        x: options.traceImage.x,
        y: options.traceImage.y,
        width: options.traceImage.width,
        height: options.traceImage.height,
        opacity: options.traceImage.opacity,
        preserveAspectRatio: 'none',
        class: 'plan-trace-image',
      }),
    );
  }

  const underlayLayer = svgElement('g', { class: 'plan-underlay' });
  if (options?.underlay) {
    for (const wall of options.underlay.walls) {
      underlayLayer.append(
        line(wall.start, wall.end, 'plan-underlay-wall', wall.thickness),
      );
    }
    for (const stair of options.underlay.stairs) {
      if (stair.style === 'spiral') {
        underlayLayer.append(
          svgElement('circle', {
            cx: stair.position[0],
            cy: stair.position[1],
            r: Math.min(stair.width, stair.length) / 2,
            class: 'plan-underlay-stair',
            'stroke-width': pixel * 1.2,
          }),
        );
      } else {
        underlayLayer.append(
          svgElement('polygon', {
            points: stairFootprint(stair)
              .map((point) => point.join(','))
              .join(' '),
            class: 'plan-underlay-stair',
            'stroke-width': pixel * 1.2,
          }),
        );
      }
    }
  }

  const roomShapes = svgElement('g');
  const roomLabels = svgElement('g');
  for (const room of [...plan.rooms].sort(
    (a, b) => roomArea(b) - roomArea(a),
  )) {
    const selected = selection?.kind === 'rooms' && selection.id === room.id;
    const shape = svgElement('polygon', {
      points: room.polygon.map((point) => point.join(',')).join(' '),
      class: selected ? 'plan-room plan-selected' : 'plan-room',
      ...(room.floorColor && !selected
        ? { style: `fill:${room.floorColor}` }
        : {}),
    });
    const {
      point: [x, y],
      width,
    } = roomLabelLayout(room.polygon);
    const areaValue = plan.measurements.get(room.id)!.floorArea;
    const fontSize = Math.min(
      pixel * 13,
      options?.compact ? 0.7 : 0.42,
      Math.sqrt(areaValue) / 4,
      width / 5,
    );
    const label = svgElement('text', {
      x,
      y,
      'font-size': fontSize,
      class: 'plan-room-label',
    });
    const area = svgElement('tspan', {
      x,
      dy: fontSize * 1.3,
      'font-size': fontSize * 0.8,
      class: 'plan-room-area',
    });
    area.textContent = formatArea(areaValue);
    const characters = Array.from(room.name);
    const maxCharacters = Math.floor((width * 0.86) / (fontSize * 0.65));
    label.textContent =
      characters.length <= maxCharacters
        ? room.name
        : characters
            .slice(0, maxCharacters - 1)
            .join('')
            .trimEnd() + '…';
    label.append(area);
    roomShapes.append(shape);
    roomLabels.append(label);
  }

  const stairs = svgElement('g');
  for (const stair of plan.stairs) {
    stairs.append(
      stairSymbol(
        stair,
        plan.levels,
        plan.stairWalls,
        selection?.kind === 'stairs' && selection.id === stair.id,
        pixel,
      ),
    );
  }

  const furniture = svgElement('g');
  for (const item of plan.furniture) {
    furniture.append(
      furnitureSymbol(
        item,
        selection?.kind === 'furniture' &&
          (selection.id === item.id || !!selection.others?.includes(item.id)),
        pixel,
      ),
    );
  }

  const isEditorSvg =
    target.ownerSVGElement?.classList.contains('editor-svg') ?? false;
  const wallAo = svgElement('g', { class: 'plan-wall-ao' });
  if (isEditorSvg && plan.walls.length) {
    const defs = svgElement('defs');
    const filter = svgElement('filter', {
      id: 'plan-wall-ao',
      x: '-40%',
      y: '-40%',
      width: '180%',
      height: '180%',
    });
    filter.append(svgElement('feGaussianBlur', { stdDeviation: '0.09' }));
    defs.append(filter);
    const aoLines = svgElement('g', { filter: 'url(#plan-wall-ao)' });
    for (const wall of plan.walls) {
      aoLines.append(
        line(
          wall.start,
          wall.end,
          'plan-wall-ao-stroke',
          wall.thickness * 1.65,
        ),
      );
      for (const [cx, cy] of [wall.start, wall.end]) {
        aoLines.append(
          svgElement('circle', {
            cx,
            cy,
            r: wall.thickness * 0.85,
            class: 'plan-wall-ao-joint',
          }),
        );
      }
    }
    wallAo.append(defs, aoLines);
  }

  const walls = svgElement('g');
  const highlights = new Map<string, SVGLineElement>();
  let hovered: SVGLineElement | undefined;
  const highlightWall = (id?: string) => {
    const next = id ? highlights.get(id) : undefined;
    if (next === hovered) return;
    hovered?.classList.remove('plan-selected');
    hovered = next;
    hovered?.classList.add('plan-selected');
  };
  for (const wall of plan.walls) {
    const selected = selection?.kind === 'walls' && selection.id === wall.id;
    const edge = line(
      wall.start,
      wall.end,
      selected ? 'plan-wall plan-selected' : 'plan-wall',
      wall.thickness,
    );
    if (!selected) highlights.set(wall.id, edge);
    walls.append(edge);
    const fill = wall.material === 'glass-railing' ? '#a3d9dc' : wall.color;
    if (fill && !selected) {
      const inner = line(
        wall.start,
        wall.end,
        'plan-wall-fill',
        wall.thickness * 0.62,
      );
      inner.style.stroke = fill;
      walls.append(inner);
    }
    if (selected) {
      for (const [x, y] of [wall.start, wall.end]) {
        walls.append(
          svgElement('circle', {
            cx: x,
            cy: y,
            r: pixel * 4,
            class: 'plan-wall-end',
          }),
        );
      }
    }
  }

  const openings = svgElement('g');
  for (const opening of plan.openings) {
    const wall = plan.wallById.get(opening.wallId);
    if (wall)
      openings.append(
        openingSymbol(
          opening,
          plan.openings,
          wall,
          plan.rooms,
          selection?.kind === 'openings' && selection.id === opening.id,
          pixel,
        ),
      );
  }
  const dimensionsLayer = svgElement('g');
  if (options?.showDimensions) {
    const dimSize = Math.min(pixel * 11, options?.compact ? 0.44 : 0.34);
    for (const wall of plan.walls) {
      const length = wallLength(wall);
      if (length < 0.25) continue;
      const dx = wall.end[0] - wall.start[0];
      const dy = wall.end[1] - wall.start[1];
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angle > 90 || angle <= -90) angle += 180;
      const rad = (angle * Math.PI) / 180;
      const nx = Math.sin(rad);
      const ny = -Math.cos(rad);
      const offset = wall.thickness / 2 + dimSize * 0.72;
      const mx = (wall.start[0] + wall.end[0]) / 2 + nx * offset;
      const my = (wall.start[1] + wall.end[1]) / 2 + ny * offset;
      const dim = svgElement('text', {
        x: 0,
        y: 0,
        transform: `translate(${mx} ${my}) rotate(${angle})`,
        'font-size': dimSize,
        'stroke-width': dimSize * 0.32,
        class: 'plan-wall-dim',
      });
      dim.textContent = formatMeters(length);
      dimensionsLayer.append(dim);
    }
  }

  const content = svgElement('g');
  const picked =
    selection?.kind === 'site'
      ? plan.site.find((s) => s.id === selection.id)
      : undefined;
  content.append(
    ...plan.site.map((s) =>
      siteSymbol(s, pixel, picked === s || !!(picked?.frontage && s.frontage)),
    ),
    roomShapes,
    stairs,
    furniture,
    roomLabels,
    wallAo,
    walls,
    openings,
    dimensionsLayer,
  );
  target.replaceChildren(traceLayer, underlayLayer, content);
  highlightWall(wallHint);
  return { content, underlayLayer, highlightWall };
}
