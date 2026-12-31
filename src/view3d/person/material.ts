import { DoubleSide, MeshStandardMaterial } from 'three';

// One material draws the whole figure. Each vertex carries its roughness and
// one of these kinds, which selects the fine relief added per pixel.
export const finishes = {
  skin: [0.56, 0],
  lips: [0.4, 0],
  nail: [0.3, 3],
  jersey: [0.88, 1],
  shirt: [0.88, 1],
  woven: [0.8, 2],
  rib: [0.9, 5],
  hair: [0.5, 3],
  scalp: [0.95, 3],
  eye: [0.06, 3],
  leather: [0.62, 4],
  rubber: [0.74, 3],
} as const satisfies Record<string, readonly [number, number]>;
export type Finish = keyof typeof finishes;

const relief = /* glsl */ `
varying vec2 vFinish;
varying vec3 vRest;
float personHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float personNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0.0, 1.0);
  return mix(
    mix(mix(personHash(i), personHash(i + e.yxx), f.x),
        mix(personHash(i + e.xyx), personHash(i + e.yyx), f.x), f.y),
    mix(mix(personHash(i + e.xxy), personHash(i + e.yxy), f.x),
        mix(personHash(i + e.xyy), personHash(i + e.yyy), f.x), f.y), f.z);
}
// Relief in metres. Detail finer than a pixel fades out instead of flickering.
float personRelief(vec3 p, float pixel) {
  float kind = floor(vFinish.y + 0.5);
  float height = 0.0;
  if (kind < 0.5) {
    float pores = personNoise(p * 1100.0) * smoothstep(0.0009, 0.0002, pixel);
    float lines = personNoise(p * vec3(330.0, 620.0, 330.0)) * smoothstep(0.0022, 0.0006, pixel);
    height = 0.00005 * pores + 0.0001 * lines;
  } else if (kind < 1.5) {
    float rows = sin(p.y * 4200.0) * sin((p.x + p.z) * 3600.0 + sin(p.y * 2100.0));
    height = 0.00006 * rows * smoothstep(0.0007, 0.0002, pixel)
      + 0.00035 * personNoise(p * 95.0) * smoothstep(0.006, 0.002, pixel);
  } else if (kind < 2.5) {
    float twill = sin((p.x + p.z + p.y) * 3100.0);
    height = 0.00005 * twill * smoothstep(0.0008, 0.0002, pixel)
      + 0.0004 * personNoise(p * 80.0) * smoothstep(0.006, 0.002, pixel);
  } else if (kind > 4.5) {
    float turn = atan(p.x - 0.088 * sign(p.x), p.z - 0.01);
    height = 0.0005 * abs(sin(turn * 26.0)) * smoothstep(0.0032, 0.0012, pixel);
  } else if (kind > 3.5) {
    height = 0.00015 * personNoise(p * 700.0) * smoothstep(0.0012, 0.0003, pixel);
  }
  return height;
}
`;

export function personMaterial() {
  const material = new MeshStandardMaterial({
    name: 'person',
    vertexColors: true,
    roughness: 1,
    side: DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 finish;
varying vec2 vFinish;
varying vec3 vRest;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vFinish = finish;
vRest = position;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${relief}`)
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = roughness * vFinish.x;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  float pixel = max(length(dFdx(vRest)), length(dFdy(vRest)));
  float height = personRelief(vRest, pixel);
  vec3 across = dFdx(-vViewPosition), along = dFdy(-vViewPosition);
  vec3 r1 = cross(along, normal), r2 = cross(normal, across);
  float det = dot(across, r1) * faceDirection;
  vec3 slope = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
  vec3 bumped = abs(det) * normal - slope;
  if (dot(bumped, bumped) > 0.0) normal = normalize(bumped);
}`,
      );
  };
  material.customProgramCacheKey = () => 'homewalk-person';
  return material;
}
