import type { Point2D, SiteStrip } from './house-file';
import { GEOMETRY_TOLERANCE as EPS, wallLength } from './geometry';

export const siteNames = {
  road: 'Mặt đường',
  yard: 'Nền sân',
  ramp: 'Đường dốc',
};
export const siteMaterials = {
  asphalt: { label: 'Nhựa đường', color: '#474c53', surface: 'concrete' },
  concrete: { label: 'Bê tông', color: '#adafa9', surface: 'concrete' },
  tile: { label: 'Gạch sân', color: '#cbb698', surface: 'grip' },
  stone: { label: 'Đá lát', color: '#bfb8ad', surface: 'stone' },
  grass: { label: 'Thảm cỏ', color: '#829e56', surface: 'concrete' },
} as const;

export function stripAxes(strip: SiteStrip) {
  const {
    start: [x, y],
    end: [u, v],
  } = strip;
  const length = wallLength(strip);
  const cos = length > EPS ? (u - x) / length : 1,
    sin = length > EPS ? (v - y) / length : 0;
  return {
    length,
    cos,
    sin,
    world: (along: number, across = 0): Point2D => [
      x + along * cos - across * sin,
      y + along * sin + across * cos,
    ],
    local: ([a, b]: Point2D): Point2D => [
      (a - x) * cos + (b - y) * sin,
      (b - y) * cos - (a - x) * sin,
    ],
  };
}

export function siteOutline(s: SiteStrip): Point2D[] {
  const { world, length } = stripAxes(s),
    r = s.width / 2;
  return [world(0, -r), world(length, -r), world(length, r), world(0, r)];
}

export function siteHeight(s: SiteStrip, p: Point2D) {
  const { local, length } = stripAxes(s);
  const [along, across] = local(p);
  if (
    length <= EPS ||
    along < -EPS ||
    along > length + EPS ||
    Math.abs(across) > s.width / 2 + EPS
  )
    return;
  return (
    s.startHeight +
    (s.endHeight - s.startHeight) * Math.max(0, Math.min(1, along / length))
  );
}

export function siteAt(strips: readonly SiteStrip[], point: Point2D) {
  let hit: { strip: SiteStrip; height: number } | undefined;
  for (const strip of strips) {
    const height = siteHeight(strip, point);
    if (height !== undefined && (!hit || height >= hit.height))
      hit = { strip, height };
  }
  return hit;
}

export function signedMeters(value: number) {
  const mm = Math.round(value * 1000);
  return (
    (mm > 0 ? '+' : '') +
    (mm / 1000 || 0).toLocaleString('vi-VN', { maximumFractionDigits: 3 }) +
    ' m'
  );
}

export function siteCaption(s: SiteStrip) {
  return (
    (s.name ?? siteNames[s.kind]) +
    ' ' +
    signedMeters(s.startHeight) +
    (s.startHeight === s.endHeight ? '' : ' → ' + signedMeters(s.endHeight))
  );
}
