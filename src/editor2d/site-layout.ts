import type { HouseFile, Point2D, SiteStrip } from '../schema/house-file';
import { wallLength } from '../schema/geometry';
import { planBounds } from './geometry';
import { nextId, furnitureCoord } from './edits';

export type Frontage = {
  side: NonNullable<SiteStrip['frontage']>;
  roadHeight: number;
  yardHeight: number;
  roadWidth: number;
  roadLength: number;
  rampLength: number;
  yardDepth: number;
  yardWidth: number;
  markings: boolean;
  yardFinish: SiteStrip['finish'];
};
export function frontageSettings(house: HouseFile, levelId: string): Frontage {
  const group = house.site?.filter((s) => s.frontage && s.levelId === levelId);
  const road = group?.find((s) => s.kind === 'road'),
    ramp = group?.find((s) => s.kind === 'ramp'),
    yard = group?.find((s) => s.kind === 'yard');
  const bounds = planBounds(house, levelId, false, false);
  const span =
    road?.frontage === 'left' || road?.frontage === 'right'
      ? bounds?.height
      : bounds?.width;
  return {
    side: road?.frontage ?? 'top',
    roadHeight: road?.startHeight ?? 0.6,
    yardHeight: yard?.startHeight ?? 0,
    roadWidth: road?.width ?? 5,
    roadLength: road ? wallLength(road) : Math.max(16, (span ?? 6) + 8),
    rampLength: ramp ? wallLength(ramp) : 4,
    yardDepth: yard ? wallLength(yard) : 1,
    yardWidth: yard?.width ?? span ?? 6,
    markings: road?.markings ?? true,
    yardFinish: yard?.finish ?? 'tile',
  };
}

// The outward direction is relative to the plan. Keep the three pieces flush
// even for a translated house or an entrance on the side.
export function setFrontage(
  house: HouseFile,
  levelId: string,
  p: Frontage,
): HouseFile {
  const { left, top, width, height } = planBounds(
    house,
    levelId,
    false,
    false,
  ) ?? { left: 0, top: 0, width: 0, height: 0 };
  const [dx, dy] = {
    top: [0, -1],
    bottom: [0, 1],
    left: [-1, 0],
    right: [1, 0],
  }[p.side] as Point2D;
  const yard = house.site?.find(
    (s) => s.levelId === levelId && s.kind === 'yard' && s.frontage === p.side,
  );
  const [anchorX, anchorY] = yard?.start ?? [
    left + width / 2 + (dx * width) / 2,
    top + height / 2 + (dy * height) / 2,
  ];
  const at = (away: number, across = 0): Point2D => [
    furnitureCoord(anchorX + dx * away - dy * across),
    furnitureCoord(anchorY + dy * away + dx * across),
  ];
  const edge = p.yardDepth + p.rampLength,
    axis = edge + p.roadWidth / 2;
  const site = (house.site ?? []).filter(
    (s) => !(s.levelId === levelId && s.frontage),
  );
  function add(
    kind: SiteStrip['kind'],
    start: Point2D,
    end: Point2D,
    width: number,
    startHeight: number,
    endHeight: number,
    finish: SiteStrip['finish'],
  ) {
    site.push({
      id: nextId(site, 'mat-' + kind),
      levelId,
      kind,
      frontage: p.side,
      start,
      end,
      width,
      startHeight,
      endHeight,
      finish,
      ...(kind === 'road' ? { markings: p.markings } : {}),
    });
  }
  add(
    'road',
    at(axis, -p.roadLength / 2),
    at(axis, p.roadLength / 2),
    p.roadWidth,
    p.roadHeight,
    p.roadHeight,
    'asphalt',
  );
  add(
    'yard',
    at(0),
    at(p.yardDepth),
    p.yardWidth,
    p.yardHeight,
    p.yardHeight,
    p.yardFinish,
  );
  add(
    'ramp',
    at(p.yardDepth),
    at(edge),
    p.yardWidth,
    p.yardHeight,
    p.roadHeight,
    'concrete',
  );
  return { ...house, site };
}

export function makeStrip(
  house: HouseFile,
  levelId: string,
  kind: SiteStrip['kind'],
  start: Point2D,
  end: Point2D,
): SiteStrip {
  const road = kind === 'road',
    yard = kind === 'yard';
  return {
    id: nextId(house.site ?? [], 'mat-' + kind),
    levelId,
    kind,
    start,
    end,
    width: road ? 5 : 3,
    startHeight: road ? 0.6 : 0,
    endHeight: yard ? 0 : 0.6,
    finish: road ? 'asphalt' : yard ? 'tile' : 'concrete',
    ...(road ? { markings: true } : {}),
  };
}
export function shiftStrip(
  house: HouseFile,
  strip: SiteStrip,
  delta: Point2D,
): HouseFile {
  const shift = ([x, y]: Point2D): Point2D => [
    furnitureCoord(x + delta[0]),
    furnitureCoord(y + delta[1]),
  ];
  return {
    ...house,
    site: house.site?.map((s) =>
      s.id === strip.id ||
      (strip.frontage && s.frontage && s.levelId === strip.levelId)
        ? { ...s, start: shift(s.start), end: shift(s.end) }
        : s,
    ),
  };
}
