import { Group, Mesh, PlaneGeometry } from 'three';
import type { Material } from 'three';
import { joinBoxes } from './meshes';
import { projectOntoWall } from '../schema/plan-geometry';
import { GEOMETRY_TOLERANCE, wallLength } from '../schema/geometry';
import type { Wall } from '../schema/house-file';
import { wallPanels } from '../schema/wall-panels';
import type { WallPanel } from '../schema/wall-panels';

const VERTICAL_WIDTH = 0.22;
const HORIZONTAL_HEIGHT = 0.16;
const SURFACE_OFFSET = 0.003;

function addAoStrip(
  strips: PlaneGeometry[],
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
  rotateZ: number,
): void {
  if (width <= GEOMETRY_TOLERANCE || height <= GEOMETRY_TOLERANCE) return;
  const geom = new PlaneGeometry(width, height);
  if (rotateZ !== 0) geom.rotateZ(rotateZ);
  strips.push(geom.translate(x, y, z));
}

type Joint = { offset: number; side: number; halfWidth: number };

export function wallJunctionOffsets(
  wall: Wall,
  levelWalls: readonly Wall[],
): Joint[] {
  const length = wallLength(wall);
  if (length <= GEOMETRY_TOLERANCE) return [];
  const joints: Joint[] = [];
  const dx = (wall.end[0] - wall.start[0]) / length;
  const dy = (wall.end[1] - wall.start[1]) / length;
  for (const other of levelWalls) {
    if (
      other.material === 'glass-railing' ||
      other.id === wall.id ||
      other.levelId !== wall.levelId
    )
      continue;
    const reach = (wall.thickness + other.thickness) / 2 + 0.01;
    const add = (offset: number, point: Wall['start']) => {
      const side =
        dx * (point[1] - wall.start[1]) - dy * (point[0] - wall.start[0]);
      if (Math.abs(side) <= wall.thickness / 2) return;
      if (
        joints.some(
          (j) =>
            j.side === Math.sign(side) && Math.abs(j.offset - offset) < 0.001,
        )
      )
        return;
      joints.push({
        offset,
        side: Math.sign(side),
        halfWidth: other.thickness / 2,
      });
    };
    // Darken only the side into which the connecting wall extends.
    for (const [point, far] of [
      [other.start, other.end],
      [other.end, other.start],
    ] as const) {
      const { offset, distance } = projectOntoWall(point, wall);
      if (distance <= reach) add(offset, far);
    }
    for (const [point, offset] of [
      [wall.start, 0],
      [wall.end, length],
    ] as const) {
      if (projectOntoWall(point, other).distance <= reach) {
        add(offset, other.start);
        add(offset, other.end);
      }
    }
  }
  return joints;
}

export function createWallAoGroup(
  wall: Wall,
  length: number,
  height: number,
  cuts: readonly WallPanel[],
  junctions: readonly Joint[],
  aoMaterial: Material,
  hasCeiling = true,
): Group {
  const group = new Group();
  const strips: PlaneGeometry[] = [];
  const faceZ = wall.thickness / 2 + SURFACE_OFFSET;
  const panels = wallPanels(length, height, cuts);

  // Horizontal wall-floor and wall-ceiling ambient occlusion creases
  for (const { left, right, low, high } of panels) {
    const panelWidth = right - left;
    const panelHeight = high - low;
    if (panelWidth <= 0.05 || panelHeight <= 0.1) continue;
    const midX = (left + right) / 2;
    const stripH = Math.min(HORIZONTAL_HEIGHT, panelHeight * 0.4);
    for (const z of [-faceZ, faceZ]) {
      if (low <= GEOMETRY_TOLERANCE) {
        // PlaneGeometry rotated +90 deg puts u=0 (dark seam) at the bottom (-y)
        addAoStrip(
          strips,
          stripH,
          panelWidth,
          midX,
          low + stripH / 2,
          z,
          Math.PI / 2,
        );
      }
      if (hasCeiling && height - high <= GEOMETRY_TOLERANCE) {
        // PlaneGeometry rotated -90 deg puts u=0 (dark seam) at the top (+y)
        addAoStrip(
          strips,
          stripH,
          panelWidth,
          midX,
          high - stripH / 2,
          z,
          -Math.PI / 2,
        );
      }
    }
  }

  // Vertical wall-wall corner/junction ambient occlusion creases
  for (const { offset, side, halfWidth } of junctions) {
    // Clip strips to wall panels so the shadow never crosses an opening.
    for (const { left, right, low, high } of panels) {
      const start = offset + halfWidth,
        end = offset - halfWidth;
      if (start >= left && start < right) {
        const w = Math.min(VERTICAL_WIDTH, right - start);
        addAoStrip(
          strips,
          w,
          high - low,
          start + w / 2,
          (low + high) / 2,
          side * faceZ,
          0,
        );
      }
      if (end > left && end <= right) {
        const w = Math.min(VERTICAL_WIDTH, end - left);
        addAoStrip(
          strips,
          w,
          high - low,
          end - w / 2,
          (low + high) / 2,
          side * faceZ,
          Math.PI,
        );
      }
    }
  }

  if (strips.length) {
    const mesh = new Mesh(joinBoxes(strips), aoMaterial);
    mesh.raycast = () => {};
    group.add(mesh);
  }
  return group;
}
