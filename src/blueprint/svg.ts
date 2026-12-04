import type { Point2D } from '../schema/house-file';
import type { HouseSelection } from '../schema/house-selection';

export const ink = '#172b36';
export const secondary = '#425c6a';
export const rule = '#8b9da6';
export const accent = '#186071';

type Attributes = Record<string, string | number>;

export function number(value: number): string {
  return String(Number(value.toFixed(5)));
}

export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function svg(tag: string, attributes: Attributes, content?: string) {
  const attrs = Object.entries(attributes)
    .map(
      ([name, value]) =>
        ` ${name}="${typeof value === 'number' ? number(value) : escapeXml(value)}"`,
    )
    .join('');
  return content === undefined
    ? `<${tag}${attrs}/>`
    : `<${tag}${attrs}>${content}</${tag}>`;
}

export function point(coordinates: Point2D) {
  return coordinates.map(number).join(' ');
}

export function path(d: string, attributes: Attributes = {}) {
  return svg('path', { d, fill: 'none', ...attributes });
}

export function line(
  start: Point2D,
  end: Point2D,
  attributes: Attributes = {},
) {
  return path(`M${point(start)}L${point(end)}`, attributes);
}

export function rect(
  x: number,
  y: number,
  width: number,
  height: number,
  attributes: Attributes = {},
) {
  return svg('rect', { x, y, width, height, ...attributes });
}

export function label(
  value: string,
  [x, y]: Point2D,
  size: number,
  attributes: Attributes = {},
) {
  return svg(
    'text',
    { x, y, 'font-size': size, ...attributes },
    escapeXml(value),
  );
}

export function fitText(
  value: string,
  size: number,
  width: number,
): Attributes {
  return Array.from(value).length * size * 0.62 > width
    ? { textLength: width, lengthAdjust: 'spacingAndGlyphs' }
    : {};
}

export function selectionAttributes(selection: HouseSelection, name: string) {
  return {
    'data-kind': selection.kind,
    'data-id': selection.id,
    'aria-label': name,
  };
}

export function millimeters(meters: number) {
  return String(Math.round(meters * 1000));
}

export function elevationMark(meters: number) {
  const value = Math.round(meters * 1000);
  return value < 0 ? String(value) : `+${value}`;
}

export type Bounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type Drawing = {
  bounds: Bounds;
  content: string;
};
