import {
  type BufferGeometry,
  Box3,
  Float32BufferAttribute,
  Matrix4,
  Vector3,
} from 'three';
import { sculptBody, toGeometry, type Finish, type Sculpture } from './figure';
import { createRig, type Rig } from './skeleton';

// Move the vertices into the current pose of the rig and drop the bones.
function bake(geometry: BufferGeometry, { hips, skeleton }: Rig) {
  hips.updateMatrixWorld(true);
  const moves = skeleton.bones.map((bone, i) =>
    new Matrix4().multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[i]!),
  );
  const position = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal'),
    bones = geometry.getAttribute('skinIndex'),
    weights = geometry.getAttribute('skinWeight');
  const point = new Vector3(),
    facing = new Vector3(),
    part = new Vector3(),
    movedPoint = new Vector3(),
    movedNormal = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    facing.fromBufferAttribute(normal, i);
    movedPoint.set(0, 0, 0);
    movedNormal.set(0, 0, 0);
    for (let n = 0; n < 4; n++) {
      const weight = weights.getComponent(i, n);
      if (!weight) continue;
      const move = moves[bones.getComponent(i, n)]!;
      movedPoint.addScaledVector(part.copy(point).applyMatrix4(move), weight);
      movedNormal.addScaledVector(
        part.copy(facing).transformDirection(move),
        weight,
      );
    }
    position.setXYZ(i, ...movedPoint.toArray());
    normal.setXYZ(i, ...movedNormal.normalize().toArray());
  }
  geometry.deleteAttribute('skinIndex');
  geometry.deleteAttribute('skinWeight');
  return geometry;
}

// Fabric textures repeat in metres. Wrap them around the body in two halves,
// so no triangle spans the seam.
function wrap(geometry: BufferGeometry) {
  const position = geometry.getAttribute('position');
  const uv = new Float32BufferAttribute(
    new Float32Array(position.count * 2),
    2,
  );
  for (let i = 0; i < position.count; i++)
    uv.setXY(
      i,
      Math.atan2(Math.abs(position.getX(i)), position.getZ(i)) * 0.15,
      position.getY(i),
    );
  geometry.setAttribute('uv', uv);
  geometry.deleteAttribute('color');
  geometry.deleteAttribute('finish');
}

let standing: { body: BufferGeometry; shirt: BufferGeometry } | undefined;
// A person 1 m tall with the feet at the origin, facing +Z. The shirt is
// separate, because its colour and finish belong to the furniture item.
// Several people can stand in one house, so they share the lighter figure.
export function standingPerson() {
  if (standing) return standing;
  const { shirt, ...rest } = sculptBody('casual', 'low');
  const rig = createRig();
  for (const { side, arm, elbow, thigh, foot } of rig.limbs) {
    arm.rotation.set(-0.04, 0, side * 0.13);
    elbow.rotation.set(0.2, 0, 0);
    // The feet stand slightly apart and turn out.
    thigh.rotation.set(0, -side * 0.12, side * 0.03);
    foot.rotation.set(0, 0, -side * 0.03);
  }
  rig.head.rotation.set(-0.03, 0.06, 0);
  rig.settle();
  const body = bake(
    toGeometry(Object.entries(rest) as [Finish, Sculpture][]),
    rig,
  );
  const top = bake(toGeometry([['shirt', shirt!]]), rig);
  rig.skeleton.dispose();
  const { min, max } = new Box3().setFromBufferAttribute(
    body.getAttribute('position') as Float32BufferAttribute,
  );
  const scale = 1 / (max.y - min.y);
  for (const geometry of [body, top])
    geometry
      .translate(0, -min.y, 0)
      .rotateY(Math.PI)
      .scale(scale, scale, scale);
  // The texture coordinates stay in metres for a person 1.65 m tall.
  top.scale(1.65, 1.65, 1.65);
  wrap(top);
  top.scale(1 / 1.65, 1 / 1.65, 1 / 1.65);
  standing = { body, shirt: top };
  return standing;
}
