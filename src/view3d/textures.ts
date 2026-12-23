import { bakeGpuSurfaces } from './gpu-surfaces';
import {
  type Texture,
  type WebGLRenderer,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  RGFormat,
  SRGBColorSpace,
} from 'three';
import {
  bakeSurface,
  swatches,
  type Pattern,
  type Pixels,
} from './surface-patterns';

export type PbrTextures = {
  map: Texture;
  normalMap: Texture;
  roughnessMap: Texture;
};

export type TextureLibrary = Record<Pattern, PbrTextures> & {
  aoCrease: DataTexture;
  dispose: () => void;
};

export function surfaceTextures(
  kind: Pattern,
  size: number = swatches[kind].size,
) {
  const { width, height } = swatches[kind];
  // Keep storage and format stable while the worker builds the final pixels.
  const layer = (initial: number[], srgb = false) => {
    const data = new Uint8Array(size * size * initial.length);
    const stride = initial.length;
    for (let i = 0; i < stride; i++) data[i] = initial[i]!;
    for (let n = stride; n < data.length; n *= 2) data.copyWithin(n, 0, n);
    const texture = new DataTexture(
      data,
      size,
      size,
      stride === 2 ? RGFormat : RGBAFormat,
    );
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(1 / width, 1 / height);
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.anisotropy = 4;
    if (srgb) texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  };
  return {
    map: layer([235, 235, 235, 255], true),
    normalMap: layer([128, 128, 255, 255]),
    roughnessMap: layer([0, 170]),
  };
}

export function applySurface(
  maps: ReturnType<typeof surfaceTextures>,
  pixels: Pixels,
) {
  const copy = (map: DataTexture, data: Uint8Array) => {
    const target = map.image.data;
    if (!(target instanceof Uint8Array) || target.length !== data.length)
      throw new Error('Invalid material layer');
    target.set(data);
    map.needsUpdate = true;
  };
  copy(maps.map, pixels.albedo);
  copy(maps.normalMap, pixels.normals);
  copy(maps.roughnessMap, pixels.roughness);
}

function creaseTexture() {
  const data = new Uint8Array(128 * 4);
  for (let i = 0; i < 128; i++)
    data.set(
      [44, 33, 23, Math.round(110 * Math.exp(-i / 31) * (1 - i / 128))],
      i * 4,
    );
  const texture = new DataTexture(data, 128, 1);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createTextureLibrary(
  changed: () => void,
  compact = false,
  renderer?: WebGLRenderer,
): TextureLibrary | undefined {
  if (typeof document === 'undefined') return undefined;
  const kinds: Pattern[] = [
    'paint',
    'tile',
    'fabric',
    'wood',
    'oak',
    'grip',
    'ground',
    'brick',
    'stone',
    'concrete',
  ];
  const size = (kind: Pattern) =>
    compact ? Math.min(256, swatches[kind].size) : swatches[kind].size;
  const gpu = renderer && bakeGpuSurfaces(renderer, size);
  const cpu = new Map<Pattern, ReturnType<typeof surfaceTextures>>();
  const layers = {} as Record<Pattern, PbrTextures>;
  for (const kind of kinds) {
    const maps = gpu?.maps.get(kind);
    if (maps) layers[kind] = maps;
    else {
      const data = surfaceTextures(kind, size(kind));
      cpu.set(kind, data);
      layers[kind] = data;
    }
  }
  const pending = new Set(cpu.keys());
  const aoCrease = creaseTexture();
  let worker: Worker | undefined;
  let timer: number | undefined;
  function receive(data: Pixels) {
    if (!pending.delete(data.kind)) return;
    applySurface(cpu.get(data.kind)!, data);
    if (!pending.size) worker?.terminate();
    changed();
  }
  function fallback() {
    worker?.terminate();
    // Some static hosts block worker scripts. Yield between swatches.
    const next = () => {
      const kind = pending.values().next().value;
      if (!kind) return;
      receive(bakeSurface(kind, size(kind)));
      if (pending.size) timer = window.setTimeout(next, 0);
    };
    timer = window.setTimeout(next, 0);
  }
  try {
    worker = new Worker(new URL('./texture-worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<Pixels>) => receive(event.data);
    worker.onerror = fallback;
    for (const kind of pending) worker.postMessage({ kind, compact });
  } catch {
    fallback();
  }
  return {
    ...layers,
    aoCrease,
    dispose() {
      pending.clear();
      window.clearTimeout(timer);
      worker?.terminate();
      aoCrease.dispose();
      gpu?.dispose();
      for (const maps of cpu.values())
        for (const layer of Object.values(maps)) layer.dispose();
    },
  };
}
