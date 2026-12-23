import {
  Box2,
  Box3,
  Matrix4,
  PerspectiveCamera,
  Vector3,
  Vector4,
  type Camera,
} from 'three';
import type { HouseFile } from '../../schema/house-file';
import { solidPanels } from './occlusion';
import { buildPortalGrid, type Cell, type Passage } from './portal-grid';

const epsilon = 1e-6;
const screen = new Box2();
screen.min.set(-1, -1);
screen.max.set(1, 1);

// Project onto the screen, including edges crossing the eye plane. Merely
// ignoring corners behind the camera would crop doors close to the viewer.
function boxProjection() {
  const corners = Array.from({ length: 8 }, () => new Vector4());
  function include(rect: Box2, x: number, y: number, w: number) {
    x /= w;
    y /= w;
    rect.min.x = Math.min(rect.min.x, x);
    rect.min.y = Math.min(rect.min.y, y);
    rect.max.x = Math.max(rect.max.x, x);
    rect.max.y = Math.max(rect.max.y, y);
  }
  return (box: Box3, projection: Matrix4, rect: Box2) => {
    rect.makeEmpty();
    const { min, max } = box;
    let count = 0;
    for (let i = 0; i < 8; i++) {
      const v = corners[i]!.set(
        i & 1 ? max.x : min.x,
        i & 2 ? max.y : min.y,
        i & 4 ? max.z : min.z,
        1,
      ).applyMatrix4(projection);
      if (v.w < epsilon) continue;
      include(rect, v.x, v.y, v.w);
      count++;
    }
    if (!count) return;
    if (count < 8)
      for (let i = 0; i < 8; i++) {
        const a = corners[i]!;
        if (a.w >= epsilon) continue;
        for (let bit = 1; bit <= 4; bit *= 2) {
          const b = corners[i ^ bit]!;
          if (b.w < epsilon) continue;
          const t = (epsilon - a.w) / (b.w - a.w);
          include(rect, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, epsilon);
        }
      }
    rect.expandByScalar(0.003);
  };
}

export function createPortalView(house: HouseFile, walls = solidPanels(house)) {
  const cells = buildPortalGrid(house, walls) ?? [];
  if (!cells.length) return;
  const project = boxProjection(),
    projection = new Matrix4(),
    eye = new Vector3();
  const queue: Cell[] = [],
    rect = new Box2();
  const exits: { passage: Passage; window: Box2 }[] = [];
  let exitCount = 0;
  function visit(p: Passage) {
    if (p.next) {
      if (p.next.window.isEmpty()) queue.push(p.next);
      p.next.window.union(rect);
    } else {
      const exit = (exits[exitCount++] ??= { passage: p, window: new Box2() });
      exit.passage = p;
      exit.window.copy(rect);
    }
  }
  function update(camera: Camera) {
    for (const cell of queue) cell.window.makeEmpty();
    queue.length = exitCount = 0;
    if (!(camera instanceof PerspectiveCamera)) return;
    eye.setFromMatrixPosition(camera.matrixWorld);
    const first = cells.find((cell) => cell.bounds.containsPoint(eye));
    if (!first) return;
    projection.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    const m = camera.projectionMatrix.elements;
    const reach = camera.near * Math.hypot(1, 1 / m[0], 1 / m[5]);
    first.window.copy(screen);
    queue.push(first);
    // A straight ray only moves away from the eye along each axis. Visiting
    // by grid distance lets us union every incoming window before expanding it.
    for (let i = 0; i < queue.length; i++) {
      const cell = queue[i]!;
      for (const p of cell.passages) {
        const { axis, sign, face, open } = p;
        const distance = sign * (face.min[axis] - eye[axis]);
        if (distance < 0 || (distance === 0 && sign < 0 && p.next)) continue;
        // At the near clip plane the wall itself may be clipped.
        if (distance <= reach) {
          rect.copy(cell.window);
          visit(p);
          continue;
        }
        for (const gap of open) {
          project(gap, projection, rect);
          rect.intersect(cell.window);
          if (!rect.isEmpty()) visit(p);
        }
      }
    }
  }
  function visible(box: Box3) {
    if (!queue.length || queue[0]!.bounds.intersectsBox(box)) return true;
    project(box, projection, rect);
    if (rect.isEmpty()) return false;
    for (const cell of queue) {
      if (cell.window.intersectsBox(rect) && cell.bounds.intersectsBox(box))
        return true;
    }
    for (let i = 0; i < exitCount; i++) {
      const {
        passage: { face, axis, sign },
        window,
      } = exits[i]!;
      if (!window.intersectsBox(rect)) continue;
      const plane = face.min[axis];
      if (
        sign > 0 ? box.max[axis] >= plane - 0.01 : box.min[axis] <= plane + 0.01
      )
        return true;
    }
    return false;
  }
  return { update, visible };
}
