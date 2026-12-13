import type { HouseFile } from './house-file';
export type Landscape = NonNullable<HouseFile['meta']['landscape']>;
export const defaultLandscape: Landscape = {
  lawn: true,
  trees: 12,
  sunAzimuth: 145,
  sunElevation: 36,
};

export function landscapeOptions(meta: HouseFile['meta']): Landscape {
  return (
    meta.landscape ??
    (meta.groundColor ? { ...defaultLandscape, lawn: false } : defaultLandscape)
  );
}

export function sunlight(meta: HouseFile['meta']): [number, number, number] {
  const options = meta.landscape ?? defaultLandscape;
  const azimuth =
    (((meta.northAngleDeg % 360) + options.sunAzimuth) * Math.PI) / 180;
  const elevation = (options.sunElevation * Math.PI) / 180;
  return [
    Math.cos(elevation) * Math.cos(azimuth),
    Math.sin(elevation),
    Math.cos(elevation) * Math.sin(azimuth),
  ];
}
