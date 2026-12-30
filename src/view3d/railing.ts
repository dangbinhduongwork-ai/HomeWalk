import { CylinderGeometry, Quaternion, Vector3, type Material } from 'three';
import type { Stair } from '../schema/house-file';
import { stairGeometryData } from '../schema/model-geometry';
import { turnedRail } from './turned-wood';
import { glassRail, type Hardware } from './glass-rail';
import { joinBoxes, mesh } from './meshes';
import { railLayout, type stairWallSides } from '../schema/rail-layout';

type WallSides = ReturnType<typeof stairWallSides>;
export function railPaths(stair: Stair, rise: number, sides: WallSides = []) {
  return railLayout(stair, stairGeometryData(stair, rise), sides).map((path) =>
    path.map(({ x, y, z }) => new Vector3(x, y, z)),
  );
}

export function railMesh(
  stair: Stair,
  rise: number,
  material: Material,
  sides: WallSides = [],
  hardware?: Hardware,
) {
  if (stair.railing === 'glass') {
    if (!hardware) return;
    return glassRail(
      railPaths(stair, rise, sides),
      stair.railHeight ?? 0.9,
      0.1,
      material,
      hardware,
    );
  }
  if (stair.railing === 'traditional')
    return turnedRail(
      railPaths(stair, rise, sides),
      stair.railHeight ?? 0.9,
      material,
      Math.min(0.074, stair.width * 0.085, stair.length * 0.075),
    );
  const pieces: CylinderGeometry[] = [];
  const up = new Vector3(0, 1, 0);
  function bar(a: Vector3, b: Vector3, r: number) {
    const axis = b.clone().sub(a),
      length = axis.length();
    if (length < 1e-7) return;
    const mid = a.clone().lerp(b, 0.5);
    pieces.push(
      new CylinderGeometry(r, r, length, 10)
        .applyQuaternion(
          new Quaternion().setFromUnitVectors(up, axis.normalize()),
        )
        .translate(mid.x, mid.y, mid.z),
    );
  }
  for (const path of railPaths(stair, rise, sides)) {
    let last: Vector3 | undefined;
    for (const point of path) {
      const top = point.clone().addScaledVector(up, stair.railHeight ?? 0.9);
      bar(point, top, 0.016);
      if (last) bar(last, top, 0.032);
      last = top;
    }
  }
  return pieces.length ? mesh(joinBoxes(pieces), material) : undefined;
}
