import { treeLevels, canopyRange, spatialCells } from './walk/visibility';
import {
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type Material,
  type Texture,
} from 'three';
import { joinBoxes } from './meshes';
import { seededRandom } from './seeded-random';
import type { Tree } from './garden-layout';

// One cutout shared by all the sprays. Each leaf has a brighter folded
// edge and a darker underside. The alpha channel also shapes the shadow.
export function sprayTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const random = seededRandom(317);
  ctx.lineCap = 'round';
  function twig(
    x: number,
    y: number,
    angle: number,
    len: number,
    depth: number,
  ) {
    const dx = Math.sin(angle) * len,
      dy = -Math.cos(angle) * len;
    const bx = x + dx,
      by = y + dy;
    ctx.lineWidth = depth * 1.2 + 0.7;
    ctx.strokeStyle = '#756944';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(bx, by);
    ctx.stroke();
    if (depth) {
      for (let k = -1; k <= 1; k++) {
        const t = k === 0 ? 1 : 0.38 + random() * 0.6;
        twig(
          x + dx * t,
          y + dy * t,
          angle + k * (0.53 + random() * 0.73) + random() * 0.39 - 0.195,
          len * (0.59 + random() * 0.19),
          depth - 1,
        );
      }
    } else {
      for (let k = 0; k < 10; k++) {
        const t = k * 0.114;
        ctx.save();
        ctx.translate(x + dx * t, y + dy * t);
        ctx.rotate(angle + (k % 2 ? 1 : -1) * (0.23 + random() * 1.5));
        const l = 9 + random() * 20,
          b = l * (0.13 + random() * 0.21);
        const v = Math.floor(85 + random() * 161);
        ctx.fillStyle =
          'rgb(' + v + ',' + (v + 9) + ',' + Math.floor(v * 0.75) + ')';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(b * 1.9, -l * 0.35, 0, -l);
        ctx.quadraticCurveTo(-b * 1.6, -l * 0.48, 0, 0);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,251,214,.28)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(b * 1.9, -l * 0.35, 0, -l);
        ctx.fill();
        ctx.restore();
      }
    }
  }
  for (const a of [-0.8, 0.82, -0.25, 0.32, 0])
    twig(256, 482, a, 119 + random() * 22, 3);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return map;
}

export function canopyMaterial(map: Texture) {
  const material = new MeshLambertMaterial({
    map,
    side: DoubleSide,
    alphaTest: 0.41,
    vertexColors: true,
  });
  // Smooth outward crown normals are shared by both sides of a leaf.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec3 leafOffset;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec2 treeBase=(modelMatrix * instanceMatrix[3]).xz;
      transformed-=leafOffset*smoothstep(19.,${canopyRange}.0,distance(cameraPosition.xz,treeBase));
    `,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal *= faceDirection;',
      )
      .replace(
        '#include <map_fragment>',
        `
      vec4 leaf = texture2D(map,vMapUv,-.56);
      diffuseColor *= vec4(leaf.rgb / max(.48,leaf.a),leaf.a);
    `,
      )
      .replace(
        '#include <opaque_fragment>',
        `
      #if NUM_DIR_LIGHTS > 0
        float rim=pow(max(0.,-dot(normalize(vViewPosition),directionalLights[0].direction)),3.);
        outgoingLight+=diffuseColor.rgb*directionalLights[0].color*(.014+.127*rim)*vec3(1.,.95,.62);
        float gloss = max(0.,dot(normal,normalize(directionalLights[0].direction + normalize(vViewPosition))));
        outgoingLight+=directionalLights[0].color * pow(gloss,12.) * .038 * leaf.r;
      #endif
      #include <opaque_fragment>
    `,
      );
  };
  return material;
}

export function barkMaterial(redraw: () => void) {
  const material = new MeshLambertMaterial({ color: 0x655139 });
  const bark = new TextureLoader().load(
    import.meta.env.BASE_URL + 'garden/bark.webp',
    () => {
      material.map = bark;
      material.color.setHex(0xdacfb9);
      material.needsUpdate = true;
      redraw();
    },
  );
  bark.colorSpace = SRGBColorSpace;
  bark.wrapS = bark.wrapT = RepeatWrapping;
  return { material, bark };
}

// Each species is grown once in a unit box. Instancing keeps the number
// of draw calls independent of the number of trees.
export function broadleaf(seed: number, compact: boolean, shrub = false) {
  const rand = seededRandom(seed);
  const branches: BufferGeometry[] = [];
  const positions: number[] = [],
    normals: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const up = new Vector3(0, 1, 0);
  const root = shrub ? 0.04 : 0.248 + rand() * 0.124;
  const top = new Vector3((rand() - 0.5) * 0.08, 0.78, (rand() - 0.5) * 0.08);
  const fork = top.clone().multiplyScalar(root / 0.78);
  const trunk = shrub ? 0.035 : 0.022;
  function limb(a: Vector3, b: Vector3, r: number, tip: number, main = false) {
    const delta = b.clone().sub(a),
      len = delta.length();
    const geo = new CylinderGeometry(
      tip,
      r,
      len,
      main ? 9 : compact ? 4 : 5,
      1,
      true,
    );
    const uvs = geo.getAttribute('uv');
    for (let j = 0; j < uvs.count; j++)
      uvs.setXY(j, uvs.getX(j), uvs.getY(j) * Math.min(3, len / (r * 6)));
    const c = a.clone().lerp(b, 0.5);
    branches.push(
      geo
        .applyQuaternion(
          new Quaternion().setFromUnitVectors(up, delta.normalize()),
        )
        .translate(c.x, c.y, c.z),
    );
  }
  function spray(
    base: Vector3,
    axis: Vector3,
    width: number,
    rotation: number,
  ) {
    const transverse = new Vector3()
      .crossVectors(axis, up)
      .normalize()
      .applyAxisAngle(axis.clone().normalize(), rotation);
    const i = positions.length / 3;
    const shade = 0.59 + rand() * 0.85;
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      const p = base
        .clone()
        .addScaledVector(axis, v)
        .addScaledVector(transverse, (u - 0.5) * width);
      const n = p.clone().sub(new Vector3(0, (root + 1) * 0.5, 0));
      n.y += 0.14;
      n.normalize();
      const l = (0.63 + v * 0.66) * shade * (0.66 + p.y * 0.51);
      positions.push(p.x, p.y, p.z);
      normals.push(n.x, n.y, n.z);
      colors.push(l * (0.83 + v * 0.21), l, l * (0.94 - v * 0.05));
      uv.push(u, v);
    }
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  if (!shrub) {
    const foot = fork.clone().multiplyScalar(0.22);
    limb(new Vector3(), foot, trunk * 1.63, trunk * 1.07, true);
    limb(foot, fork, trunk * 1.07, trunk * 0.76, true);
    if (!compact)
      for (let i = 0; i < 5; i++) {
        const angle = i * 2.4;
        limb(
          foot,
          new Vector3(0.068 * Math.sin(angle), 0.004, 0.068 * Math.cos(angle)),
          0.013,
          0.003,
        );
      }
  } else limb(new Vector3(), fork, trunk, trunk * 0.77);
  limb(fork, top, trunk * 0.8, 0.006, true);
  // At garden distances fine branch tips are subpixel. Keep the full
  // trunk silhouette and fork in the far cell, drop the small lateral twigs.
  const distantWood = shrub
    ? undefined
    : joinBoxes(branches.map((branch) => branch.clone()));
  const n = shrub ? 7 : compact ? 10 : 15;
  const twigCount = shrub ? 2 : compact ? 3 : 4;
  const fans = compact ? 3 : 5;
  for (let j = 0; j < n; j++) {
    const t = j / n;
    const a = j * 2.39996 + rand() * 0.32;
    // Distinct crown profiles, with off-axis leaders instead of cones.
    const round = 1 - Math.pow((t - 0.37) * 1.34, 2);
    const r =
      (0.265 + rand() * 0.136) * Math.sqrt(round) * (seed % 3 === 0 ? 0.85 : 1);
    const joint = fork.clone().lerp(top, t * 0.9);
    const center = new Vector3(
      Math.cos(a) * r,
      root + (1 - root) * (0.21 + t * 0.65 + rand() * 0.09),
      Math.sin(a) * r,
    );
    const elbow = joint.clone().lerp(center, 0.53);
    elbow.y -= 0.072 * rand();
    elbow.x += Math.sin(a) * 0.038;
    elbow.z -= Math.cos(a) * 0.038;
    if (!shrub || !compact) {
      limb(joint, elbow, 0.012, 0.007);
      limb(elbow, center, 0.007, 0.003);
    }
    for (let k = 0; k < twigCount; k++) {
      const angle = a + k * 2.4 + rand() * 0.5;
      const tip = center
        .clone()
        .add(
          new Vector3(
            Math.cos(angle) * 0.092,
            (rand() - 0.4) * 0.15,
            Math.sin(angle) * 0.092,
          ),
        );
      if (!compact) limb(center, tip, 0.004, 0.001);
      for (let f = 0; f < fans; f++) {
        const theta = angle + f * 2.4;
        const dir = new Vector3(
          Math.sin(theta),
          rand() * 2.15 - 0.56,
          Math.cos(theta),
        ).setLength(
          (shrub ? 0.305 : compact ? 0.265 : 0.2) * (0.72 + rand() * 0.57),
        );
        spray(
          tip,
          dir,
          dir.length() * (0.96 + rand() * 0.46),
          rand() * Math.PI,
        );
      }
    }
  }
  const canopy = new BufferGeometry();
  canopy.setAttribute('position', new Float32BufferAttribute(positions, 3));
  canopy.setAttribute('color', new Float32BufferAttribute(colors, 3));
  canopy.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  canopy.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  canopy.setIndex(indices);
  const wood = joinBoxes(branches);
  canopy.computeBoundingBox();
  const bounds = canopy.boundingBox!;
  const span =
    Math.max(-bounds.min.x, bounds.max.x, -bounds.min.z, bounds.max.z) * 2;
  const height = bounds.max.y;
  for (const part of [canopy, wood]) part.scale(1 / span, 1 / height, 1 / span);
  distantWood?.scale(1 / span, 1 / height, 1 / span);
  // Retain sprays along each twig. The other quads fold into their bases
  // before we switch index buffers, even when a cell straddles the LOD boundary.
  const vertex = canopy.getAttribute('position');
  const offset = new Float32BufferAttribute(
    new Float32Array(vertex.count * 3),
    3,
  );
  const sparse: number[] = [];
  const a = new Vector3(),
    base = new Vector3();
  for (let q = 0; q < vertex.count / 4; q++) {
    if (q % fans < 2) {
      for (let k = 0; k < 6; k++) sparse.push(indices[6 * q + k]!);
      continue;
    }
    const i = q * 4;
    base
      .fromBufferAttribute(vertex, i)
      .lerp(a.fromBufferAttribute(vertex, i + 1), 0.5);
    for (let k = i; k < i + 4; k++) {
      a.fromBufferAttribute(vertex, k).sub(base);
      offset.setXYZ(k, a.x, a.y, a.z);
    }
  }
  canopy.setAttribute('leafOffset', offset);
  const far = new BufferGeometry();
  for (const [name, attr] of Object.entries(canopy.attributes))
    far.setAttribute(name, attr);
  far.setIndex(sparse);
  return { canopy, wood, far, distantWood };
}

export function addGrove(
  group: Group,
  trees: Tree[],
  leaves: Material,
  bark: Material,
  compact: boolean,
  shrub = false,
  low = false,
) {
  const rand = seededRandom(141);
  const shape = new Object3D();
  const varieties = shrub ? 1 : 3;
  const shapes: ReturnType<typeof broadleaf>[] = [];
  const cells = shrub
    ? spatialCells(
        trees,
        16,
        (t) => t.x + 8,
        (t) => t.z,
      )
    : spatialCells(
        trees,
        compact ? 24 : 12,
        (t) => t.x,
        (t) => t.z,
      );
  for (const [index, batch] of cells.entries()) {
    const j = index % varieties;
    const { canopy, wood, far, distantWood } = (shapes[j] ??= broadleaf(
      616 + j * 73,
      compact || shrub,
      shrub,
    ));
    const crown = new InstancedMesh(canopy, leaves, batch.length);
    const stems = new InstancedMesh(wood, bark, batch.length);
    if (distantWood) treeLevels.set(stems, { near: wood, far: distantWood });
    treeLevels.set(crown, { near: low ? far : canopy, far });
    if (low) crown.geometry = far;
    batch.forEach(({ x, z, size, height }, i) => {
      shape.position.set(x, 0, z);
      shape.scale.set(size, height, size);
      shape.rotation.y = rand() * Math.PI * 2;
      shape.updateMatrix();
      stems.setMatrixAt(i, shape.matrix);
      crown.setMatrixAt(i, shape.matrix);
      const tint = new Color().setHSL(
        0.196 + rand() * 0.071,
        0.27 + rand() * 0.16,
        0.125 + rand() * 0.093,
      );
      crown.setColorAt(i, tint);
    });
    for (const m of [crown, stems]) {
      m.receiveShadow = true;
      m.castShadow = !shrub || !compact;
      m.renderOrder = m === crown ? 2 : 1;
      group.add(m);
    }
  }
}
