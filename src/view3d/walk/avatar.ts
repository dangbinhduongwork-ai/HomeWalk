import {
  type BufferGeometry,
  type PerspectiveCamera,
  Box3,
  CircleGeometry,
  DataTexture,
  Float32BufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Vector2,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BODY_HEIGHT } from './collision';
import { interpolatePose, newPlayer, type Player } from './player';
import type { WalkPosition } from './navigation';

// The torso UV runs once around the body, from the centre back. Draw
// the scooped neckline and two bound armholes on the curved surface.
function tankTop(skin: number) {
  const width = 512,
    height = 256;
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < width; i++) {
    const angle = (2 * Math.PI * (i + 0.5)) / width;
    const across = Math.sin(angle),
      depth = Math.cos(angle);
    const scoop = depth > 0 ? 0.104 : 0.15;
    for (let j = 0; j < height; j++) {
      const y = ((j + 0.5) / height) * 0.56;
      const neck = Math.hypot(across / 0.49, (y - 0.53) / scoop);
      const arm = Math.hypot(depth / 0.68, (y - 0.407) / 0.113);
      const edge = Math.min(arm, neck);
      const color =
        edge < 1 ? skin : edge < 1.09 || y < 0.019 ? 0xb00e1d : 0xe71928;
      const index = (width * j + i) * 4;
      pixels[index] = color >> 16;
      pixels[index + 1] = (color >> 8) & 255;
      pixels[index + 2] = color & 255;
      pixels[index + 3] = 255;
    }
  }
  const map = new DataTexture(pixels, width, height);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// All untextured body pieces share a finish. Bake their local transforms
// and linear colours once, without merging across articulated joints.
function batchJoints(root: Group, shadow: Group, ink: MeshBasicMaterial) {
  const colors = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
  });
  function batch(group: Group) {
    const parts: Mesh<
      BufferGeometry,
      MeshStandardMaterial | MeshBasicMaterial
    >[] = [];
    for (const child of group.children) {
      if (child instanceof Group) batch(child);
      else if (child instanceof Mesh && !child.material.map) parts.push(child);
    }
    if (parts.length < 2) return;
    const geometries = parts.map((part) => {
      part.updateMatrix();
      const geometry = part.geometry.applyMatrix4(part.matrix);
      const count = geometry.getAttribute('position').count;
      if (!geometry.index)
        geometry.setIndex(Array.from({ length: count }, (_, i) => i));
      if (group !== shadow) {
        const c = part.material.color;
        const color = new Float32BufferAttribute(
          new Float32Array(count * 3),
          3,
        );
        for (let i = 0; i < count; i++) color.setXYZ(i, c.r, c.g, c.b);
        geometry.setAttribute('color', color);
      }
      return geometry;
    });
    const joined = new Mesh(
      mergeGeometries(geometries),
      group === shadow ? ink : colors,
    );
    joined.receiveShadow = group !== shadow;
    for (const part of parts) {
      part.removeFromParent();
      part.geometry.dispose();
    }
    group.add(joined);
  }
  batch(root);
  return colors;
}

// Y is up. The figure looks along local -Z, like a Three.js camera.
// Dimensions and joint origins are in metres.
export function createAvatar() {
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
  function form(
    parent: Group,
    color: number,
    profile: [number, number][],
    depth = 1,
  ) {
    const geometry = new LatheGeometry(
      profile.map(([h, r]) => new Vector2(r, h)),
      20,
    );
    geometry.scale(1, 1, depth);
    return put(parent, geometry, color, 0, 0, 0);
  }

  const dark = 0x222e38,
    shorts = 0x101115,
    hem = 0x202126,
    skin = 0xc88357,
    hair = 0x251d1c,
    cream = 0xf4eedb;
  const body = part(root),
    hips = part(body),
    chest = part(hips),
    head = part(chest, 0, 0.565, -0.012);
  oval(hips, shorts, 0, 0.008, 0, 0.17, 0.126, 0.117);
  const tank = form(
    chest,
    0xffffff,
    [
      [0, 0],
      [0, 0.174],
      [0.008, 0.181],
      [0.022, 0.179],
      [0.052, 0.175],
      [0.062, 0.172],
      [0.075, 0.176],
      [0.16, 0.159],
      [0.195, 0.158],
      [0.29, 0.177],
      [0.368, 0.191],
      [0.443, 0.196],
      [0.478, 0.187],
      [0.502, 0.163],
      [0.518, 0.134],
      [0.535, 0.086],
      [0.536, 0.054],
    ],
    0.65,
  );
  // Use actual height rather than the uneven spacing of the lathe rings.
  const vertices = tank.geometry.getAttribute('position');
  const uv = tank.geometry.getAttribute('uv');
  for (let i = 0; i < vertices.count; i++) uv.setY(i, vertices.getY(i) / 0.56);
  tank.material.map = tankTop(skin);
  form(chest, skin, [
    [0.49, 0.072],
    [0.62, 0.062],
  ]);

  // Short layered hair, ears, brows and a softly tapered jaw.
  oval(head, skin, 0, 0.104, -0.006, 0.094, 0.124, 0.108);
  oval(head, skin, 0, 0.057, -0.044, 0.077, 0.078, 0.073);
  oval(head, skin, 0, 0.082, -0.113, 0.017, 0.025, 0.016);
  oval(head, hair, 0, 0.16, 0.003, 0.103, 0.087, 0.116);
  oval(head, hair, 0, 0.113, 0.049, 0.098, 0.11, 0.077);
  for (const side of [-1, 1]) {
    oval(head, skin, side * 0.094, 0.086, 0.002, 0.017, 0.028, 0.019);
    oval(
      head,
      hair,
      side * 0.087,
      0.135,
      -0.013,
      0.017,
      0.059,
      0.066,
    ).rotation.x = 0.4;
    oval(head, 0x2d2421, side * 0.038, 0.098, -0.108, 0.009, 0.006, 0.005);
    oval(
      head,
      hair,
      side * 0.038,
      0.118,
      -0.104,
      0.024,
      0.006,
      0.005,
    ).rotation.z = side * 0.09;
  }
  oval(head, 0x82422e, 0, 0.041, -0.114, 0.019, 0.003, 0.003);
  for (let i = 0; i < 9; i++) {
    const t = (i - 4) / 4;
    oval(
      head,
      i % 2 ? 0x302421 : 0x362924,
      t * 0.076,
      0.205 - 0.035 * t * t,
      -0.016,
      0.037,
      0.052,
      0.095,
    ).rotation.z = -0.38;
  }

  const wrist = new Group();
  const limbs = [-1, 1].map((side) => {
    const thigh = part(hips, 0.092 * side, 0);
    const shin = part(thigh, 0, -0.41);
    const foot = part(shin, 0, -0.405);
    // Loose shorts end above the knee. The hem follows the thigh
    // independently from the exposed lower leg as the knee bends.
    form(
      thigh,
      shorts,
      [
        [-0.294, 0.067],
        [-0.294, 0.093],
        [-0.275, 0.092],
        [-0.172, 0.09],
        [-0.102, 0.096],
        [-0.04, 0.092],
        [0.012, 0.08],
        [0.05, 0],
      ],
      1.12,
    );
    form(
      thigh,
      hem,
      [
        [-0.292, 0.094],
        [-0.28, 0.0935],
      ],
      1.12,
    );
    form(
      thigh,
      skin,
      [
        [-0.421, 0.051],
        [-0.373, 0.057],
        [-0.3, 0.067],
        [-0.26, 0.074],
      ],
      1.09,
    );
    oval(shin, skin, 0, 0, 0, 0.056, 0.058, 0.061);
    form(
      shin,
      skin,
      [
        [-0.397, 0.039],
        [-0.335, 0.038],
        [-0.267, 0.041],
        [-0.173, 0.058],
        [-0.126, 0.062],
        [-0.084, 0.058],
        [-0.05, 0.051],
        [0, 0.054],
      ],
      1.08,
    );
    form(shin, dark, [
      [-0.4, 0.043],
      [-0.34, 0.041],
    ]);
    soft(foot, cream, 0, -0.066, -0.047, 0.12, 0.038, 0.258, 0.017);
    soft(foot, dark, 0, -0.025, -0.047, 0.116, 0.09, 0.252, 0.039);
    soft(foot, 0xebe6d9, 0, -0.025, 0.076, 0.099, 0.044, 0.012);
    for (let n = 0; n < 3; n++)
      soft(foot, cream, 0, 0.017, -0.04 - n * 0.023, 0.072, 0.007, 0.009);

    const arm = part(chest, side * 0.192, 0.436, 0);
    const elbow = part(arm, 0, -0.288);
    oval(arm, skin, 0, 0, 0, 0.067, 0.069, 0.073);
    form(
      arm,
      skin,
      [
        [-0.29, 0.042],
        [-0.245, 0.044],
        [-0.173, 0.056],
        [-0.128, 0.06],
        [-0.089, 0.056],
        [-0.048, 0.064],
        [0, 0.066],
      ],
      1.09,
    );
    oval(elbow, skin, 0, 0, 0, 0.044, 0.048, 0.047);
    form(elbow, skin, [
      [-0.27, 0.031],
      [-0.234, 0.032],
      [-0.184, 0.035],
      [-0.084, 0.049],
      [-0.049, 0.05],
      [0, 0.043],
    ]);
    oval(elbow, skin, 0, -0.303, -0.006, 0.037, 0.081, 0.046);
    oval(elbow, skin, -side * 0.023, -0.291, -0.039, 0.02, 0.044, 0.021);
    if (side === 1) {
      wrist.position.set(0, -0.326, 0);
      elbow.add(wrist);
    }
    return { side, thigh, shin, foot, arm, elbow };
  });

  // A soft contact shadow also works indoors where the sun is occluded.
  const shadow = part(root);
  const ink = new MeshBasicMaterial({
    color: 0x241a12,
    transparent: true,
    opacity: 0.065,
    depthWrite: false,
  });
  for (let n = 0; n < 5; n++) {
    const disk = new Mesh(new CircleGeometry(0.17 + n * 0.045, 32), ink);
    disk.rotation.x = -Math.PI / 2;
    shadow.add(disk);
  }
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
      blend(-0.035, -0.68, -1.46) -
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
    ink.opacity = 0.066 / (1 + lift * 2);
    hips.position.set(0.025 * cycle, hipY, hipZ);
    chest.rotation.set(bend, 0.1 * cycle, -0.045 * cycle);
    head.rotation.set(-bend * blend(0.82, 0.83, 0.46), -0.1 * cycle, 0);
    for (const { side, thigh, shin, foot, arm, elbow } of limbs) {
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
        elbow.rotation.set(2.1 - raised, -0.5, 0);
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
    }
  }

  // Calibrate once in the neutral pose, including shoes and hair but
  // excluding the shadow. World-space motion must not scale with the rig.
  articulate(newPlayer(), 0);
  const bounds = new Box3().setFromObject(body, true);
  const scale = BODY_HEIGHT / (bounds.max.y - bounds.min.y);
  const sole = -bounds.min.y * scale;
  body.scale.setScalar(scale);
  body.position.y = sole;
  const jointMaterial = batchJoints(root, shadow, ink);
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
  const grip = part(meter);
  oval(grip, skin, 0.012, -0.035, 0.005, 0.05, 0.042, 0.062);
  oval(grip, skin, 0.037, -0.079, 0.076, 0.043, 0.051, 0.11).rotation.x = 0.55;
  oval(grip, skin, 0.045, 0.002, 0.02, 0.016, 0.033, 0.023);
  for (let i = 0; i < 4; i++)
    oval(grip, skin, -0.04, -0.012, 0.035 - i * 0.022, 0.014, 0.027, 0.011);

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
      root.position.set(position.point[0], position.feet, position.point[1]);
      body.position.y = sole + player.lift;
      body.position.z = player.offset * Math.max(0, player.pose - 1);
      articulate(player, yaw, measuring);
      meter.visible = measuring;
      if (measuring) {
        grip.visible = false;
        wrist.getWorldPosition(meter.position);
        meter.quaternion.copy(root.quaternion);
        meter.rotateY(-0.47);
        meter.rotateX(0.41);
        meter.scale.setScalar(1);
      }
    },
    showMeterInFirstPerson(camera: PerspectiveCamera) {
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
      tank.material.map?.dispose();
      jointMaterial.dispose();
      ink.dispose();
    },
  };
}
