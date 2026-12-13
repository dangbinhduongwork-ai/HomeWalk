import {
  DoubleSide,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
} from 'three';
import { createTextureLibrary, type PbrTextures } from './textures';

export type Finish =
  | 'paint'
  | 'brick'
  | 'wood'
  | 'tile'
  | 'grip'
  | 'stone'
  | 'concrete';

export const DEFAULT_FINISH_COLORS: Record<Finish, string> = {
  paint: '#f2eade',
  brick: '#b4654a',
  wood: '#bf8859',
  tile: '#d8cec0',
  grip: '#9eaaa5',
  stone: '#f2f0ea',
  concrete: '#929c9c',
};

export function finishFor(name: string | undefined, fallback: Finish): Finish {
  switch (name?.trim().toLowerCase()) {
    case 'paint':
    case 'son':
    case 'thach-cao':
      return 'paint';
    case 'brick':
    case 'gach-tran':
    case 'gach-moc':
      return 'brick';
    case 'wood':
    case 'go':
    case 'mai-tre':
      return 'wood';
    case 'tile':
    case 'gach-men':
      return 'tile';
    case 'gach-chong-truot':
      return 'grip';
    case 'stone':
    case 'da':
    case 'marble':
      return 'stone';
    case 'concrete':
    case 'be-tong':
      return 'concrete';
    default:
      return fallback;
  }
}

function finish(
  color: string,
  maps: PbrTextures | undefined,
  roughness: number,
) {
  // Three multiplies the green roughness channel by the material scalar.
  return { color, roughness: maps ? 1 : roughness, ...maps };
}

export function createMaterials(changed: () => void = () => {}) {
  const textures = createTextureLibrary(changed);
  const colors = DEFAULT_FINISH_COLORS;
  const concrete = finish(colors.concrete, textures?.concrete, 0.85);
  return {
    paint: new MeshStandardMaterial(
      finish(colors.paint, textures?.paint, 0.83),
    ),
    brick: new MeshStandardMaterial(
      finish(colors.brick, textures?.brick, 0.88),
    ),
    wood: new MeshStandardMaterial(finish('#ae774b', textures?.wood, 0.43)),
    oak: new MeshPhysicalMaterial({
      ...finish(colors.wood, textures?.oak, 0.43),
      clearcoat: 0.17,
      clearcoatRoughness: 0.36,
    }),
    tile: new MeshPhysicalMaterial({
      ...finish(colors.tile, textures?.tile, 0.32),
      clearcoat: 0.19,
      clearcoatRoughness: 0.75,
      clearcoatRoughnessMap: textures?.tile.roughnessMap ?? null,
      clearcoatNormalMap: textures?.tile.normalMap ?? null,
    }),
    grip: new MeshStandardMaterial(finish(colors.grip, textures?.grip, 0.82)),
    stone: new MeshPhysicalMaterial({
      ...finish(colors.stone, textures?.stone, 0.23),
      clearcoat: 0.24,
      clearcoatRoughness: 0.18,
    }),
    concrete: new MeshStandardMaterial(concrete),
    slabEdge: new MeshStandardMaterial({
      ...concrete,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    }),
    windowFrame: new MeshStandardMaterial({
      color: 0x31484b,
      roughness: 0.42,
      metalness: 0.45,
    }),
    // A closed, thin solid shows a single tinted front face in either direction.
    railGlass: new MeshPhysicalMaterial({
      color: 0x86c7d5,
      roughness: 0.065,
      ior: 1.52,
      transparent: true,
      opacity: 0.31,
      depthWrite: false,
      clearcoat: 1,
      clearcoatRoughness: 0.07,
    }),
    glassEdge: new MeshStandardMaterial({
      color: 0x4c9793,
      roughness: 0.18,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    }),
    glass: new MeshPhysicalMaterial({
      color: 0xc3e0ea,
      roughness: 0.09,
      ior: 1.52,
      specularIntensity: 1,
      metalness: 0,
      transparent: true,
      opacity: 0.23,
      depthWrite: false,
      side: DoubleSide,
    }),
    fabric: new MeshPhysicalMaterial({
      ...finish('#657d73', textures?.fabric, 0.91),
      sheen: 0.52,
      sheenColor: 0xc8c3b8,
      sheenRoughness: 0.84,
    }),
    linen: new MeshPhysicalMaterial({
      ...finish('#f6f0e4', textures?.fabric, 0.91),
      sheen: 0.38,
      sheenColor: 0xfff5e4,
      sheenRoughness: 0.86,
    }),
    leaves: new MeshStandardMaterial({
      color: 0x54853e,
      vertexColors: true,
      roughness: 0.92,
    }),
    metal: new MeshStandardMaterial({
      color: 0xb9c0c4,
      roughness: 0.28,
      metalness: 0.8,
    }),
    ceramic: new MeshStandardMaterial({
      color: 0xf4f4f1,
      roughness: 0.18,
      metalness: 0.05,
    }),
    screen: new MeshStandardMaterial({
      color: 0x161c22,
      roughness: 0.14,
      metalness: 0.2,
    }),
    skin: new MeshStandardMaterial({
      color: 0xe2b494,
      roughness: 0.68,
    }),
    hair: new MeshStandardMaterial({
      color: 0x26201c,
      roughness: 0.85,
    }),
    pants: new MeshStandardMaterial(finish('#2c3b4d', textures?.fabric, 0.92)),
    shoes: new MeshStandardMaterial({
      color: 0x222222,
      roughness: 0.55,
    }),
    aoCrease: new MeshBasicMaterial({
      color: 0xffffff,
      ...(textures ? { map: textures.aoCrease } : {}),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    textures,
  };
}

export function createFinishMaterial(
  base: MeshStandardMaterial,
  color: string,
): MeshStandardMaterial {
  const tinted = base.clone();
  tinted.color.set(color);
  return tinted;
}

export function disposeMaterials(
  materials: ReturnType<typeof createMaterials>,
): void {
  const { textures, ...entries } = materials;
  for (const material of Object.values(entries)) material.dispose();
  textures?.dispose();
}
