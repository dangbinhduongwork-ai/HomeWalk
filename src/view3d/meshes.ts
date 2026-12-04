import {
  BoxGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  ShapeUtils,
  Vector2,
} from 'three';
import type { BufferGeometry, Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Opening, Point2D } from '../schema/house-file';
import { subtractFootprint } from './geometry';
import type { createMaterials } from './materials';
import { openingFrameRail } from './wall-panels';

export function mesh(
  geometry: BufferGeometry,
  material: Material,
  shadows = true,
) {
  const result = new Mesh(geometry, material);
  result.castShadow = shadows;
  result.receiveShadow = shadows;
  return result;
}

export function box(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z = 0,
) {
  return new BoxGeometry(width, height, depth).translate(x, y, z);
}

export function joinBoxes(boxes: BoxGeometry[]): BufferGeometry {
  if (boxes.length === 1 && boxes[0]) return boxes[0];
  const merged = mergeGeometries(boxes);
  for (const geometry of boxes) geometry.dispose();
  return merged;
}

export function openingMesh(
  type: Opening['type'],
  width: number,
  height: number,
  thickness: number,
  materials: ReturnType<typeof createMaterials>,
): Group {
  const group = new Group();
  const rail = openingFrameRail(width, height);
  const frameDepth = Math.min(thickness, 0.18);
  const middleWidth = width - 2 * rail;
  const jamb = (width - rail) / 2;
  const head = height - rail / 2;
  const frame = [
    box(rail, height, frameDepth, -jamb, height / 2),
    box(rail, height, frameDepth, jamb, height / 2),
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
    mesh(joinBoxes(frame), window ? materials.windowFrame : materials.wood),
  );
  return group;
}

export function horizontalGeometry(
  outline: Point2D[],
  cutouts: Point2D[][],
  depth: number,
  ceiling: boolean,
): BufferGeometry | undefined {
  const contour = outline.slice(0, -1);
  let pieces = [contour];
  if (cutouts.length) {
    // A concave room is triangulated first so each clipped piece stays convex.
    const triangles = ShapeUtils.triangulateShape(
      contour.map(([x, z]) => new Vector2(x, z)),
      [],
    );
    pieces = triangles.map((triangle) =>
      triangle.flatMap((index) => {
        const point = contour[index];
        return point ? [point] : [];
      }),
    );
    for (const cutout of cutouts) {
      pieces = pieces.flatMap((piece) => subtractFootprint(piece, cutout));
    }
  }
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
  return geometry.rotateX(ceiling ? Math.PI / 2 : -Math.PI / 2);
}

export function disposeGeometry(root: Group): void {
  root.traverse((object) => {
    if (object instanceof Mesh) object.geometry.dispose();
  });
  root.removeFromParent();
}
