import {
  BufferGeometry,
  type PerspectiveCamera,
  Box3,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  RingGeometry,
  SkinnedMesh,
  SphereGeometry,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createFigure, createGrip, type Detail } from '../person/figure';
import { personMaterial } from '../person/material';
import { joints } from '../person/anatomy';
import { createRig } from '../person/skeleton';
import { BODY_HEIGHT } from './collision';
import { interpolatePose, newPlayer, type Player } from './player';
import type { WalkPosition } from './navigation';

// The meter lies along the right palm. The fingers point forward and to the
// left under it, so they close around its left edge.
const reach = new Vector3(-Math.sin(0.6), 0, -Math.cos(0.6));
const palmUp = new Vector3(0, -1, 0);
const gripTurn = new Quaternion().setFromRotationMatrix(
  new Matrix4().makeBasis(
    palmUp,
    reach.clone().negate(),
    palmUp.clone().cross(reach).negate(),
  ),
);
// The centre of the palm in the space of the straight arm.
const palm = new Vector3(-0.0165, -0.592, 0);
const underMeter = new Vector3(0.004, -0.006, 0.012);

// Y is up. The figure looks along local -Z, like a Three.js camera.
// Dimensions and joint origins are in metres.
export function createAvatar(detail: Detail = 'high') {
  const root = new Group();
  root.name = 'walker';
  const part = (parent: Group, x = 0, y = 0, z = 0) => {
    const node = new Group();
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  };
  const materials = new Map<number, MeshStandardMaterial>();
  const put = (
    parent: Group,
    geometry: BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
  ) => {
    let material = materials.get(color);
    if (!material) {
      material = new MeshStandardMaterial({ color, roughness: 0.82 });
      materials.set(color, material);
    }
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const soft = (
    p: Group,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0.016,
  ) => put(p, new RoundedBoxGeometry(w, h, d, 2, r), c, x, y, z);
  const oval = (
    p: Group,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => put(p, new SphereGeometry(1, 16, 12).scale(w, h, d), c, x, y, z);
  const dark = 0x222e38,
    cream = 0xf4eedb;
  const body = part(root);
  const rig = createRig();
  const { hips, pelvis, chest, head, limbs } = rig;
  // One draw call for the whole figure. It moves far outside its rest bounds.
  const skin = personMaterial();
  const figure = new SkinnedMesh(new BufferGeometry(), skin);
  figure.frustumCulled = false;
  figure.receiveShadow = true;
  body.add(hips, figure);
  figure.bind(rig.skeleton);

  // A soft contact shadow also works indoors where the sun is occluded.
  const shadow = part(root);
  const ink = new MeshBasicMaterial({
    color: 0x241a12,
    transparent: true,
    opacity: 0.42,
    vertexColors: true,
    depthWrite: false,
  });
  const disk = new RingGeometry(0, 0.36, 40, 8).rotateX(-Math.PI / 2);
  const reachOut = disk.getAttribute('position');
  const fade = new Float32BufferAttribute(
    new Float32Array(reachOut.count * 4),
    4,
  );
  for (let i = 0; i < reachOut.count; i++) {
    const r = Math.hypot(reachOut.getX(i), reachOut.getZ(i)) / 0.36;
    fade.setXYZW(i, 1, 1, 1, (1 - r * r) ** 2);
  }
  disk.setAttribute('color', fade);
  shadow.add(new Mesh(disk, ink));

  const forearm = new Quaternion(),
    aim = new Quaternion(),
    offset = new Vector3();
  function articulate(player: Player, yaw: number, holding = false) {
    const { lift, pose, gait, stride, landing } = player;
    const down = Math.max(0, pose - 1);
    const blend = (a: number, b: number, c: number) =>
      interpolatePose(pose, a, b, c);
    const air = Math.min(1, lift * 5);
    const facing = down > 0 ? player.proneYaw : yaw;
    const cycle = Math.sin(stride) * gait * (1 - air);
    const speed = Math.hypot(...player.velocity);
    const forward =
      speed > 0
        ? (-Math.sin(facing) * player.velocity[0] -
            Math.cos(facing) * player.velocity[1]) /
          speed
        : 1;
    const across =
      speed > 0
        ? (Math.cos(facing) * player.velocity[0] -
            Math.sin(facing) * player.velocity[1]) /
          speed
        : 0;
    const bend =
      blend(-0.035, -0.665, -1.46) -
      air * 0.2 -
      landing * 0.15 -
      gait * 0.09 * (1 - down);
    // Drop to the knees before extending the legs. Compute the pelvis
    // height from the bent legs so the feet stay above the floor.
    const kneel = Math.min(1, down * 2);
    const upperAngle = blend(0.1, 1.44, -1.53);
    const lowerAngle = blend(-0.1, -0.86, -0.86) - 0.72 * kneel;
    const hipY =
      Math.max(
        blend(0.894, 0.395, 0.135),
        0.085 +
          0.41 * Math.cos(upperAngle) +
          0.405 * Math.max(0, Math.cos(lowerAngle)),
      ) -
      0.02 * cycle * cycle -
      0.085 * landing;
    const hipZ = blend(0, 0.155, 0);
    root.rotation.y = facing;
    shadow.position.set(0, 0.011, hipZ * body.scale.z + player.offset * down);
    shadow.scale.set(1, 1, blend(0.76, 1.06, 2.62));
    ink.opacity = 0.42 / (1 + lift * 2);
    hips.position.set(0.025 * cycle, hipY, hipZ);
    // The pelvis tips with the back when crouching and lies flat when prone.
    pelvis.rotation.set(blend(0, -0.2, -1.5), -0.05 * cycle, 0);
    chest.rotation.set(bend, 0.1 * cycle, -0.045 * cycle);
    head.rotation.set(-bend * blend(0.82, 0.83, 0.46), -0.1 * cycle, 0);
    for (const limb of limbs) {
      const { side, thigh, shin, foot, arm, elbow, hand } = limb;
      const swing = cycle * side;
      const recovery = Math.max(0, Math.cos(stride) * side) * gait * (1 - air);
      const kneeLift = air * (side === 1 ? 0.92 : 0.41) + landing * 0.43;
      const leg =
        upperAngle +
        swing * forward * blend(0.54, 0.29, 0.07) +
        kneeLift +
        recovery * 0.31 * (1 - down);
      const lower =
        lowerAngle -
        0.315 * Math.sin(Math.PI * kneel) +
        swing * forward * blend(0.43, 0.22, 0.06) -
        recovery * 0.55 * (1 - down) -
        kneeLift * 0.84;
      thigh.rotation.set(
        leg,
        0,
        side * blend(0.028, 0.24, 0.1) + swing * across * 0.35 * (1 - down),
      );
      shin.rotation.x = lower - leg;
      foot.rotation.x = -2.92 * kneel + 0.28 * down - lower - air * 0.32;
      if (holding && side === 1) {
        // Bend and lift the right arm, keeping the instrument clear of the torso.
        const raised = blend(0.24, 0.64, 1.32);
        arm.rotation.set(raised - bend, 0, blend(0.65, 0.56, 0.45));
        // Turn the forearm until the palm faces up.
        elbow.rotation.set(2.1 - raised, -1.3, 0);
        limb.fingers.rotation.z = -0.45;
        limb.tips.rotation.z = -0.95;
        limb.thumb.rotation.z = -0.3;
        continue;
      }
      const shoulder =
        blend(-0.1, 0.47, 1.14) - swing * blend(0.39, 0.25, 0.085) - air * 0.63;
      arm.rotation.set(
        shoulder - bend,
        0,
        side * (blend(0.09, 0.22, 0.46) + air * 0.78),
      );
      elbow.rotation.set(
        blend(0.27, 1.28, 0.54) + 0.42 * gait * (1 - down) + 0.37 * air,
        0,
        0,
      );
      hand.rotation.set(0.06, 0, side * 0.05);
      // Fingers close a little while running and flatten when crawling.
      const curl = 0.3 * gait * (1 - down) - 0.2 * down;
      limb.fingers.rotation.z = -side * curl;
      limb.tips.rotation.z = -side * curl * 1.4;
      limb.thumb.rotation.z = 0;
    }
    rig.settle();
  }

  // Sculpt on first use, so the 3D tab opens without waiting for the walker.
  // Calibrate once in the neutral pose, including shoes and hair but
  // excluding the shadow. World-space motion must not scale with the rig.
  let scale = 0,
    sole = 0;
  function prepare() {
    if (scale) return;
    figure.geometry = createFigure('sport', detail);
    grip.geometry = createGrip(detail);
    articulate(newPlayer(), 0);
    root.position.set(0, 0, 0);
    root.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(body, true);
    scale = BODY_HEIGHT / (bounds.max.y - bounds.min.y);
    sole = -bounds.min.y * scale;
    body.scale.setScalar(scale);
  }
  // A rubber-edged laser meter, mounted above the player's right palm.
  // Keep it separate from the body bounds and from the measurement ray.
  const meter = new Group();
  meter.name = 'distance-meter';
  meter.visible = false;
  const yellow = 0xffb51b;
  soft(meter, dark, 0, 0.02, -0.012, 0.084, 0.068, 0.163);
  soft(meter, yellow, 0, 0.026, -0.012, 0.092, 0.062, 0.148);
  soft(meter, dark, 0, 0.056, -0.01, 0.068, 0.007, 0.117, 0.003);
  soft(meter, 0x9fe6d3, 0, 0.06, -0.033, 0.054, 0.003, 0.046);
  soft(meter, 0xe54632, 0, 0.061, 0.012, 0.034, 0.009, 0.019);
  for (const side of [-1, 1])
    soft(meter, cream, side * 0.014, 0.061, 0.034, 0.019, 0.005, 0.009);
  const tip = oval(meter, 0xff382c, 0, 0.028, -0.094, 0.009, 0.009, 0.004);
  const grip = new Mesh(new BufferGeometry(), skin);
  grip.quaternion.copy(gripTurn);
  grip.position.copy(palm).applyQuaternion(gripTurn).negate().add(underMeter);
  meter.add(grip);
  const { hand: rightHand, elbow: rightElbow } = limbs[1]!;

  return {
    root,
    meter,
    tip,
    pose(
      player: Player,
      position: WalkPosition,
      yaw: number,
      measuring = false,
    ) {
      prepare();
      root.position.set(position.point[0], position.feet, position.point[1]);
      body.position.y = sole + player.lift;
      body.position.z = player.offset * Math.max(0, player.pose - 1);
      articulate(player, yaw, measuring);
      meter.visible = measuring;
      if (measuring) {
        grip.visible = false;
        meter.quaternion.copy(root.quaternion);
        meter.rotateY(-0.47);
        meter.rotateX(0.41);
        // Bend the wrist to the instrument, then rest it on the palm.
        rightElbow.getWorldQuaternion(forearm).invert();
        aim.copy(meter.quaternion).multiply(gripTurn);
        rightHand.quaternion.copy(forearm).multiply(aim);
        rightHand.getWorldPosition(meter.position);
        offset.copy(palm);
        offset.y += joints.wrist;
        meter.position.add(offset.multiplyScalar(scale).applyQuaternion(aim));
        offset.copy(underMeter).applyQuaternion(meter.quaternion);
        meter.position.sub(offset);
        meter.scale.setScalar(1);
      }
      root.updateMatrixWorld(true);
    },
    showMeterInFirstPerson(camera: PerspectiveCamera) {
      prepare();
      // A small camera-relative copy of the grip fits between the near
      // plane and a wall at arm's reach. Keep it in frame on narrow screens.
      const size = Math.min(1, camera.aspect);
      grip.visible = true;
      meter.visible = true;
      meter.scale.setScalar(0.245 * size);
      meter.position.set(0.054 * camera.aspect, -0.052, -0.126);
      camera.localToWorld(meter.position);
      meter.quaternion.copy(camera.quaternion);
      meter.rotateY(0.32);
      meter.rotateX(0.36);
    },
    dispose() {
      for (const group of [root, meter]) {
        group.removeFromParent();
        group.traverse((o) => {
          if (o instanceof Mesh) o.geometry.dispose();
        });
      }
      for (const material of materials.values()) material.dispose();
      skin.dispose();
      rig.skeleton.dispose();
      ink.dispose();
    },
  };
}
