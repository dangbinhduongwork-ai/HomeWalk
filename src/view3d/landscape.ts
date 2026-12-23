import {
  BackSide,
  type Texture,
  BoxGeometry,
  Color,
  InstancedMesh,
  IcosahedronGeometry,
  Object3D,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { HouseFile, Point2D } from '../schema/house-file';
import { stairCutouts } from '../schema/surfaces';
import { siteOutline } from '../schema/site';
import { sunlight } from '../schema/landscape';
import { horizontalGeometry } from './meshes';
import { visibleInstances, treeLevels } from './walk/visibility';
import { seededRandom } from './seeded-random';
import { addGrove, barkMaterial, canopyMaterial } from './garden-trees';
import { gardenSite, gardenTrees, gardenDetails } from './garden-layout';
import { blades, bladeMaterial, meadowMaterial } from './meadow';
export { planting } from './garden-layout';

// Render just below the design grade to avoid coplanar floor flicker.
export const LAWN_DROP = 0.012;

// The lawn meets the street floor. In a basement cutaway lower it so that
// the rooms can be viewed from above. Leave the stairwell open at grade.
export function groundLayout(house: HouseFile, cutaway: string) {
  const levels = new Map(house.levels.map((level) => [level.id, level]));
  const bottom = Math.min(...house.levels.map((level) => level.elevation));
  const grade = house.levels.some((level) => level.elevation === 0)
    ? 0
    : bottom;
  const elevation = Math.min(grade, levels.get(cutaway)?.elevation ?? grade);
  const holes =
    elevation === bottom
      ? []
      : stairCutouts(house.stairs, levels)
          .filter((cut) => cut.bottom < elevation && cut.top >= elevation)
          .map((cut) => cut.polygon);
  // A depressed yard needs an opening in the grass just as the stair does.
  for (const strip of house.site ?? []) {
    if (
      levels.get(strip.levelId)?.elevation === elevation &&
      Math.min(strip.startHeight, strip.endHeight) < 0
    )
      holes.push(siteOutline(strip));
  }
  return { y: elevation - LAWN_DROP, holes };
}

export function lawnGeometry(
  holes: Point2D[][],
  center: Vector3,
  size: number,
) {
  const local = holes.map((hole) =>
    hole.map(
      ([x, z]): Point2D => [(x - center.x) / size, (z - center.z) / size],
    ),
  );
  return (
    horizontalGeometry(
      [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
        [-0.5, -0.5],
      ],
      local,
      0,
      false,
      [0.5, -0.5],
    ) ?? new BufferGeometry()
  );
}

function skyDome() {
  const sphere = new Mesh(
    new SphereGeometry(1, 40, 24),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: { lightDir: { value: new Vector3() }, night: { value: 0 } },
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.0);
        gl_Position=clip.xyww;
      }`,
      fragmentShader: `
      varying vec3 ray;
      uniform vec3 lightDir;
      uniform float night;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*0.1031);
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 cell=floor(p),f=fract(p);
        f=f*f*(3.0-2.0*f);
        return mix(mix(hash(cell),hash(cell+vec2(1,0)),f.x),
                   mix(hash(cell+vec2(0,1)),hash(cell+vec2(1,1)),f.x),f.y);
      }
      void main(){
        vec3 v=normalize(ray);
        float y=max(v.y,0.);
        float d=length(v-lightDir);
        float sunset=1.-smoothstep(.04,.46,lightDir.y);
        vec3 haze=mix(vec3(.93,1.27,1.58),vec3(2.21,.89,.28),sunset);
        vec3 blue=mix(haze,vec3(.034,.265,.83),pow(min(1.,y*1.9),.42));
        vec2 p=vec2(3.4,5.5)*v.xz/(.14+y);
        float n=.57*noise(p)+.25*noise(p*2.3)+.13*noise(p*5.8)+.05*noise(p*12.);
        float cloud=smoothstep(.49,.78,n)*smoothstep(.015,.17,y);
        blue=mix(blue,mix(vec3(2.95),haze,.5),cloud*.82);
        blue+=vec3(1.,.71,.32)*(.37*exp(-5.*d)+1.15*exp(-28.*d));
        vec3 dark=mix(vec3(.037,.065,.13),vec3(.002,.006,.024),smoothstep(0.,.54,y));
        dark+=vec3(.024,.049,.105)*exp(-12.*d)+cloud*.024;
        vec2 stars=v.xz/(1.+y)*420.;
        dark+=smoothstep(.996,1.,hash(floor(stars)))*(1.-smoothstep(.02,.23,length(fract(stars)-.5)))*smoothstep(.02,.18,y);
        vec3 color=mix(blue,dark,night);
        color+=mix(vec3(10.,8.,4.),vec3(1.35,1.54,1.86),night)*(1.-smoothstep(.019,.022,d));
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        gl_FragColor.rgb+=(ign-.5)/255.;
      }`,
    }),
  );
  sphere.frustumCulled = false;
  // Fill only uncovered pixels after opaque geometry.
  sphere.renderOrder = 10;
  return sphere;
}

// Keep decorative meshes separate from the measured/pickable building.
export class LandscapeScene {
  readonly root = new Group();
  readonly sky = skyDome();
  private readonly bed = new Group();
  private readonly foliage: ReturnType<typeof canopyMaterial>;
  readonly grassDistance = { value: 18 };
  private readonly blades = bladeMaterial(this.grassDistance);
  private readonly flagstone = new MeshStandardMaterial({
    color: 0xb7a993,
    roughness: 0.89,
  });
  private readonly granite = new MeshStandardMaterial({
    color: 0x827b70,
    roughness: 0.98,
  });
  private readonly wood: ReturnType<typeof barkMaterial>;
  readonly meadow: ReturnType<typeof meadowMaterial>;
  filter: ReturnType<typeof visibleInstances> = () => {};
  private key = '';
  private readonly compact: boolean;

  constructor(
    compact: boolean,
    redraw: () => void,
    map: Texture,
    private readonly low = false,
  ) {
    this.foliage = canopyMaterial(map);
    this.compact = compact;
    this.wood = barkMaterial(redraw);
    this.meadow = meadowMaterial(compact, redraw);
    this.root.add(this.sky, this.bed);
  }
  light(meta: HouseFile['meta'], night: boolean) {
    this.sky.material.uniforms.lightDir!.value.set(...sunlight(meta));
    this.sky.material.uniforms.night!.value = Number(night);
  }
  update(house: HouseFile, y: number) {
    const site = gardenSite(house);
    const key = JSON.stringify(site?.layout ?? null);
    if (site) {
      this.bed.position.set(site.x, y, site.z);
      this.meadow.center.set(site.x, site.z);
    }
    if (key === this.key) return;
    this.key = key;
    this.clear();
    this.filter = () => {};
    if (!site) return;
    const { layout } = site;
    const trees = gardenTrees(layout);
    const { slabs, shrubs, rocks } = gardenDetails(layout);
    this.meadow.shade(layout, [...trees, ...shrubs, ...rocks]);
    addGrove(
      this.bed,
      trees,
      this.foliage,
      this.wood.material,
      this.compact,
      false,
      this.low,
    );
    addGrove(
      this.bed,
      shrubs,
      this.foliage,
      this.wood.material,
      this.compact,
      true,
      this.low,
    );
    if (layout.lawn)
      this.bed.add(...blades(layout, this.compact, this.blades, this.low));
    const rand = seededRandom(81);
    const transform = new Object3D();
    if (slabs.length) {
      const stones = new InstancedMesh(
        new BoxGeometry(1, 0.032, 0.445),
        this.flagstone,
        slabs.length * 2,
      );
      slabs.forEach(({ x, z, angle }, i) => {
        const split = 0.42 + rand() * 0.36;
        for (let k = 0; k < 2; k++) {
          const width = k === 0 ? split : 1.24 - split;
          const offset = k === 0 ? (split - 1.24) / 2 : split / 2;
          transform.position.set(
            x + Math.cos(angle) * offset,
            0.002,
            z - Math.sin(angle) * offset,
          );
          transform.rotation.set(0, angle, 0);
          transform.scale.set(width - 0.012, 1, 1);
          transform.updateMatrix();
          stones.setMatrixAt(i * 2 + k, transform.matrix);
          stones.setColorAt(
            i * 2 + k,
            new Color().setScalar(0.72 + 0.34 * rand()),
          );
        }
      });
      stones.receiveShadow = true;
      this.bed.add(stones);
    }
    if (rocks.length) {
      const stone = new IcosahedronGeometry(0.5, 1);
      const p = stone.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i),
          z = p.getZ(i);
        const f = 1 + 0.14 * Math.sin(23 * x - 37 * y + 16 * z);
        p.setXYZ(i, x * f, y * f, z * f);
      }
      stone.computeVertexNormals();
      const cluster = new InstancedMesh(stone, this.granite, rocks.length);
      rocks.forEach(({ x, z, height, size }, i) => {
        transform.scale.set(size, height, size * 0.7);
        transform.position.set(x, 0.06, z);
        transform.rotation.set(0.23, rand() * 6, 0.12);
        transform.updateMatrix();
        cluster.setMatrixAt(i, transform.matrix);
        cluster.setColorAt(i, new Color().setScalar(0.63 + rand() * 0.6));
      });
      cluster.receiveShadow = true;
      cluster.castShadow = !this.compact;
      this.bed.add(cluster);
    }
    this.filter = visibleInstances(this.bed);
  }
  private clear() {
    const shared = new Set<BufferGeometry>();
    for (const node of this.bed.children) {
      if (node instanceof InstancedMesh) {
        const levels = treeLevels.get(node);
        if (levels) {
          shared.add(levels.near);
          shared.add(levels.far);
        }
        node.dispose();
      }
      if (node instanceof Mesh) shared.add(node.geometry);
    }
    for (const geometry of shared) geometry.dispose();
    this.bed.clear();
  }
  dispose() {
    this.clear();
    this.root.removeFromParent();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.wood.material.dispose();
    this.wood.bark.dispose();

    this.foliage.dispose();
    this.blades.dispose();
    this.granite.dispose();
    this.flagstone.dispose();
    this.meadow.dispose();
  }
}
