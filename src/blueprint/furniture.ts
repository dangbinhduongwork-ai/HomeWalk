import { furniturePreset, sofaSeats } from '../schema/furniture';
import type { FurnitureItem } from '../schema/house-file';
import { line, number, rect, svg } from './svg';

const strokeColor = '#5d7480';
const strokeWidth = 0.16;

function drawItem(item: FurnitureItem, scale: number): string {
  const kind = item.kind.trim().toLowerCase();
  if (kind === 'person') return '';
  const w = item.size[0] * scale;
  const d = item.size[1] * scale;
  const overhead = (item.elevation ?? 0) >= 0.8;
  const baseStroke = {
    stroke: strokeColor,
    'stroke-width': strokeWidth,
    ...(overhead ? { 'stroke-dasharray': '1.2 0.8', fill: 'none' } : {}),
  };
  const bodyFill = overhead ? 'none' : '#fbfcfd';
  const parts: string[] = [];

  if (['shrub', 'tree', 'planter', 'cylinder'].includes(kind)) {
    parts.push(
      svg('ellipse', {
        rx: w / 2,
        ry: d / 2,
        cx: 0,
        cy: 0,
        fill: overhead ? 'none' : '#f1f6f1',
        ...baseStroke,
      }),
    );
    if (kind !== 'cylinder') {
      for (let i = 0; i < 7; i++) {
        const a = (i * 2 * Math.PI) / 7;
        parts.push(
          line([0, 0], [Math.cos(a) * w * 0.34, Math.sin(a) * d * 0.34], {
            stroke: strokeColor,
            'stroke-width': 0.11,
          }),
        );
      }
      parts.push(
        svg('circle', {
          cx: 0,
          cy: 0,
          r: Math.min(w, d) * 0.08,
          fill: strokeColor,
        }),
      );
    }
  } else if (kind === 'glass-railing') {
    parts.push(
      rect(-w / 2, -d / 2, w, d, {
        fill: '#d5eef2',
        stroke: strokeColor,
        'stroke-width': strokeWidth,
      }),
    );
  } else {
    parts.push(
      rect(-w / 2, -d / 2, w, d, {
        rx: Math.min(w, d) * 0.06,
        fill: bodyFill,
        ...baseStroke,
      }),
    );
    const detail = { stroke: strokeColor, 'stroke-width': 0.13 };
    if (kind === 'sofa') {
      const count = sofaSeats(item.size[0], item.sections);
      const back = Math.min(0.22 * scale, d * 0.26);
      parts.push(line([-w / 2, -d / 2 + back], [w / 2, -d / 2 + back], detail));
      for (let i = 1; i < count; i++) {
        const x = w * (i / count - 0.5);
        parts.push(line([x, -d / 2 + back], [x, d / 2], detail));
      }
    } else if (kind === 'bed') {
      const pw = Math.min(0.55 * scale, w * 0.34);
      const ph = Math.min(0.32 * scale, d * 0.18);
      parts.push(
        rect(-w * 0.42, -d / 2 + 0.08 * scale, pw, ph, {
          fill: '#fff',
          ...detail,
        }),
        rect(w * 0.42 - pw, -d / 2 + 0.08 * scale, pw, ph, {
          fill: '#fff',
          ...detail,
        }),
        line([-w / 2, 0], [w / 2, 0], detail),
      );
    } else if (kind === 'dining-table') {
      const pairs = item.sections ?? 2;
      const cw = 0.32 * scale;
      const cd = 0.16 * scale;
      for (let i = 0; i < pairs; i++) {
        const x = w * ((i + 0.5) / pairs - 0.5);
        for (const side of [-1, 1]) {
          parts.push(
            rect(
              x - cw / 2,
              side * (d / 2 + 0.04 * scale) - (side < 0 ? cd : 0),
              cw,
              cd,
              { fill: '#fbfcfd', ...detail },
            ),
          );
        }
      }
    } else if (kind === 'wardrobe') {
      parts.push(
        line([-w / 2, -d / 2], [w / 2, d / 2], detail),
        line([-w / 2, d / 2], [w / 2, -d / 2], detail),
      );
    } else if (kind === 'washer' || kind === 'shower') {
      const r = Math.min(w, d) * 0.32;
      parts.push(svg('circle', { cx: 0, cy: 0, r, fill: 'none', ...detail }));
      if (kind === 'washer') {
        parts.push(
          svg('circle', { cx: 0, cy: 0, r: r * 0.7, fill: 'none', ...detail }),
          line([-w * 0.38, d * 0.38], [w * 0.38, d * 0.38], detail),
        );
      } else {
        parts.push(line([0, -d / 2], [0, 0], detail));
      }
    } else if (kind === 'drying-rack') {
      for (const z of [-0.36, 0, 0.36])
        parts.push(line([-w * 0.44, d * z], [w * 0.44, d * z], detail));
    } else if (kind === 'kitchen-counter' || kind === 'vanity') {
      const sw = Math.min(w * 0.72, 0.62 * scale);
      const sd = Math.min(d * 0.6, 0.42 * scale);
      parts.push(
        rect((item.size[0] > 1.5 ? -w * 0.22 : 0) - sw / 2, -sd / 2, sw, sd, {
          fill: '#fff',
          ...detail,
        }),
      );
    } else if (kind === 'cooktop') {
      for (const a of [-1, 1]) {
        for (const b of [-1, 1]) {
          parts.push(
            svg('circle', {
              cx: a * w * 0.21,
              cy: b * d * 0.18,
              r: Math.min(w * 0.15, d * 0.16) * (a === b ? 1 : 0.76),
              fill: 'none',
              ...detail,
            }),
          );
        }
      }
    } else if (
      furniturePreset(kind).category === 'kitchen' ||
      kind === 'shelf' ||
      kind === 'base-cabinet' ||
      kind === 'wall-cabinet'
    ) {
      const n =
        item.sections ??
        Math.max(1, Math.min(8, Math.round(item.size[0] / 0.5)));
      for (let i = 1; i < n; i++) {
        const x = w * (i / n - 0.5);
        parts.push(
          line([x, -d / 2], [x, d / 2], {
            ...detail,
            ...(overhead ? { 'stroke-dasharray': '1.2 0.8' } : {}),
          }),
        );
      }
      parts.push(line([-w / 2, d * 0.33], [w / 2, d * 0.33], detail));
    } else if (kind === 'toilet') {
      parts.push(
        line([-w / 2, -d * 0.2], [w / 2, -d * 0.2], detail),
        svg('ellipse', {
          cx: 0,
          cy: d * 0.14,
          rx: w * 0.35,
          ry: d * 0.26,
          fill: '#fff',
          ...detail,
        }),
      );
    } else if (kind === 'tv-stand') {
      parts.push(
        line([-w * 0.38, 0], [w * 0.38, 0], {
          stroke: strokeColor,
          'stroke-width': 0.22,
        }),
      );
    }
  }

  return svg(
    'g',
    {
      transform: `translate(${number(item.position[0] * scale)} ${number(item.position[1] * scale)}) rotate(${number(item.rotationDeg)})`,
      'data-plan-furniture': item.id,
      'pointer-events': 'none',
    },
    parts.join(''),
  );
}

export function drawPlanFurniture(
  items: readonly FurnitureItem[],
  scale: number,
): string {
  if (!items.length) return '';
  return svg(
    'g',
    { class: 'plan-furniture-layer', 'pointer-events': 'none' },
    items.map((item) => drawItem(item, scale)).join(''),
  );
}
