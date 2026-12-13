import type { Group, Material } from 'three';
import { wallLength } from '../schema/geometry';
import type { SiteStrip } from '../schema/house-file';
import { box, joinBoxes, mesh } from './meshes';

// Local X follows the centre line. The upper face follows the grade while
// the underside stays horizontal, so a raised road has solid shoulders.
export function buildSite(
  group: Group,
  s: SiteStrip,
  surface: Material,
  edge: Material,
  white: Material,
  yellow: Material,
) {
  const length = wallLength(s),
    width = s.width,
    base = Math.min(0, s.startHeight, s.endHeight) - 0.16;
  const slab = box(length, 1, width, length / 2, 0);
  const vertices = slab.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    const top = vertices.getX(i) > length / 2 ? s.endHeight : s.startHeight;
    vertices.setY(i, vertices.getY(i) > 0 ? top : base);
  }
  slab.computeVertexNormals();
  // The top face of BoxGeometry is material group 2.
  for (const face of slab.groups)
    face.materialIndex = face.materialIndex === 2 ? 0 : 1;
  group.add(mesh(slab, [surface, edge]));
  if (s.kind !== 'road' || !s.markings) return;
  const grade = (s.endHeight - s.startHeight) / length;
  const paint = (x: number, span: number, z: number) => {
    const g = box(span, 0.004, Math.min(0.12, width * 0.035), x, 0, z);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++)
      p.setY(i, p.getY(i) + s.startHeight + p.getX(i) * grade + 0.006);
    g.computeVertexNormals();
    return g;
  };
  // The slight lift of the road paint is only for rendering. Picks
  // should land on the graded road surface, even on top of a stripe.
  function markings(
    geometry: ReturnType<typeof joinBoxes>,
    material: Material,
  ) {
    const lines = mesh(geometry, material, false);
    lines.raycast = () => {};
    group.add(lines);
  }
  markings(
    joinBoxes([-0.44, 0.44].map((k) => paint(length / 2, length, width * k))),
    white,
  );
  const dashes = [];
  const spacing = Math.max(2.6, length / 250);
  for (let start = 0; start < length; start += spacing) {
    const len = Math.min(1.5, length - start);
    dashes.push(paint(start + len / 2, len, 0));
  }
  markings(joinBoxes(dashes), yellow);
}
