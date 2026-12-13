import { bakeSurface, swatches, type Pattern } from './surface-patterns';

self.onmessage = ({ data }: MessageEvent<unknown>) => {
  if (typeof data !== 'string' || !Object.hasOwn(swatches, data)) return;
  const pixels = bakeSurface(data as Pattern);
  self.postMessage(pixels, {
    transfer: [
      pixels.albedo.buffer,
      pixels.normals.buffer,
      pixels.roughness.buffer,
    ],
  });
};
