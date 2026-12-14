import { bakeSurface, swatches, type Pattern } from './surface-patterns';

self.onmessage = ({
  data,
}: MessageEvent<{ kind: Pattern; compact: boolean }>) => {
  if (!Object.hasOwn(swatches, data.kind)) return;
  const size = swatches[data.kind].size;
  const pixels = bakeSurface(
    data.kind,
    data.compact ? Math.min(256, size) : size,
  );
  self.postMessage(pixels, {
    transfer: [
      pixels.albedo.buffer,
      pixels.normals.buffer,
      pixels.roughness.buffer,
    ],
  });
};
