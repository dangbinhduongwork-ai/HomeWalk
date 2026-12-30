import {
  Color,
  Float32BufferAttribute,
  PlaneGeometry,
  MeshStandardMaterial,
  CylinderGeometry,
  Group,
  TorusGeometry,
  type Material,
  type BoxGeometry,
} from 'three';
import { normalizeFurnitureKind } from '../schema/furniture';
import type { FurnitureItem } from '../schema/house-file';
import type { createMaterials } from './materials';
import { shelfObjects } from './living-details';
import { box, joinBoxes, mesh } from './meshes';

type Materials = ReturnType<typeof createMaterials>;

export function cabinetry(item: FurnitureItem, m: Materials, finish: Material) {
  const group = new Group();
  const [w, d, h] = item.size;
  const kind = normalizeFurnitureKind(item.kind);
  const unit = Math.min(1, w / 0.35, d / 0.22, h / 0.35);
  const front = d / 2,
    gap = 0.004 * unit;
  const boxes = new Map<Material, BoxGeometry[]>();
  function part(
    mat: Material,
    width: number,
    height: number,
    depth: number,
    x: number,
    y: number,
    z: number,
  ) {
    if (Math.min(width, height, depth) <= 0) return;
    const list = boxes.get(mat) ?? [];
    list.push(box(width, height, depth, x, y, z));
    boxes.set(mat, list);
  }
  function handle(x: number, y: number, span: number, vertical = false) {
    if (item.handles === 'none') return;
    const r = 0.014 * unit,
      l = item.handles === 'knob' ? r * 2 : Math.min(0.25 * unit, span * 0.64);
    part(
      m.metal,
      vertical ? r : l,
      vertical ? l : r,
      0.025 * unit,
      x,
      y,
      front + 0.0125 * unit,
    );
  }
  function cabinet() {
    const top = [
      'kitchen-counter',
      'base-cabinet',
      'island',
      'cooktop',
    ].includes(kind);
    const thick = top ? (item.topThickness ?? Math.min(0.04, h * 0.06)) : 0;
    const plinth = ['wall-cabinet', 'shelf'].includes(kind)
      ? 0
      : Math.min(0.09, h * 0.12, h - thick) * 0.9;
    const bh = h - thick - plinth,
      center = plinth + bh / 2;
    const panel = Math.min(0.02 * unit, bh / 6);
    const open = kind === 'shelf' || item.front === 'open';
    const drawers = item.front === 'drawers';
    const count =
      item.sections ??
      (kind === 'shelf'
        ? 4
        : drawers
          ? 3
          : Math.max(1, Math.min(8, Math.round(w / 0.5))));
    part(m.windowFrame, w * 0.94, plinth, d * 0.83, 0, plinth / 2, 0);
    if (open) {
      part(finish, w, bh, panel, 0, center, -front + panel / 2);
      for (const side of [-1, 1])
        part(
          finish,
          panel,
          bh,
          d - panel,
          (side * (w - panel)) / 2,
          center,
          panel / 2,
        );
      const board = Math.min(panel, (bh / (count + 1)) * 0.5);
      if (kind === 'shelf') {
        const decor = shelfObjects(w, d, bh, count, panel, board, m.decor);
        if (decor) group.add(decor);
        // Darken the back of each compartment just under the next board.
        const lining = [],
          step = (bh - board) / count;
        const tint =
          finish instanceof MeshStandardMaterial
            ? finish.color
            : new Color(0x96633f);
        for (let i = 0; i < count; i++) {
          const g = new PlaneGeometry(w - 2 * panel, step - board, 8, 5);
          const uv = g.getAttribute('uv');
          const c = new Float32BufferAttribute(
            new Float32Array(uv.count * 3),
            3,
          );
          for (let j = 0; j < uv.count; j++) {
            const u = uv.getX(j),
              v = uv.getY(j);
            const ao =
              (0.36 + 0.34 * Math.sin(Math.PI * Math.pow(v, 0.7))) *
              (1 - 0.5 * Math.pow(Math.abs(2 * u - 1), 8));
            c.setXYZ(j, tint.r * ao, tint.g * ao, tint.b * ao);
            uv.setXY(j, u * w, v * (step - board) + i * step);
          }
          g.setAttribute('color', c);
          lining.push(
            g.translate(
              0,
              board / 2 + step * (i + 0.5),
              -front + panel + 0.001,
            ),
          );
        }
        group.add(mesh(joinBoxes(lining), m.shelfWood));
      }
      for (let i = 0; i <= count; i++)
        part(
          finish,
          w - 2 * panel,
          board,
          d - panel,
          0,
          plinth + board / 2 + ((bh - board) * i) / count,
          panel / 2,
        );
    } else {
      part(finish, w, bh, d - panel, 0, center, -panel / 2);
      if (kind === 'cooktop') {
        part(
          m.screen,
          w * 0.94,
          bh * 0.96,
          panel,
          0,
          center,
          front - panel / 2,
        );
        part(
          m.metal,
          w * 0.93,
          bh * 0.17,
          panel / 3,
          0,
          plinth + bh * 0.88,
          front + panel / 6,
        );
        part(
          m.windowFrame,
          w * 0.76,
          bh * 0.46,
          panel / 4,
          0,
          plinth + bh * 0.4,
          front + panel / 8,
        );
        handle(0, plinth + bh * 0.72, w);
      } else {
        const cw = drawers ? w : w / count,
          ch = drawers ? bh / count : bh;
        for (let i = 0; i < count; i++) {
          const x = drawers ? 0 : -w / 2 + (i + 0.5) * cw,
            y = drawers ? plinth + (i + 0.5) * ch : center;
          part(finish, cw - gap, ch - gap, panel, x, y, front - panel / 2);
          handle(
            x,
            y + ch * (kind === 'wall-cabinet' ? -0.38 : drawers ? 0.12 : 0.36),
            cw,
          );
        }
      }
    }
    if (!top) return;
    const stone = m[item.topFinish ?? 'stone'];
    const surface = (width: number, depth: number, x: number, z: number) =>
      part(stone, width, thick, depth, x, h - thick / 2, z);
    if (kind === 'kitchen-counter') {
      const sw = Math.min(w * 0.74, 0.64),
        sd = Math.min(d * 0.62, 0.43);
      const sx = w > 1.5 ? -w * 0.22 : 0;
      const left = (w - sw) / 2 + sx,
        right = (w - sw) / 2 - sx;
      surface(left, d, (left - w) / 2, 0);
      surface(right, d, (w - right) / 2, 0);
      for (const sign of [-1, 1]) {
        surface(sw, (d - sd) / 2, sx, (sign * (sd + d)) / 4);
        part(m.metal, sw + gap * 5, gap * 2, gap * 5, sx, h, (sign * sd) / 2);
        part(m.metal, gap * 5, gap * 2, sd, sx + (sign * sw) / 2, h, 0);
      }
      part(m.windowFrame, sw, thick * 0.2, sd, sx, h - thick * 0.89, 0);
      const radius = Math.min(0.105 * unit, sd * 0.29);
      const y = h + radius * 1.45,
        z = -sd / 2 - 0.03 * unit;
      part(m.metal, 0.028 * unit, y - h, 0.028 * unit, sx, (h + y) / 2, z);
      group.add(
        mesh(
          new TorusGeometry(radius, 0.014 * unit, 10, 24, Math.PI)
            .rotateY(Math.PI / 2)
            .translate(sx, y, z + radius),
          m.metal,
        ),
      );
    } else {
      surface(w, d, 0, 0);
      if (kind === 'cooktop') {
        part(m.screen, w * 0.88, 0.012 * unit, d * 0.8, 0, h + 0.006 * unit, 0);
        for (const a of [-1, 1])
          for (const b of [-1, 1]) {
            const radius = Math.min(w * 0.15, d * 0.16) * (a === b ? 1 : 0.76);
            group.add(
              mesh(
                new TorusGeometry(radius, 0.0025 * unit, 6, 32)
                  .rotateX(Math.PI / 2)
                  .translate(w * 0.21 * a, h + 0.013 * unit, d * 0.18 * b),
                m.metal,
              ),
            );
          }
      }
    }
  }
  if (kind === 'fridge') {
    const t = 0.045 * unit;
    part(m.windowFrame, w, h, d - t, 0, h / 2, -t / 2);
    for (const [low, high] of [
      [0.03, 0.33],
      [0.33, 1],
    ] as const) {
      part(
        finish,
        w - gap,
        (high - low) * h - gap,
        t,
        0,
        ((high + low) * h) / 2,
        front - t / 2,
      );
      handle(-w * 0.39, ((low + high) * h) / 2, h * (high - low), true);
    }
    part(
      m.screen,
      w * 0.23,
      h * 0.085,
      gap,
      0.19 * w,
      h * 0.8,
      front + gap / 2,
    );
  } else if (kind === 'hood') {
    part(finish, w, h * 0.14, d, 0, h * 0.07, 0);
    part(finish, w * 0.48, h * 0.86, d * 0.57, 0, h * 0.57, -d * 0.215);
    for (let i = -3; i <= 3; i++)
      part(m.windowFrame, w * 0.78, gap, d * 0.05, 0, -gap / 2, i * d * 0.108);
  } else cabinet();
  for (const [mat, list] of boxes) group.add(mesh(joinBoxes(list), mat));
  return group;
}

export function cylinder([w, d, h]: FurnitureItem['size']) {
  return new CylinderGeometry(0.5, 0.5, h, 40)
    .scale(w, 1, d)
    .translate(0, h / 2, 0);
}
