import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  SphereGeometry,
} from 'three';
import type { Material } from 'three';
import { cabinetry, cylinder } from './cabinetry';
import { utilityMesh } from './utility-meshes';
import { plant } from './vegetation';
import { landingRail } from './turned-wood';
import { levelGlassRail } from './glass-rail';
import { normalizeFurnitureKind, sofaSeats } from '../schema/furniture';
import type { FurnitureItem } from '../schema/house-file';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { box, joinBoxes, mesh, scaleBoxUVs } from './meshes';
import type { createMaterials } from './materials';

type Materials = ReturnType<typeof createMaterials>;

function buildPerson(
  [w, d, h]: [number, number, number],
  materials: Materials,
  shirtMaterial?: Material,
): Group {
  const group = new Group();
  const s = h / 1.65;
  const sx = w / 0.48;
  const sz = d / 0.32;
  const shirt = shirtMaterial ?? materials.fabric;

  // Base disc (y = 0)
  const base = new CylinderGeometry(
    0.2 * sx,
    0.2 * sx,
    0.014 * s,
    20,
  ).translate(0, 0.007 * s, 0);
  group.add(mesh(base, materials.concrete, false));

  // Shoes (y = 0.014 .. 0.08 * s)
  const shoes = joinBoxes([
    box(0.095 * sx, 0.066 * s, 0.22 * sz, -0.09 * sx, 0.047 * s, 0.03 * sz),
    box(0.095 * sx, 0.066 * s, 0.22 * sz, 0.09 * sx, 0.047 * s, 0.03 * sz),
  ]);
  group.add(mesh(shoes, materials.shoes));

  // Legs + hips (y = 0.08 .. 0.85 * s)
  const legs = joinBoxes([
    box(0.115 * sx, 0.72 * s, 0.13 * sz, -0.09 * sx, 0.44 * s, 0),
    box(0.115 * sx, 0.72 * s, 0.13 * sz, 0.09 * sx, 0.44 * s, 0),
    box(0.3 * sx, 0.14 * s, 0.18 * sz, 0, 0.8 * s, 0),
  ]);
  group.add(mesh(legs, materials.pants));

  // Torso & upper sleeves (y = 0.85 .. 1.38 * s)
  const torso = joinBoxes([
    box(0.36 * sx, 0.51 * s, 0.2 * sz, 0, 1.12 * s, 0),
    box(0.085 * sx, 0.28 * s, 0.1 * sz, -0.225 * sx, 1.21 * s, 0),
    box(0.085 * sx, 0.28 * s, 0.1 * sz, 0.225 * sx, 1.21 * s, 0),
  ]);
  group.add(mesh(torso, shirt));

  // Forearms, hands & neck
  const skinParts: BoxGeometry[] = [
    box(0.072 * sx, 0.27 * s, 0.082 * sz, -0.225 * sx, 0.94 * s, 0.015 * sz),
    box(0.072 * sx, 0.27 * s, 0.082 * sz, 0.225 * sx, 0.94 * s, 0.015 * sz),
    box(0.09 * sx, 0.08 * s, 0.09 * sz, 0, 1.41 * s, 0),
  ];
  group.add(mesh(joinBoxes(skinParts), materials.skin));

  // Head + hair crown flush at exact y = h
  const headRadius = 0.102 * s;
  const headCenterY = h - headRadius - 0.018 * s;
  const head = new SphereGeometry(headRadius, 18, 14);
  head.scale(0.92, 1.05, 0.98);
  head.translate(0, headCenterY, 0.01 * sz);
  group.add(mesh(head, materials.skin));

  const hairRadius = 0.106 * s;
  const hair = new SphereGeometry(
    hairRadius,
    18,
    10,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.58,
  );
  hair.scale(0.94, 1, 1.02);
  hair.translate(0, h - hairRadius, -0.005 * sz);
  group.add(mesh(hair, materials.hair));

  return group;
}

// Rounded upholstery catches broad highlights along its edges. Preserve
// metre UVs on each face, even when the user changes the furniture size.
function cushion(
  compact: boolean,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  radius = 0.052,
) {
  const width = Math.max(w, 0.001),
    height = Math.max(h, 0.001),
    depth = Math.max(d, 0.001);
  const geom = new RoundedBoxGeometry(
    width,
    height,
    depth,
    compact ? 2 : 3,
    Math.min(radius, width * 0.46, height * 0.46, depth * 0.46),
  );
  return scaleBoxUVs(geom, width, height, depth, x, y, z).translate(x, y, z);
}

function buildSofa(
  compact: boolean,
  seats: number | undefined,
  [w, d, h]: [number, number, number],
  materials: Materials,
  custom?: Material,
): Group {
  const group = new Group();
  const upholstery = custom ?? materials.fabric;
  const armW = Math.min(0.17, w * 0.11);
  const backD = Math.min(0.21, d * 0.26);
  const inside = w - 2 * armW;
  const parts = [
    cushion(compact, w, h * 0.26, d, 0, h * 0.21, 0, 0.035),
    cushion(
      compact,
      w,
      h * 0.64,
      backD * 0.48,
      0,
      h * 0.62,
      -d / 2 + backD * 0.24,
    ),
  ];
  for (const side of [-1, 1])
    parts.push(
      cushion(
        compact,
        armW,
        h * 0.59,
        d,
        (side * (w - armW)) / 2,
        h * 0.375,
        0,
      ),
    );
  const count = sofaSeats(w, seats);
  const step = inside / count;
  for (let i = 0; i < count; i++) {
    const x = (i + 0.5 - count / 2) * step;
    parts.push(
      cushion(
        compact,
        step * 0.987,
        h * 0.19,
        d - backD,
        x,
        h * 0.435,
        backD / 2,
      ),
      cushion(
        compact,
        step * 0.988,
        h * 0.53,
        backD * 0.78,
        x,
        h * 0.735,
        -d / 2 + backD * 0.83,
        0.075,
      ),
    );
  }
  group.add(mesh(joinBoxes(parts), upholstery));
  group.add(
    mesh(box(w * 0.92, h * 0.09, d * 0.87, 0, h * 0.045, 0), materials.wood),
  );
  return group;
}

function buildBed(
  compact: boolean,
  [w, d, h]: [number, number, number],
  materials: Materials,
  custom?: Material,
): Group {
  const group = new Group();
  const frameH = Math.min(0.32, h * 0.36);
  const frame = joinBoxes([
    box(w, frameH, d, 0, frameH / 2, 0),
    box(w, h, 0.08, 0, h / 2, -d / 2 + 0.04),
  ]);
  group.add(mesh(frame, materials.wood));

  const mattressH = Math.min(0.24, h * 0.28);
  const mattress = cushion(
    compact,
    w - 0.08,
    mattressH,
    d - 0.14,
    0,
    frameH + mattressH / 2,
    0.04,
  );
  group.add(mesh(mattress, materials.linen));

  const blanket = cushion(
    compact,
    w - 0.06,
    mattressH * 0.35,
    d * 0.56,
    0,
    frameH + mattressH + 0.015,
    d * 0.18,
  );
  group.add(mesh(blanket, custom ?? materials.fabric));

  const pillowW = Math.min(0.62, (w - 0.24) / 2);
  const pillows = joinBoxes([
    cushion(
      compact,
      pillowW,
      0.1,
      0.38,
      -w / 4,
      frameH + mattressH + 0.05,
      -d / 2 + 0.32,
    ),
    cushion(
      compact,
      pillowW,
      0.1,
      0.38,
      w / 4,
      frameH + mattressH + 0.05,
      -d / 2 + 0.32,
    ),
  ]);
  group.add(mesh(pillows, materials.linen));
  return group;
}

function buildDiningTable(
  pairs: number,
  [w, d, h]: [number, number, number],
  materials: Materials,
  custom?: Material,
): Group {
  const group = new Group();
  const wood = custom ?? materials.wood;
  const topT = 0.05;
  const legT = 0.06;
  const table = joinBoxes([
    box(w, topT, d, 0, h - topT / 2, 0),
    box(legT, h - topT, legT, -w / 2 + 0.08, (h - topT) / 2, -d / 2 + 0.08),
    box(legT, h - topT, legT, w / 2 - 0.08, (h - topT) / 2, -d / 2 + 0.08),
    box(legT, h - topT, legT, -w / 2 + 0.08, (h - topT) / 2, d / 2 - 0.08),
    box(legT, h - topT, legT, w / 2 - 0.08, (h - topT) / 2, d / 2 - 0.08),
  ]);
  group.add(mesh(table, wood));

  // Pairs of chairs tucked along the two long sides
  const chairH = Math.min(0.45, h * 0.6);
  const backH = Math.min(0.86, h * 1.12);
  const chairs: BoxGeometry[] = [];
  for (let i = 0; i < pairs; i++) {
    const x = w * ((i + 0.5) / pairs - 0.5);
    for (const side of [-1, 1]) {
      const cz = side * (d / 2 + 0.14);
      chairs.push(
        box(0.4, 0.04, 0.38, x, chairH, cz),
        box(
          0.4,
          backH - chairH,
          0.04,
          x,
          (backH + chairH) / 2,
          cz + side * 0.17,
        ),
        box(0.04, chairH, 0.04, x - 0.16, chairH / 2, cz - 0.15),
        box(0.04, chairH, 0.04, x + 0.16, chairH / 2, cz - 0.15),
        box(0.04, chairH, 0.04, x - 0.16, chairH / 2, cz + 0.15),
        box(0.04, chairH, 0.04, x + 0.16, chairH / 2, cz + 0.15),
      );
    }
  }
  group.add(mesh(joinBoxes(chairs), materials.fabric));
  return group;
}

function buildDesk(
  [w, d, h]: [number, number, number],
  materials: Materials,
  custom?: Material,
): Group {
  const group = new Group();
  const desk = joinBoxes([
    box(w, 0.045, d, 0, h - 0.0225, 0),
    box(0.05, h - 0.045, d - 0.04, -w / 2 + 0.04, (h - 0.045) / 2, 0),
    box(0.05, h - 0.045, d - 0.04, w / 2 - 0.04, (h - 0.045) / 2, 0),
    box(w - 0.1, h * 0.4, 0.03, 0, h * 0.72, -d / 2 + 0.04),
  ]);
  group.add(mesh(desk, custom ?? materials.wood));
  const chair = joinBoxes([
    box(0.42, 0.05, 0.42, 0, 0.45, d / 2 + 0.15),
    box(0.4, 0.36, 0.05, 0, 0.65, d / 2 + 0.34),
    box(0.06, 0.43, 0.06, 0, 0.215, d / 2 + 0.15),
  ]);
  group.add(mesh(chair, materials.fabric));
  return group;
}

function buildToilet(
  [w, d, h]: [number, number, number],
  materials: Materials,
  custom?: Material,
): Group {
  const group = new Group();
  const ceramic = custom ?? materials.ceramic;
  const tankH = h;
  const bowlH = h * 0.52;
  const parts = [
    box(w * 0.92, tankH, d * 0.3, 0, tankH / 2, -d / 2 + d * 0.15),
    box(w * 0.72, bowlH * 0.75, d * 0.46, 0, bowlH * 0.38, d * 0.1),
  ];
  group.add(mesh(joinBoxes(parts), ceramic));
  const bowl = new CylinderGeometry(
    w * 0.44,
    w * 0.32,
    bowlH * 0.3,
    18,
  ).translate(0, bowlH * 0.85, d * 0.15);
  group.add(mesh(bowl, ceramic));
  return group;
}

function buildTvStand(
  [w, d, h]: [number, number, number],
  materials: Materials,
  custom?: Material,
): Group {
  const group = new Group();
  const consoleH = Math.min(0.45, h * 0.42);
  const parts = [
    box(w, consoleH * 0.94, d * 0.93, 0, consoleH * 0.53, -d * 0.035),
  ];
  for (let i = 0; i < 3; i++) {
    parts.push(
      box(
        w * 0.33,
        consoleH * 0.91,
        d * 0.07,
        (w * (i - 1)) / 3,
        consoleH * 0.53,
        d * 0.465,
      ),
    );
  }
  group.add(mesh(joinBoxes(parts), custom ?? materials.wood));
  group.add(
    mesh(
      joinBoxes([
        box(w * 0.9, consoleH * 0.067, d * 0.86, 0, consoleH * 0.0335, 0),
        box(
          w * 0.995,
          consoleH * 0.93,
          d * 0.008,
          0,
          consoleH * 0.53,
          d * 0.431,
        ),
        box(
          w * 0.27,
          consoleH * 0.03,
          d * 0.45,
          0,
          consoleH * 1.015,
          -d * 0.12,
        ),
      ]),
      materials.windowFrame,
    ),
  );

  const tvH = Math.max(0.35, h - consoleH - 0.08);
  const tvW = Math.min(w * 0.86, tvH * 1.78);
  const tv = box(tvW, tvH, 0.04, 0, consoleH + 0.08 + tvH / 2, -d * 0.15);
  group.add(mesh(tv, materials.screen));
  const neck = box(0.18, 0.08, 0.08, 0, consoleH + 0.04, -d * 0.15);
  group.add(mesh(neck, materials.metal));
  return group;
}

export function furnitureMesh(
  item: FurnitureItem,
  materials: Materials,
  customMaterial?: Material,
  compact = false,
): Group {
  const size = item.size;
  switch (item.kind.trim().toLowerCase()) {
    case 'glass-railing': {
      const group = new Group();
      const rail = levelGlassRail(
        ...size,
        customMaterial ?? materials.windowFrame,
        materials,
      );
      if (rail) group.add(rail);
      return group;
    }
    case 'wood-railing': {
      const group = new Group();
      group.add(landingRail(...size, customMaterial ?? materials.wood));
      return group;
    }
    case 'person':
      return buildPerson(size, materials, customMaterial);
    case 'sofa':
      return buildSofa(compact, item.sections, size, materials, customMaterial);
    case 'bed':
      return buildBed(compact, size, materials, customMaterial);
    case 'dining-table':
      return buildDiningTable(
        item.sections ?? 2,
        size,
        materials,
        customMaterial,
      );
    case 'tree':
    case 'shrub':
    case 'planter': {
      const group = plant(
        normalizeFurnitureKind(item.kind),
        customMaterial ?? materials.leaves,
        materials.wood,
        materials.ceramic,
        9,
        compact,
        materials.decor,
      );
      group.scale.set(size[0], size[2], size[1]);
      return group;
    }
    case 'cylinder':
    case 'round-block': {
      const group = new Group();
      group.add(
        mesh(
          normalizeFurnitureKind(item.kind) === 'cylinder'
            ? cylinder(size)
            : cushion(compact, size[0], size[2], size[1], 0, size[2] / 2, 0),
          customMaterial ?? materials.wood,
        ),
      );
      return group;
    }
    case 'wardrobe':
    case 'shelf':
    case 'wall-cabinet':
    case 'base-cabinet':
    case 'fridge':
    case 'hood':
    case 'cooktop':
    case 'island':
    case 'kitchen-counter':
      return cabinetry(item, materials, customMaterial ?? materials.wood);
    case 'desk':
      return buildDesk(size, materials, customMaterial);
    case 'washer':
    case 'drying-rack':
    case 'vanity':
    case 'shower':
      return utilityMesh(item, materials, customMaterial ?? materials.metal);
    case 'toilet':
      return buildToilet(size, materials, customMaterial);
    case 'tv-stand':
      return buildTvStand(size, materials, customMaterial);
    default: {
      const group = new Group();
      group.add(
        mesh(
          box(size[0], size[2], size[1], 0, size[2] / 2, 0),
          customMaterial ?? materials.wood,
        ),
      );
      return group;
    }
  }
}

export function disposeFurnitureMesh(group: Group): void {
  group.traverse((object) => {
    if (object instanceof Mesh) object.geometry.dispose();
  });
}
