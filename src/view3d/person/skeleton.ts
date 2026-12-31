import { Bone, Quaternion, Skeleton } from 'three';
import { armAngle, joints, toArm } from './anatomy';
import { mix, smoothstep, type Vec3, type Weights } from './sculpt';

const sideBones = [
  'thigh',
  'shin',
  'foot',
  'arm',
  'elbow',
  'hand',
  'fingers',
  'tips',
  'thumb',
  'hipHalf',
  'kneeHalf',
  'shoulderHalf',
  'elbowHalf',
] as const;
type SideBone = (typeof sideBones)[number];
const pelvis = 0,
  waist = 1,
  chest = 2,
  neckHalf = 3,
  head = 4;
export const boneIndex = (side: number, name: SideBone) =>
  5 + (side > 0 ? sideBones.length : 0) + sideBones.indexOf(name);

export type Limb = Record<SideBone, Bone> & { side: number };

// Joints that sit halfway between a limb and its parent keep the volume of
// knees, elbows, hips and shoulders when they bend.
export function createRig() {
  const bone = (parent: Bone | undefined, x = 0, y = 0, z = 0) => {
    const node = new Bone();
    node.position.set(x, y, z);
    parent?.add(node);
    return node;
  };
  const hips = bone(undefined);
  const center = {
    pelvis: bone(hips),
    waist: bone(hips),
    chest: bone(hips),
  };
  const neck = bone(center.chest, ...joints.head);
  const skull = bone(center.chest, ...joints.head);
  const list: Bone[] = [center.pelvis, center.waist, center.chest, neck, skull];
  const limbs = [-1, 1].map((side): Limb => {
    const [hx, hy, hz] = joints.hip;
    const [sx, sy, sz] = joints.shoulder;
    const thigh = bone(hips, side * hx, hy, hz);
    const shin = bone(thigh, 0, -joints.knee);
    const arm = bone(center.chest, side * sx, sy, sz);
    const elbow = bone(arm, 0, -joints.elbow);
    const hand = bone(elbow, 0, joints.elbow - joints.wrist);
    const fingers = bone(hand, side * 0.002, joints.wrist - 0.63);
    const shoulderHalf = bone(center.chest, side * sx, sy, sz);
    arm.rotation.z = shoulderHalf.rotation.z = side * armAngle;
    const limb: Limb = {
      side,
      thigh,
      shin,
      foot: bone(shin, 0, joints.knee - joints.ankle),
      arm,
      elbow,
      hand,
      fingers,
      tips: bone(fingers, -side * 0.012, -0.04),
      thumb: bone(hand, -side * 0.004, joints.wrist - 0.558, -0.022),
      hipHalf: bone(hips, side * hx, hy, hz),
      kneeHalf: bone(thigh, 0, -joints.knee),
      shoulderHalf,
      elbowHalf: bone(arm, 0, -joints.elbow),
    };
    list.push(...sideBones.map((name) => limb[name]));
    return limb;
  });
  hips.updateMatrixWorld(true);
  const skeleton = new Skeleton(list);
  const bindArm = limbs.map(({ arm }) => arm.quaternion.clone());
  const identity = new Quaternion();

  return {
    hips,
    ...center,
    head: skull,
    limbs,
    skeleton,
    // Call after posing the main joints.
    settle() {
      center.waist.quaternion.slerpQuaternions(
        center.pelvis.quaternion,
        center.chest.quaternion,
        0.5,
      );
      neck.quaternion.slerpQuaternions(identity, skull.quaternion, 0.5);
      limbs.forEach((limb, i) => {
        limb.hipHalf.quaternion.slerpQuaternions(
          center.pelvis.quaternion,
          limb.thigh.quaternion,
          0.5,
        );
        limb.kneeHalf.quaternion.slerpQuaternions(
          identity,
          limb.shin.quaternion,
          0.5,
        );
        limb.shoulderHalf.quaternion.slerpQuaternions(
          bindArm[i]!,
          limb.arm.quaternion,
          0.5,
        );
        limb.elbowHalf.quaternion.slerpQuaternions(
          identity,
          limb.elbow.quaternion,
          0.5,
        );
      });
    },
  };
}
export type Rig = ReturnType<typeof createRig>;

// Spread a joint over the parent, the halfway joint and the child.
const spread = (from: number, half: number, to: number, t: number): Weights => [
  [from, (1 - t) ** 2],
  [half, 2 * t * (1 - t)],
  [to, t * t],
];
const scaled = (weights: Weights, by: number): Weights =>
  weights.map(([bone, weight]) => [bone, weight * by]);

function trunk(y: number): Weights {
  if (y > 0.4) return spread(chest, neckHalf, head, smoothstep(0.5, 0.605, y));
  return spread(pelvis, waist, chest, smoothstep(-0.03, 0.19, y));
}

export const bindHead = (): Weights => [[head, 1]];

export function bindLimb(side: number, v: number): Weights {
  const bent = smoothstep(-joints.elbow + 0.055, -joints.elbow - 0.055, v);
  const wrist = smoothstep(-joints.wrist + 0.035, -joints.wrist - 0.02, v);
  return [
    ...scaled(
      spread(
        boneIndex(side, 'arm'),
        boneIndex(side, 'elbowHalf'),
        boneIndex(side, 'elbow'),
        bent,
      ),
      1 - wrist,
    ),
    [boneIndex(side, 'hand'), wrist],
  ];
}

// `x` is signed here. Points on the trunk near the armpit stay with the chest.
export function bindUpper(x: number, y: number, z: number): Weights {
  const side = x < 0 ? -1 : 1;
  const [u, v] = toArm(Math.abs(x), y, z);
  // Below the armpit the arm is clear of the body.
  const free = smoothstep(-0.06, -0.13, v);
  const t =
    smoothstep(0.05, -0.085, v) *
    smoothstep(mix(-0.09, -0.115, free), mix(-0.04, -0.075, free), u);
  if (t <= 0) return trunk(y);
  if (t >= 1) return bindLimb(side, v);
  return [
    ...scaled(trunk(y), (1 - t) ** 2),
    [boneIndex(side, 'shoulderHalf'), 2 * t * (1 - t)],
    [boneIndex(side, 'arm'), t * t],
  ];
}

// A loose hem over both legs follows them only partly.
export function bindLower(x: number, y: number, hem = false): Weights {
  if (y > 0.06) return trunk(y);
  // The legs of a garment separate at the crotch.
  const seam = hem ? 0.09 : mix(0.03, 0.0025, smoothstep(-0.05, -0.08, y));
  const right = smoothstep(-seam, seam, x);
  const t = smoothstep(0.06, -0.13, y) * (hem ? 0.5 : 1);
  const knee = smoothstep(-joints.knee + 0.07, -joints.knee - 0.065, y);
  const ankle = smoothstep(-joints.ankle + 0.045, -joints.ankle - 0.01, y);
  return [
    ...scaled(trunk(y), (1 - t) ** 2),
    ...[-1, 1].flatMap((side): Weights => {
      const share = side > 0 ? right : 1 - right;
      if (share <= 0) return [];
      if (hem || knee <= 0)
        return [
          [boneIndex(side, 'hipHalf'), share * 2 * t * (1 - t)],
          [boneIndex(side, 'thigh'), share * t * t],
        ];
      return [
        ...scaled(
          spread(
            boneIndex(side, 'thigh'),
            boneIndex(side, 'kneeHalf'),
            boneIndex(side, 'shin'),
            knee,
          ),
          share * (1 - ankle),
        ),
        [boneIndex(side, 'foot'), share * ankle],
      ];
    }),
  ];
}

// Fingers bend at the knuckles and at the middle joint.
export function bindHand(side: number, [u, v, w]: Vec3): Weights {
  if (v > -0.54) return bindLimb(side, v);
  const thumb =
    smoothstep(-0.03, -0.042, w + Math.max(0, -0.6 - v) * 0.3) *
    smoothstep(-0.545, -0.575, v) *
    smoothstep(-0.665, -0.65, v) *
    smoothstep(0.012, -0.004, u);
  const knuckle = smoothstep(-0.612, -0.642, v) * (1 - thumb);
  const middle = smoothstep(-0.658, -0.68, v) * knuckle;
  return [
    [boneIndex(side, 'thumb'), thumb],
    [boneIndex(side, 'hand'), 1 - thumb - knuckle],
    [boneIndex(side, 'fingers'), knuckle - middle],
    [boneIndex(side, 'tips'), middle],
  ];
}
