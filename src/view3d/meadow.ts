import {
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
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
        float patina = .5+.17*sin(p.x*.63+p.y*.28)+.14*cos(p.y*.89-.42*p.x)+.1*sin(p.x*1.56+p.y*1.1);
        float grain = 1.;
        #ifdef USE_MAP
          vec3 a=texture2D(map,p*.5,-1.35).rgb;
          vec3 b=texture2D(map,mat2(.12,-.27,.27,.12)*p,-.9).rgb;
          grain=clamp((dot(mix(a,b,patina*.61),vec3(1.9,3.1,.6))-1.06)*1.75+.9,.12,2.5);
        #endif
        float contact=texture2D(contactMap,vec2(.5)+p/${span}.0).r;
        diffuseColor.rgb*=mix(vec3(.042,.074,.014),vec3(.188,.224,.064),patina)*grain*contact;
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
        const radius = size * 0.68;
        const fade = ctx.createRadialGradient(x, z, 0, x, z, radius);
        fade.addColorStop(0, 'rgba(0,0,0,.87)');
        fade.addColorStop(0.21, 'rgba(0,0,0,.43)');
        fade.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fade;
        ctx.fillRect(x - radius, z - radius, radius * 2, radius * 2);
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
) {
  const rand = seededRandom(932);
  const positions: number[] = [],
    colors: number[] = [],
    normals: number[] = [];
  for (const [px, pz] of grassPatches(layout, compact)) {
    const height = 0.036 + rand() * 0.105;
    const light = 0.62 + rand() * 0.72;
    for (let j = 0; j < (compact ? 3 : 6); j++) {
      const x = px + (rand() - 0.5) * 0.19,
        z = pz + (rand() - 0.5) * 0.19;
      const angle = rand() * Math.PI * 2,
        dx = 0.009 * Math.cos(angle),
        dz = 0.009 * Math.sin(angle);
      const len = height * (0.58 + rand() * 0.55);
      positions.push(
        x - dx,
        0,
        z - dz,
        x + dx,
        0,
        z + dz,
        x + dz * 3 + 0.012,
        len,
        z - dx * 3,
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
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return mesh;
}
export function bladeMaterial() {
  return new MeshLambertMaterial({
    color: 0x94a44c,
    side: DoubleSide,
    vertexColors: true,
  });
}
