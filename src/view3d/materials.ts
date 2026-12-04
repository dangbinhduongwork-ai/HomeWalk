import { DoubleSide, MeshStandardMaterial } from 'three';

export type Finish = 'paint' | 'wood' | 'tile' | 'concrete';

export function finishFor(name: string | undefined, fallback: Finish): Finish {
  switch (name?.trim().toLowerCase()) {
    case 'paint':
    case 'son':
    case 'thach-cao':
      return 'paint';
    case 'wood':
    case 'go':
      return 'wood';
    case 'tile':
    case 'gach-men':
    case 'gach-chong-truot':
      return 'tile';
    case 'concrete':
    case 'be-tong':
      return 'concrete';
    default:
      return fallback;
  }
}

export function createMaterials() {
  return {
    paint: new MeshStandardMaterial({ color: 0xece0ce, roughness: 0.85 }),
    wood: new MeshStandardMaterial({ color: 0x9a603a, roughness: 0.62 }),
    tile: new MeshStandardMaterial({ color: 0x99b8ae, roughness: 0.48 }),
    concrete: new MeshStandardMaterial({ color: 0x929c9c, roughness: 0.92 }),
    slabEdge: new MeshStandardMaterial({
      color: 0x929c9c,
      roughness: 0.92,
      // Prefer the room finish where a room polygon extends to the centerline.
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    }),
    windowFrame: new MeshStandardMaterial({
      color: 0x31484b,
      roughness: 0.55,
      metalness: 0.25,
    }),
    glass: new MeshStandardMaterial({
      color: 0x88bbd1,
      roughness: 0.18,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      side: DoubleSide,
    }),
  };
}
