import { pointOnWall, roomArea } from '../schema/geometry';
import type { HouseFile, Opening, Point2D, Wall } from '../schema/house-file';
import type { Selection } from './edits';
import { roomLabelLayout } from './geometry';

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
    rooms: house.rooms.filter((room) => room.levelId === levelId),
    openings: house.openings.filter((opening) => wallById.has(opening.wallId)),
  };
}

function openingSymbol(
  opening: Opening,
  wall: Wall,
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
    group.append(
      line([0, 0], [0, width], 'plan-opening-detail', stroke),
      svgElement('path', {
        d: `M ${width} 0 A ${width} ${width} 0 0 1 0 ${width}`,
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

export function drawPlan(
  target: SVGGElement,
  plan: ReturnType<typeof levelPlan>,
  pixel: number,
  selection?: Selection,
  wallHint?: string,
): void {
  const roomShapes = svgElement('g');
  const roomLabels = svgElement('g');
  for (const room of [...plan.rooms].sort(
    (a, b) => roomArea(b) - roomArea(a),
  )) {
    const selected = selection?.kind === 'rooms' && selection.id === room.id;
    const shape = svgElement('polygon', {
      points: room.polygon.map((point) => point.join(',')).join(' '),
      class: selected ? 'plan-room plan-selected' : 'plan-room',
    });
    const {
      point: [x, y],
      width,
    } = roomLabelLayout(room.polygon);
    const areaValue = roomArea(room);
    const fontSize = Math.min(
      pixel * 13,
      0.42,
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

  const walls = svgElement('g');
  for (const wall of plan.walls) {
    const selected = selection?.kind === 'walls' && selection.id === wall.id;
    const active = selected || wallHint === wall.id;
    walls.append(
      line(
        wall.start,
        wall.end,
        active ? 'plan-wall plan-selected' : 'plan-wall',
        wall.thickness,
      ),
    );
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
          wall,
          selection?.kind === 'openings' && selection.id === opening.id,
          pixel,
        ),
      );
  }
  target.replaceChildren(roomShapes, roomLabels, walls, openings);
}
