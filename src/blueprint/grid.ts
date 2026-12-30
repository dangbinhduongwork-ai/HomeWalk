import { wallLength } from '../schema/geometry';
import type { Wall } from '../schema/house-file';
import { label, line, number, secondary, svg } from './svg';
import type { Bounds } from './svg';

export type GridAxis = { label: string; coord: number };
export type StructuralGrid = { vertical: GridAxis[]; horizontal: GridAxis[] };

const MIN_WALL_LENGTH = 0.4;
const AXIS_RATIO_TOL = 0.05;
const CLUSTER_TOL = 0.15;
const BUBBLE_RADIUS = 2.15;

function alphaLabel(index: number): string {
  let n = index;
  let result = '';
  do {
    result = String.fromCharCode(65 + (n % 26)) + result;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return result;
}

function clusterCoords(samples: { coord: number; weight: number }[]): number[] {
  const sorted = [...samples].sort((a, b) => a.coord - b.coord);
  const clusters: { sum: number; weight: number; mean: number }[] = [];
  for (const sample of sorted) {
    const last = clusters.at(-1);
    if (last && sample.coord - last.mean <= CLUSTER_TOL) {
      last.sum += sample.coord * sample.weight;
      last.weight += sample.weight;
      last.mean = last.sum / last.weight;
    } else {
      clusters.push({
        sum: sample.coord * sample.weight,
        weight: sample.weight,
        mean: sample.coord,
      });
    }
  }
  return clusters.map((c) => c.mean);
}

export function extractStructuralGrid(walls: readonly Wall[]): StructuralGrid {
  const verticalSamples: { coord: number; weight: number }[] = [];
  const horizontalSamples: { coord: number; weight: number }[] = [];

  for (const wall of walls) {
    if (wall.material === 'glass-railing') continue;
    const len = wallLength(wall);
    if (len < MIN_WALL_LENGTH) continue;
    const dx = Math.abs(wall.end[0] - wall.start[0]);
    const dy = Math.abs(wall.end[1] - wall.start[1]);
    if (dx <= AXIS_RATIO_TOL * len) {
      verticalSamples.push({
        coord: (wall.start[0] + wall.end[0]) / 2,
        weight: len,
      });
    } else if (dy <= AXIS_RATIO_TOL * len) {
      horizontalSamples.push({
        coord: (wall.start[1] + wall.end[1]) / 2,
        weight: len,
      });
    }
  }

  const verticalCoords = clusterCoords(verticalSamples);
  const horizontalCoords = clusterCoords(horizontalSamples);

  return {
    vertical:
      verticalCoords.length >= 2
        ? verticalCoords.map((coord, i) => ({ label: String(i + 1), coord }))
        : [],
    horizontal:
      horizontalCoords.length >= 2
        ? horizontalCoords.map((coord, i) => ({
            label: alphaLabel(i),
            coord,
          }))
        : [],
  };
}

export function drawGridAxes(
  grid: StructuralGrid,
  _building: { left: number; top: number; width: number; height: number },
  scale: number,
  offsets: {
    topBubbleY: number;
    leftBubbleX: number;
    bottomEndY: number;
    rightEndX: number;
  },
): { content: string; bounds: Bounds } {
  const lineStyle = {
    stroke: '#7b8f99',
    'stroke-width': 0.14,
    'stroke-dasharray': '4 1.2 0.6 1.2',
  };
  const parts: string[] = [];
  let minLeft = Infinity;
  let minTop = Infinity;
  let maxRight = -Infinity;
  let maxBottom = -Infinity;

  const bubble = (cx: number, cy: number, text: string) => {
    minLeft = Math.min(minLeft, cx - BUBBLE_RADIUS);
    minTop = Math.min(minTop, cy - BUBBLE_RADIUS);
    maxRight = Math.max(maxRight, cx + BUBBLE_RADIUS);
    maxBottom = Math.max(maxBottom, cy + BUBBLE_RADIUS);
    return (
      svg('circle', {
        cx,
        cy,
        r: BUBBLE_RADIUS,
        fill: '#fff',
        stroke: secondary,
        'stroke-width': 0.24,
      }) +
      label(text, [cx, cy + 0.72], 2.1, {
        'text-anchor': 'middle',
        'font-weight': 700,
        fill: secondary,
        'data-grid-axis': text,
      })
    );
  };

  for (const axis of grid.vertical) {
    const x = axis.coord * scale;
    parts.push(
      line(
        [x, offsets.topBubbleY + BUBBLE_RADIUS],
        [x, offsets.bottomEndY],
        lineStyle,
      ),
      bubble(x, offsets.topBubbleY, axis.label),
    );
    maxBottom = Math.max(maxBottom, offsets.bottomEndY);
  }

  for (const axis of grid.horizontal) {
    const y = axis.coord * scale;
    parts.push(
      line(
        [offsets.leftBubbleX + BUBBLE_RADIUS, y],
        [offsets.rightEndX, y],
        lineStyle,
      ),
      bubble(offsets.leftBubbleX, y, axis.label),
    );
    maxRight = Math.max(maxRight, offsets.rightEndX);
  }

  if (!parts.length) {
    return {
      content: '',
      bounds: { left: 0, top: 0, right: 0, bottom: 0 },
    };
  }

  return {
    content: svg(
      'g',
      {
        class: 'plan-grid-axes',
        'data-grid': '',
        'pointer-events': 'none',
        transform: `translate(${number(0)} ${number(0)})`,
      },
      parts.join(''),
    ),
    bounds: {
      left: minLeft,
      top: minTop,
      right: maxRight,
      bottom: maxBottom,
    },
  };
}
