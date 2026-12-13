import type { HouseFile, Point2D } from './house-file';
import { GEOMETRY_TOLERANCE as EPS } from './geometry';
import { siteHeight, stripAxes } from './site';

// Find a continuous approach from the street across a flat foot landing.
// Work in plan coordinates so rotating or translating the entrance keeps the
// camera, walking direction and height controls aligned.
export function streetEntry(house: HouseFile, levelId?: string) {
  if (!house.site?.length) return;
  for (const stair of house.stairs) {
    if (
      !stair.startHeight ||
      (levelId && levelId !== stair.levelId) ||
      (stair.style && stair.style !== 'straight')
    )
      continue;
    const angle = ((stair.rotationDeg % 360) * Math.PI) / 180;
    const along = (d: number): Point2D => [
      stair.position[0] - Math.sin(angle) * d,
      stair.position[1] + Math.cos(angle) * d,
    ];
    const foot = along(-stair.length / 2);
    const top = along(stair.length / 2);
    const sameHeight = house.site.filter(
      (s) =>
        s.levelId === stair.levelId &&
        s.startHeight === stair.startHeight &&
        s.endHeight === stair.startHeight,
    );
    for (const landing of sameHeight) {
      if (landing.kind !== 'yard') continue;
      // The stair can meet the courtyard off centre. Project its axis
      // across the full depth, preserving the lateral offset at the kerb.
      const yard = stripAxes(landing);
      const [along, across] = yard.local(foot);
      if (Math.abs(across) + stair.width / 2 > landing.width / 2 + EPS)
        continue;
      const kerb =
        Math.abs(along - yard.length) <= EPS
          ? yard.world(0, across)
          : Math.abs(along) <= EPS
            ? yard.world(yard.length, across)
            : undefined;
      if (!kerb) continue;
      const dx = kerb[0] - foot[0],
        dy = kerb[1] - foot[1];
      if (
        Math.abs(dx * Math.cos(angle) + dy * Math.sin(angle)) > EPS ||
        dy * Math.cos(angle) - dx * Math.sin(angle) >= 0
      )
        continue;
      for (const road of sameHeight) {
        if (road.kind !== 'road' || siteHeight(road, kerb) === undefined)
          continue;
        const axes = stripAxes(road);
        const cross = axes.local(kerb)[1];
        const delta = axes.local(foot)[1] - cross;
        if (Math.abs(delta) < EPS || cross * delta <= 0) continue;
        const point: Point2D = [
          kerb[0] + (dx * cross) / delta,
          kerb[1] + (dy * cross) / delta,
        ];
        if (siteHeight(road, point) === undefined) continue;
        const porch = house.site.find(
          (s) =>
            s.kind === 'yard' &&
            s.levelId === stair.toLevelId &&
            siteHeight(s, top) === 0,
        );
        return {
          stair,
          road,
          landing,
          porch,
          point,
          foot,
          top,
          yaw: Math.atan2(dx, dy),
        };
      }
    }
  }
}

export type StreetEntry = NonNullable<ReturnType<typeof streetEntry>>;

export function changeStreetHeight(
  house: HouseFile,
  entry: StreetEntry,
  height: number,
  steps = entry.stair.steps,
): HouseFile {
  // Keep objects resting on the lower landing (including the full rail
  // groups) at their previous distance from the surface.
  const attached = house.furniture.filter(
    (item) =>
      item.levelId === entry.landing.levelId &&
      Math.abs((item.elevation ?? 0) - entry.landing.startHeight) < EPS &&
      siteHeight(entry.landing, item.position) !== undefined,
  );
  const groups = new Set(attached.map((item) => item.groupId).filter(Boolean));
  const shift = height - entry.landing.startHeight;
  return {
    ...house,
    furniture: house.furniture.map((item) =>
      item.levelId === entry.landing.levelId &&
      (attached.includes(item) ||
        (groups.has(item.groupId) &&
          siteHeight(entry.landing, item.position) !== undefined))
        ? { ...item, elevation: Math.max(0, (item.elevation ?? 0) + shift) }
        : item,
    ),
    stairs: house.stairs.map((s) =>
      s.id === entry.stair.id ? { ...s, startHeight: height, steps } : s,
    ),
    site: house.site?.map((s) =>
      s.id === entry.road.id || s.id === entry.landing.id
        ? { ...s, startHeight: height, endHeight: height }
        : s,
    ),
  };
}
