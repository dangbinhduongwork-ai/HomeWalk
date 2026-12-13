import {
  CylinderGeometry,
  Matrix4,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { GEOMETRY_TOLERANCE as EPS } from '../schema/geometry';
import type { createMaterials } from './materials';
import { box, joinBoxes, mesh } from './meshes';

export type Hardware = Pick<
  ReturnType<typeof createMaterials>,
  'railGlass' | 'glassEdge' | 'metal'
>;

// A run is one flight or one side of a landing. Keep the tread centres
// for the clamps, but span several treads with a single pane of glass.
function* runs(path: Vector3[]) {
  let start = 0;
  for (let i = 1; i < path.length - 1; i++) {
    const a = path[i - 1]!,
      b = path[i]!,
      c = path[i + 1]!;
    const u = b.clone().sub(a),
      v = c.clone().sub(b);
    const flatBefore = Math.abs(u.y) < EPS,
      flatAfter = Math.abs(v.y) < EPS;
    if (
      Math.abs(u.x * v.z - v.x * u.z) > EPS ||
      u.x * v.x + u.z * v.z <= 0 ||
      flatBefore !== flatAfter
    ) {
      yield path.slice(start, i + 1);
      start = i;
    }
  }
  if (path.length > start + 1) yield path.slice(start);
}

export function glassRail(
  paths: Vector3[][],
  height: number,
  depth: number,
  frame: Material,
  materials: Hardware,
) {
  const trim: BufferGeometry[] = [],
    panes: BufferGeometry[] = [],
    edges: BufferGeometry[] = [],
    steel: BufferGeometry[] = [];
  const scale = Math.min(1, height / 0.6, depth / 0.053);
  const cap = 0.037 * scale,
    thickness = 0.016 * scale;
  const mounted = new Set<Vector3>();
  for (const path of paths)
    for (const run of runs(path)) {
      const a = run[0]!,
        b = run.at(-1)!;
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length <= EPS) continue;
      const slope = (b.y - a.y) / length;
      const sloping = Math.abs(slope) > EPS;
      const angle = -Math.atan2(dz, dx);
      // Shear along the run before rotating it into place. Panel joints
      // remain plumb even when the handrail climbs or reverses direction.
      const shear = new Matrix4().makeShear(slope, 0, 0, 0, 0, 0);
      const place = (part: BufferGeometry) =>
        part.rotateY(angle).translate(a.x, a.y, a.z);
      const strip = (
        x: number,
        w: number,
        bottom: number,
        top: number,
        d: number,
      ) =>
        place(
          box(w, top - bottom, d, x, (top + bottom) / 2).applyMatrix4(shear),
        );
      trim.push(strip(length / 2, length, height - cap, height, 0.053 * scale));
      steel.push(
        strip(
          length / 2,
          length,
          height - cap - 0.004 * scale,
          height - cap,
          0.038 * scale,
        ),
      );
      const bottom = (sloping ? 0.113 : 0.052) * scale;
      const count = Math.min(128, Math.ceil(length / 1.2));
      const width = length / count;
      const gap = Math.min(0.014 * scale, width * 0.08);
      const rim = Math.min(0.004 * scale, width * 0.03);
      for (let i = 0; i < count; i++) {
        const centre = (i + 0.5) * width;
        panes.push(strip(centre, width - gap, bottom, height - cap, thickness));
        for (const side of [-1, 1]) {
          edges.push(
            strip(
              centre + (side * (width - gap - rim)) / 2,
              rim,
              bottom,
              height - cap,
              thickness * 1.04,
            ),
          );
        }
        edges.push(
          strip(centre, width - gap, bottom, bottom + rim, thickness * 1.04),
        );

        for (const fraction of width < 0.44 ? [0.5] : [0.19, 0.81]) {
          let x = (i + fraction) * width,
            y = 0;
          if (sloping) {
            const target = a.clone().lerp(b, x / length);
            const tread = run.reduce((prev, p) =>
              p.distanceToSquared(target) < prev.distanceToSquared(target)
                ? p
                : prev,
            );
            if (mounted.has(tread)) continue;
            mounted.add(tread);
            x = Math.hypot(tread.x - a.x, tread.z - a.z);
            y = tread.y - a.y;
          }
          const foot = Math.min(0.09 * scale, width * 0.32);
          const h = Math.max(bottom + slope * x - y, 0) + 0.077 * scale;
          trim.push(
            place(
              box(
                foot,
                0.014 * scale,
                Math.min(depth, 0.084 * scale),
                x,
                y + 0.007 * scale,
              ),
            ),
            place(box(foot * 0.68, h, 0.046 * scale, x, y + h / 2)),
          );
          const radius = Math.min(foot * 0.14, 0.01 * scale);
          steel.push(
            place(
              new CylinderGeometry(radius, radius, 0.05 * scale, 12)
                .rotateX(Math.PI / 2)
                .translate(x, y + h - 0.028 * scale, 0),
            ),
          );
        }
      }
    }
  if (!panes.length) return;
  const rail = mesh(joinBoxes(trim), frame);
  const glass = mesh(joinBoxes(panes), materials.railGlass, false);
  glass.name = 'rail-glass';
  rail.add(
    glass,
    mesh(joinBoxes(edges), materials.glassEdge, false),
    mesh(joinBoxes(steel), materials.metal),
  );
  return rail;
}

export function levelGlassRail(
  width: number,
  depth: number,
  height: number,
  frame: Material,
  materials: Hardware,
) {
  return glassRail(
    [[new Vector3(-width / 2, 0, 0), new Vector3(width / 2, 0, 0)]],
    height,
    depth,
    frame,
    materials,
  );
}
