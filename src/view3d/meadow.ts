import { spatialCells } from './walk/visibility';
import {
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Float32BufferAttribute,
  InstancedMesh,
  Color,
  Object3D,
  MeshLambertMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
} from 'three';
import { seededRandom } from './seeded-random';
import {
  grassPatches,
  gardenDetails,
  GARDEN_RADIUS,
  type GardenLayout,
  type Tree,
} from './garden-layout';

const span = GARDEN_RADIUS * 2 + 6;
export function meadowMaterial(compact: boolean, redraw: () => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = compact ? 512 : 1024;
  const contact = new CanvasTexture(canvas);
  contact.flipY = false;
  const center = new Vector2();
  const material = new MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 3,
  });
  const loader = new TextureLoader();
  const map = loader.load(
    import.meta.env.BASE_URL + 'garden/meadow.webp',
    () => {
      material.map = map;
      material.needsUpdate = true;
      redraw();
    },
  );
  map.wrapS = map.wrapT = RepeatWrapping;
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = compact ? 2 : 4;
  const relief = compact
    ? undefined
    : loader.load(
        import.meta.env.BASE_URL + 'garden/relief.webp',
        (texture) => {
          texture.wrapS = texture.wrapT = RepeatWrapping;
          texture.anisotropy = 4;
          material.normalMap = texture;
          material.normalScale.setScalar(0.68);
          material.needsUpdate = true;
          redraw();
        },
      );
  // The scan has a 2 m repeat. Offset a second rotated sample to break
  // periodicity. Large changes in moisture/colour use garden-space metres.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.gardenCenter = { value: center };
    shader.uniforms.contactMap = { value: contact };
    shader.vertexShader =
      'uniform vec2 gardenCenter; varying vec2 gardenXZ;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ngardenXZ=(modelMatrix*vec4(transformed,1.0)).xz-gardenCenter;',
      );
    shader.fragmentShader =
      'uniform sampler2D contactMap; varying vec2 gardenXZ;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        vec2 p = gardenXZ;
        float patina = .52+.21*sin(p.x*.63+p.y*.28)+.14*cos(p.y*.89-.42*p.x)+.11*sin(p.x*1.56+p.y*1.1);
        float straw=0.;
        float grain = 1.;
        #ifdef USE_MAP
          vec3 a=texture2D(map,p*.5,-1.35).rgb;
          vec3 b=texture2D(map,mat2(.12,-.27,.27,.12)*p,-.9).rgb;
          grain=clamp((dot(mix(a,b,patina*.61),vec3(1.9,3.1,.6))-1.06)*1.48+.87,.17,2.2);
          straw = smoothstep(.205,.38,a.r-.23*a.g)*(.31+.69*patina);
          float tufts=texture2D(map,mat2(.109,.064,-.064,.109)*p).g;
          patina=clamp(patina+(tufts-.24)*.83,.025,.98);
        #endif
        float contact=texture2D(contactMap,vec2(.5)+p/${span}.0).r;
        vec3 lawn=mix(vec3(.033,.066,.016),vec3(.176,.216,.057),patina);
        diffuseColor.rgb*=mix(lawn, vec3(.24,.183,.066),straw*.78)*grain*contact;
      `,
        )
        .replace(
          '#include <lights_fragment_end>',
          `
        #include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= vec3(.4,.47,.56);
        reflectedLight.indirectSpecular *= .32;
      `,
        );
  };
  return {
    material,
    center,
    resize(size: number) {
      relief?.repeat.setScalar(size * 0.5);
    },
    shade(layout: GardenLayout, trees: Tree[]) {
      const ctx = canvas.getContext('2d')!;
      const scale = canvas.width / span;
      ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.width / 2);
      ctx.fillStyle = 'white';
      ctx.fillRect(-span / 2, -span / 2, span, span);
      for (const { x, z, size } of trees) {
        const radius = size * 0.77;
        const fade = ctx.createRadialGradient(x, z, 0, x, z, radius);
        fade.addColorStop(0, 'rgba(0,0,0,.87)');
        fade.addColorStop(0.21, 'rgba(0,0,0,.39)');
        fade.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fade;
        ctx.fillRect(x - radius, z - radius, radius * 2, radius * 2);
      }
      for (const stone of gardenDetails(layout).slabs) {
        ctx.save();
        ctx.translate(stone.x, stone.z);
        ctx.rotate(-stone.angle);
        ctx.fillStyle = 'rgba(33,27,18,.15)';
        for (const r of [0.62, 0.68, 0.74, 0.79])
          ctx.fillRect(-r, -0.32, 2 * r, 0.64);
        ctx.restore();
      }
      ctx.fillStyle = 'rgba(0,0,0,.095)';
      for (const b of layout.blocked) {
        if (b.right - b.left < 0.5 || b.back - b.front < 0.5) continue;
        for (let i = 1; i <= 8; i++) {
          const pad = 0.012 * i * i;
          ctx.fillRect(
            b.left - pad,
            b.front - pad,
            b.right - b.left + 2 * pad,
            b.back - b.front + 2 * pad,
          );
        }
      }
      contact.needsUpdate = true;
    },
    dispose() {
      material.dispose();
      map.dispose();
      relief?.dispose();
      contact.dispose();
    },
  };
}

export function blades(
  layout: GardenLayout,
  compact: boolean,
  material: MeshLambertMaterial,
  low = false,
) {
  const rand = seededRandom(932);
  const positions: number[] = [],
    colors: number[] = [],
    normals: number[] = [];
  // Reuse one clump, rotated, scaled and tinted per patch. Only nearby
  // clumps are submitted while walking. The scan carries the far lawn.
  const points = grassPatches(layout, compact);
  const height = 0.095;
  const light = 1.13;
  for (let j = 0; j < (compact ? 6 : 12); j++) {
    const x = (rand() - 0.5) * 0.23,
      z = (rand() - 0.5) * 0.23;
    const angle = rand() * Math.PI * 2,
      dx = 0.008 * Math.cos(angle),
      dz = 0.008 * Math.sin(angle);
    const len = height * (0.58 + rand() * 0.55);
    positions.push(
      x - dx,
      0,
      z - dz,
      x + dx,
      0,
      z + dz,
      x + dz * 5 + 0.015,
      len,
      z - dx * 5,
    );
    colors.push(
      0.26,
      0.32,
      0.14,
      0.4,
      0.49,
      0.24,
      light * 1.28,
      light * 1.12,
      light * 0.71,
    );
    normals.push(0, 1, 0, 0, 1, 0, dx * 60, 1, dz * 60);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const cells = spatialCells(
    low ? points.filter((_, i) => i % 2 === 0) : points,
    10,
    (p) => p[0],
    (p) => p[1],
  );
  return cells.map((cell) => {
    const mesh = new InstancedMesh(geometry, material, cell.length);
    mesh.name = 'grass-clumps';
    const tuft = new Object3D(),
      tint = new Color();
    cell.forEach(([x, z], i) => {
      tuft.position.set(x, 0, z);
      tuft.rotation.y = rand() * Math.PI * 2;
      const s = 0.64 + rand() * 0.97;
      tuft.scale.set(s, 0.42 + rand() * 0.96, s);
      tuft.updateMatrix();
      mesh.setMatrixAt(i, tuft.matrix);
      const a = 0.64 + rand() * 0.66;
      mesh.setColorAt(
        i,
        tint.setRGB(a * (rand() > 0.89 ? 1.42 : 1), a, 0.78 * a),
      );
    });
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    return mesh;
  });
}
export function bladeMaterial(range: { value: number }) {
  const material = new MeshLambertMaterial({
    color: 0x94a44c,
    side: DoubleSide,
    vertexColors: true,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.bladeRange = range;
    shader.vertexShader =
      'uniform float bladeRange;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
    #include <begin_vertex>
    vec2 root=(modelMatrix * instanceMatrix[3]).xz;
    transformed *= 1. - smoothstep(bladeRange*(13./18.),bladeRange,distance(cameraPosition.xz,root));
   `,
      );
  };
  return material;
}
