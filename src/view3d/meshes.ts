import {
  BoxGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  Vector2,
} from 'three';
import type { BufferGeometry, Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SLIDER_OFFSET } from '../schema/geometry';
import type { Opening, Point2D, Stair } from '../schema/house-file';
import { surfacePieces } from '../schema/surfaces';
import { stairGeometryData } from '../schema/model-geometry';
import type { createMaterials } from './materials';
import { doorLeafDimensions, openingFrameRail } from '../schema/wall-panels';

export function mesh(
  geometry: BufferGeometry,
  material: Material | Material[],
  shadows = true,
) {
  const result = new Mesh(geometry, material);
  result.castShadow = shadows;
  result.receiveShadow = shadows;
  return result;
}

export function scaleBoxUVs(
  geometry: BoxGeometry,
  width: number,
  height: number,
  depth: number,
  centerX = width / 2,
  centerY = height / 2,
  centerZ = depth / 2,
): BoxGeometry {
  const uv = geometry.getAttribute('uv');
  if (!uv) return geometry;
  // Keep a common phase in wall space across all panels around an opening.
  // Both indexed boxes and rounded non-indexed boxes have six face blocks.
  const stride = uv.count / 6;
  const left = centerX - width / 2,
    low = centerY - height / 2,
    front = centerZ - depth / 2;
  const offsets: readonly [number, number][] = [
    [-front - depth, low],
    [front, low],
    [left, -front - depth],
    [left, front],
    [left, low],
    [-left - width, low],
  ];
  const faceScales: readonly [number, number][] = [
    [depth, height],
    [depth, height],
    [width, depth],
    [width, depth],
    [width, height],
    [width, height],
  ];
  for (let face = 0; face < 6; face++) {
    const scale = faceScales[face];
    if (!scale) continue;
    const [du, dv] = offsets[face]!;
    for (let vertex = 0; vertex < stride; vertex++) {
      const index = face * stride + vertex;
      uv.setXY(
        index,
        du + uv.getX(index) * scale[0],
        dv + uv.getY(index) * scale[1],
      );
    }
  }
  uv.needsUpdate = true;
  return geometry;
}

export function box(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z = 0,
  phaseX = 0,
) {
  return scaleBoxUVs(
    new BoxGeometry(width, height, depth),
    width,
    height,
    depth,
    x + phaseX,
    y,
    z,
  ).translate(x, y, z);
}

export function joinBoxes(boxes: BufferGeometry[]): BufferGeometry {
  if (boxes.length === 1 && boxes[0]) return boxes[0];
  const merged = mergeGeometries(boxes);
  for (const geometry of boxes) geometry.dispose();
  return merged;
}

export function stairMesh(
  stair: Stair,
  rise: number,
  material: Material,
): Mesh | undefined {
  const data = stairGeometryData(stair, rise);
  if (data.spiral) {
    const parts: BufferGeometry[] = [];
    const pole = new CylinderGeometry(
      data.spiral.poleRadius,
      data.spiral.poleRadius,
      data.spiral.poleHeight,
      16,
    ).translate(0, data.spiral.poleHeight / 2, 0);
    if (pole.index) {
      parts.push(pole.toNonIndexed());
      pole.dispose();
    } else {
      parts.push(pole);
    }

    for (const wedge of data.spiral.wedges) {
      const shape = new Shape();
      const { innerRadius, outerRadius, startAngle, endAngle, bottom, top } =
        wedge;
      shape.moveTo(
        Math.cos(startAngle) * innerRadius,
        -Math.sin(startAngle) * innerRadius,
      );
      shape.lineTo(
        Math.cos(startAngle) * outerRadius,
        -Math.sin(startAngle) * outerRadius,
      );
      shape.absarc(0, 0, outerRadius, -startAngle, -endAngle, true);
      shape.lineTo(
        Math.cos(endAngle) * innerRadius,
        -Math.sin(endAngle) * innerRadius,
      );
      shape.absarc(0, 0, innerRadius, -endAngle, -startAngle, false);
      const tread = new ExtrudeGeometry(shape, {
        depth: top - bottom,
        bevelEnabled: false,
        steps: 1,
      })
        .rotateX(-Math.PI / 2)
        .translate(0, bottom, 0);
      if (tread.index) {
        parts.push(tread.toNonIndexed());
        tread.dispose();
      } else {
        parts.push(tread);
      }
    }
    return mesh(joinBoxes(parts), material);
  }

  if (data.boxes.length) {
    const boxes = data.boxes.map(({ width, height, depth, x, z }) => {
      const thickness = stair.treadThickness
        ? Math.min(stair.treadThickness, height)
        : height + (rise > 0 ? (stair.startHeight ?? 0) : 0);
      return box(width, thickness, depth, x, height - thickness / 2, z);
    });
    return mesh(joinBoxes(boxes), material);
  }
  return undefined;
}

export function openingMesh(
  type: Opening['type'],
  width: number,
  height: number,
  thickness: number,
  materials: ReturnType<typeof createMaterials>,
  swing = 0,
  style?: Opening['doorStyle'],
  travel = 0,
): Group {
  const group = new Group();
  const rail = openingFrameRail(width, height);
  const frameDepth = Math.min(thickness, 0.18);
  const middleWidth = width - 2 * rail;
  const jamb = (width - rail) / 2;
  const head = height - rail / 2;
  // Rotate the board geometry too, so the grain runs along each jamb.
  const upright = (x: number) =>
    box(height, rail, frameDepth, height / 2, 0)
      .rotateZ(Math.PI / 2)
      .translate(x, 0, 0);
  const frame = [
    upright(-jamb),
    upright(jamb),
    box(middleWidth, rail, frameDepth, 0, head),
  ];
  const window = type === 'window';
  if (window) {
    frame.push(box(middleWidth, rail, frameDepth, 0, rail / 2));
    const glass = mesh(
      new PlaneGeometry(middleWidth, height - 2 * rail),
      materials.glass,
      false,
    );
    glass.position.y = height / 2;
    group.add(glass);
  }
  group.add(
    mesh(
      joinBoxes(frame),
      window || travel ? materials.windowFrame : materials.wood,
    ),
  );
  if (travel) {
    addSlidingGlass(group, width, height, thickness, rail, travel, materials);
  } else if (!window && swing) {
    const spec = doorLeafDimensions(width, height);
    const leaf = timberDoor(spec, materials, style === 'solid');
    leaf.position.set(spec.hingeX, spec.bottom, (swing * thickness) / 2);
    leaf.rotation.y = (-swing * Math.PI) / 2;
    group.add(leaf);
  }
  return group;
}

// A top-hung panel clears the entire opening without a swinging leaf
// or a raised track across the landing. Local +Z is the track side.
function addSlidingGlass(
  group: Group,
  w: number,
  h: number,
  thickness: number,
  rail: number,
  travel: number,
  materials: ReturnType<typeof createMaterials>,
) {
  const panel = new Group();
  panel.name = 'sliding-panel';
  const depth = Math.min(0.048, rail);
  const gap = Math.min(0.012, h * 0.025);
  const height = h - gap;
  const mid = (w - rail) / 2;
  const clear = w - 2 * rail;
  const z = thickness / 2 + SLIDER_OFFSET;
  const railLength = w + Math.abs(travel);
  group.add(
    mesh(
      box(railLength, rail * 1.35, depth * 1.6, travel / 2, h - rail * 0.5, z),
      materials.windowFrame,
    ),
  );
  panel.position.set(0, gap, z);
  const band = Math.min(1.08, height * 0.46);
  const glass = mesh(
    new PlaneGeometry(clear, height - 2 * rail),
    materials.glass,
    false,
  );
  glass.position.y = height / 2;
  panel.add(glass);
  panel.add(
    mesh(
      joinBoxes([
        box(rail, height, depth, -mid, height / 2),
        box(rail, height, depth, mid, height / 2),
        box(clear, rail, depth, 0, rail / 2),
        box(clear, rail, depth, 0, height - rail / 2),
        box(clear, rail * 0.65, depth * 0.8, 0, band),
      ]),
      materials.windowFrame,
    ),
  );
  const latch = -Math.sign(travel) * mid;
  const pullHeight = Math.min(0.42, height * 0.24);
  panel.add(
    mesh(
      joinBoxes([
        box(rail * 0.51, pullHeight, depth * 0.52, latch, band, depth * 1.46),
        ...[-1, 1].map((side) =>
          box(
            rail * 0.4,
            rail * 0.48,
            depth,
            latch,
            band + side * pullHeight * 0.4,
            depth,
          ),
        ),
        box(rail * 0.52, pullHeight, depth * 0.1, latch, band, -depth * 0.51),
      ]),
      materials.wood,
    ),
  );
  // The scene caches static shadows. The moving leaf must not leave
  // its closed silhouette across the threshold once it has opened.
  for (const part of panel.children) part.castShadow = false;
  group.add(panel);
}

// A timber leaf with either a solid privacy panel or divided glazing.
function timberDoor(
  { width: w, height: h, depth: d }: ReturnType<typeof doorLeafDimensions>,
  materials: ReturnType<typeof createMaterials>,
  solid: boolean,
) {
  const leaf = new Group();
  leaf.name = 'door-leaf';
  const stile = Math.min(0.105, w * 0.14);
  const head = Math.min(0.11, h * 0.07);
  const clear = w - 2 * stile,
    mid = h * 0.42;
  const bottom = head * 1.5;
  const panelHeight = mid - bottom - head / 2;
  const glassHeight = h - mid - head * 1.5;
  const glassY = h - head - glassHeight / 2;
  const side = (x: number) =>
    box(h, stile, d, h / 2, 0)
      .rotateZ(Math.PI / 2)
      .translate(x, 0, 0);
  leaf.add(
    mesh(
      joinBoxes([
        side(stile / 2),
        side(w - stile / 2),
        box(clear, head, d, w / 2, h - head / 2),
        box(clear, head, d, w / 2, mid),
        box(clear, bottom, d, w / 2, bottom / 2),
        box(clear, panelHeight, d * 0.58, w / 2, bottom + panelHeight / 2),
        box(
          clear * 0.87,
          panelHeight * 0.86,
          d * 0.88,
          w / 2,
          bottom + panelHeight / 2,
        ),
        box(stile * 0.38, glassHeight, d * 0.72, w / 2, glassY),
        box(clear, head * 0.34, d * 0.68, w / 2, glassY + glassHeight * 0.16),
      ]),
      materials.wood,
    ),
  );
  const pane = solid
    ? mesh(box(clear, glassHeight, d * 0.84, 0, 0), materials.wood)
    : mesh(new PlaneGeometry(clear, glassHeight), materials.glass, false);
  pane.position.set(w / 2, glassY, 0);
  leaf.add(pane);
  const latch = w - stile / 2;
  const handleY = Math.min(1, h * 0.47);
  const hardware: BufferGeometry[] = [];
  for (const face of [-1, 1]) {
    hardware.push(
      box(
        stile * 0.46,
        head * 1.6,
        d * 0.1,
        latch,
        handleY - head * 0.36,
        face * d * 0.55,
      ),
      box(stile * 0.2, head * 0.2, d, latch, handleY, face * d),
      box(
        stile * 1.32,
        head * 0.19,
        d * 0.45,
        latch - stile * 0.54,
        handleY,
        face * d * 1.5,
      ),
    );
  }
  for (const y of [0.1, 0.5, 0.9])
    hardware.push(
      new CylinderGeometry(d * 0.32, d * 0.32, head, 12).translate(0, y * h, 0),
    );
  leaf.add(mesh(joinBoxes(hardware), materials.metal));
  return leaf;
}

export function horizontalGeometry(
  outline: Point2D[],
  cutouts: Point2D[][],
  depth: number,
  ceiling: boolean,
  origin: Point2D = [0, 0],
): BufferGeometry | undefined {
  const pieces = surfacePieces(outline, cutouts);
  if (!pieces.length) return undefined;

  const shapes = pieces.map(
    (piece) =>
      new Shape(piece.map(([x, z]) => new Vector2(x, ceiling ? z : -z))),
  );
  const geometry =
    depth > 0
      ? new ExtrudeGeometry(shapes, {
          depth,
          bevelEnabled: false,
          steps: 1,
        }).translate(0, 0, -depth)
      : new ShapeGeometry(shapes);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      uv.getX(i) + origin[0],
      uv.getY(i) + (ceiling ? origin[1] : -origin[1]),
    );
  }
  return geometry.rotateX(ceiling ? Math.PI / 2 : -Math.PI / 2);
}

export function disposeGeometry(root: Group): void {
  root.traverse((object) => {
    if (object instanceof Mesh) object.geometry.dispose();
  });
  root.removeFromParent();
}
