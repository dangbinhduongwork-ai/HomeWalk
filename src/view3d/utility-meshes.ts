import {
  CylinderGeometry,
  Group,
  LatheGeometry,
  TorusGeometry,
  Vector2,
  type Material,
  type BufferGeometry,
} from 'three';
import type { FurnitureItem } from '../schema/house-file';
import { furniturePreset } from '../schema/furniture';
import type { createMaterials } from './materials';
import { box, joinBoxes, mesh } from './meshes';

type Materials = ReturnType<typeof createMaterials>;

// Draw in metres at the catalogue size with the front facing +Z.
// Scale the whole assembly so edits preserve the proportions of its parts.
export function utilityMesh(
  item: FurnitureItem,
  m: Materials,
  finish: Material,
) {
  const group = new Group();
  const kind = item.kind.trim().toLowerCase();
  const [w, d, h] = furniturePreset(kind).size;
  group.scale.set(item.size[0] / w, item.size[2] / h, item.size[1] / d);
  const parts = new Map<Material, BufferGeometry[]>();
  function add(mat: Material, geometry: BufferGeometry) {
    const batch = parts.get(mat) ?? [];
    batch.push(geometry);
    parts.set(mat, batch);
  }
  function panel(mat: Material, ...dims: Parameters<typeof box>) {
    add(mat, box(...dims));
  }
  function rod(
    mat: Material,
    r: number,
    length: number,
    x: number,
    y: number,
    z: number,
    axis: 'x' | 'y' | 'z' = 'y',
  ) {
    const g = new CylinderGeometry(r, r, length, r > 0.045 ? 40 : 12);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    add(mat, g.translate(x, y, z));
  }
  if (kind === 'washer') {
    // Feet, enamel casing, detergent drawer, dial and recessed drum.
    for (const x of [-0.25, 0.25])
      for (const z of [-0.26, 0.24]) rod(m.shoes, 0.029, 0.034, x, 0.017, z);
    panel(finish, w, 0.846, 0.6, 0, 0.457, -0.04);
    panel(m.windowFrame, 0.617, 0.009, 0.002, 0, 0.712, 0.261);
    panel(m.metal, 0.194, 0.092, 0.009, -0.195, 0.79, 0.265);
    panel(m.windowFrame, 0.139, 0.013, 0.005, -0.195, 0.769, 0.271);
    panel(m.screen, 0.205, 0.082, 0.012, 0.183, 0.79, 0.268);
    for (const x of [0.128, 0.156, 0.202, 0.23])
      panel(m.linen, 0.014, 0.027, 0.003, x, 0.79, 0.275);
    rod(m.metal, 0.049, 0.034, -0.012, 0.79, 0.28, 'z');
    panel(m.screen, 0.005, 0.016, 0.002, -0.012, 0.82, 0.298);
    rod(m.screen, 0.236, 0.045, 0, 0.412, 0.283, 'z');
    add(
      m.metal,
      new TorusGeometry(0.218, 0.019, 10, 52).translate(0, 0.412, 0.32),
    );
    rod(m.windowFrame, 0.186, 0.014, 0, 0.412, 0.312, 'z');
    add(
      m.screen,
      new TorusGeometry(0.15, 0.022, 10, 48).translate(0, 0.412, 0.313),
    );
    rod(m.glass, 0.176, 0.008, 0, 0.412, 0.334, 'z');
    panel(m.metal, 0.088, 0.006, 0.003, 0.21, 0.135, 0.262);
  } else if (kind === 'drying-rack') {
    // A free-standing rack, its telescoping end rails and folded textiles.
    for (const sign of [-1, 1]) {
      const x = sign * (w / 2 - 0.028);
      panel(finish, 0.046, 0.05, d, x, 0.062, 0);
      for (const z of [-0.27, 0.27]) rod(m.shoes, 0.027, 0.04, x, 0.02, z);
      rod(finish, 0.019, h - 0.093, x, (h - 0.093) / 2 + 0.078, 0);
      rod(m.metal, 0.026, 0.81, x, 0.49, 0);
      rod(finish, 0.017, 0.6, x, h - 0.025, 0, 'z');
      rod(finish, 0.016, 0.52, x, 0.39, 0, 'z');
    }
    for (const z of [-0.261, 0, 0.261])
      rod(m.metal, 0.014, w, 0, h - 0.014, z, 'x');
    for (const z of [-0.225, 0.225]) rod(finish, 0.014, w, 0, 0.39, z, 'x');
    const towel = (
      x: number,
      z: number,
      width: number,
      drop: number,
      cloth: Material,
      border: Material,
    ) => {
      const top = h - 0.014;
      rod(cloth, 0.02, width, x, top - 0.006, z, 'x');
      for (const sign of [-1, 1]) {
        const length = drop + (sign < 0 ? -0.09 : 0);
        const front = z + sign * 0.017;
        panel(cloth, width, length, 0.008, x, top - 0.006 - length / 2, front);
        for (const y of [0.048, 0.071])
          panel(border, width, 0.009, 0.011, x, top - length + y, front);
      }
    };
    towel(-0.62, -0.261, 0.46, 0.85, m.linen, m.fabric);
    towel(-0.13, 0, 0.39, 0.63, m.fabric, m.linen);
    towel(0.47, -0.261, 0.61, 1.02, m.pants, m.linen);
    towel(0.19, 0.261, 0.45, 0.48, m.linen, m.pants);
  } else if (kind === 'vanity') {
    // Floating vanity with a vessel sink, mixer and framed mirror.
    panel(finish, w - 0.03, 0.51, d - 0.04, 0, 0.423, -0.018);
    for (const y of [0.303, 0.551]) {
      panel(finish, w - 0.04, 0.237, 0.019, 0, y, 0.241);
      panel(m.windowFrame, 0.285, 0.015, 0.018, 0, y + 0.06, 0.259);
    }
    panel(m.stone, w, 0.042, d, 0, 0.701, 0);
    const bowl = new LatheGeometry(
      [
        [0, 0],
        [0.165, 0],
        [0.197, 0.12],
        [0.196, 0.143],
        [0.181, 0.143],
        [0.16, 0.04],
        [0, 0.025],
      ].map(([x, y]) => new Vector2(x, y)),
      48,
    );
    add(m.ceramic, bowl.scale(1.46, 1, 1).translate(0, 0.722, 0.036));
    rod(m.metal, 0.027, 0.009, 0, 0.752, 0.036);
    rod(m.metal, 0.018, 0.241, 0, 0.842, -0.2);
    rod(m.metal, 0.016, 0.204, 0, 0.954, -0.107, 'z');
    panel(m.windowFrame, 0.82, 0.87, 0.03, 0, h - 0.435, -d / 2 + 0.015);
    panel(m.metal, 0.792, 0.843, 0.01, 0, h - 0.435, -d / 2 + 0.035);
    panel(m.glass, 0.792, 0.843, 0.004, 0, h - 0.435, -d / 2 + 0.043);
  } else if (kind === 'shower') {
    // Wall-mounted mixer and overhead rain shower.
    rod(finish, 0.014, 1.26, 0, 1.61, -0.232);
    for (const y of [1.04, 2.07])
      rod(m.windowFrame, 0.03, 0.058, 0, y, -0.261, 'z');
    rod(finish, 0.031, 0.345, 0, 1, -0.215, 'x');
    for (const x of [-0.136, 0.136])
      rod(m.windowFrame, 0.033, 0.043, x, 1, -0.215, 'x');
    rod(finish, 0.014, 0.38, 0, h - 0.014, -0.056, 'z');
    rod(finish, 0.018, 0.095, 0, h - 0.055, 0.125);
    rod(finish, 0.157, 0.029, 0, h - 0.11, 0.125);
    rod(m.windowFrame, 0.145, 0.005, 0, h - 0.127, 0.125);
    for (let i = 0; i < 12; i++) {
      const theta = (i * Math.PI) / 6;
      rod(
        m.metal,
        0.006,
        0.01,
        0.11 * Math.cos(theta),
        h - 0.13,
        0.125 + 0.11 * Math.sin(theta),
      );
    }
    panel(finish, 0.44, 0.026, 0.14, 0, 0.89, -0.212);
  }
  for (const [mat, geometry] of parts)
    group.add(mesh(joinBoxes(geometry), mat, mat !== m.glass));
  return group;
}
