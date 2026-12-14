import {
  BackSide,
  Box3,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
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
import { landscapeOptions, sunlight } from '../schema/landscape';
import { disposeGeometry, horizontalGeometry } from './meshes';
import { plant, seededRandom, leafColor } from './vegetation';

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
      }`,
    }),
  );
  sphere.frustumCulled = false;
  sphere.renderOrder = -10;
  return sphere;
}

// Keep decorative planting outside the building envelope and out of camera fit.
export function planting(w: number, d: number, count: number) {
  const rand = seededRandom(392);
  return Array.from({ length: count }, (_, i) => {
    const a = 0.34 + i * 2.399963;
    const x = Math.cos(a),
      z = Math.sin(a);
    const size = 2.35 + rand() * 1.9,
      margin = size * 0.6 + 1.8 + rand() * 4.5;
    const distance = Math.min(
      (w / 2 + margin) / Math.abs(x),
      (d / 2 + margin) / Math.abs(z),
    );
    return {
      x: x * distance,
      z: z * distance,
      size,
      height: size * (1.13 + rand() * 0.5),
    };
  });
}

function grass(width: number, depth: number) {
  const rand = seededRandom(152),
    positions: number[] = [],
    colors: number[] = [];
  for (let i = 0; i < 10500; i++) {
    const along = rand() - 0.5,
      side = rand() > 0.5 ? 1 : -1,
      margin = 0.1 + rand() ** 1.5 * 9;
    const lateral = rand() < depth / (width + depth);
    const px = lateral ? side * (width / 2 + margin) : along * (width + 18);
    const pz = lateral ? along * (depth + 18) : side * (depth / 2 + margin);
    const height = 0.025 + rand() * 0.042;
    for (let j = 0; j < 3; j++) {
      const a = rand() * Math.PI * 2,
        x = px + rand() * 0.05,
        z = pz + rand() * 0.05;
      const dx = Math.cos(a) * 0.012,
        dz = Math.sin(a) * 0.012;
      positions.push(
        x - dx,
        0,
        z - dz,
        x + dx,
        0,
        z + dz,
        x + dz * 3,
        height,
        z - dx * 3,
      );
      colors.push(0.44, 0.56, 0.38, 0.72, 0.67, 0.4, 1.56, 1.52, 0.86);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export class LandscapeScene {
  readonly root = new Group();
  readonly sky = skyDome();
  private bed = new Group();
  private bark = new MeshStandardMaterial({ color: 0x725034, roughness: 1 });
  private leaves = new MeshStandardMaterial({
    color: leafColor,
    vertexColors: true,
    roughness: 0.95,
  });
  private blades = new MeshStandardMaterial({
    color: 0x80a94c,
    vertexColors: true,
    side: DoubleSide,
    roughness: 1,
  });
  private key = '';
  private readonly compact: boolean;
  constructor(compact = false) {
    this.compact = compact;
    this.root.add(this.sky, this.bed);
  }
  light(meta: HouseFile['meta'], night: boolean) {
    this.sky.material.uniforms.lightDir!.value.set(...sunlight(meta));
    this.sky.material.uniforms.night!.value = Number(night);
  }
  update(house: HouseFile, bounds: Box3, y: number) {
    const { lawn, trees } = landscapeOptions(house.meta);
    const site = new Box3();
    for (const wall of house.walls)
      for (const [x, z] of [wall.start, wall.end])
        site.expandByPoint(new Vector3(x, 0, z));
    for (const room of house.rooms)
      for (const [x, z] of room.polygon)
        site.expandByPoint(new Vector3(x, 0, z));
    for (const strip of house.site ?? [])
      for (const [x, z] of siteOutline(strip))
        site.expandByPoint(new Vector3(x, 0, z));
    if (site.isEmpty()) site.copy(bounds);
    const c = site.getCenter(new Vector3()),
      size = site.getSize(new Vector3());
    this.bed.position.set(c.x, y, c.z);
    const w = Math.max(2, size.x),
      d = Math.max(2, size.z);
    const key = JSON.stringify([w, d, lawn, trees]);
    if (key === this.key) return;
    this.key = key;
    disposeGeometry(this.bed);
    this.bed.clear();
    this.root.add(this.bed);
    for (const [i, tree] of planting(w, d, trees).entries()) {
      const crown = plant(
        'tree',
        this.leaves,
        this.bark,
        this.bark,
        100 + i,
        this.compact,
      );
      crown.position.set(tree.x, 0, tree.z);
      crown.scale.set(tree.size, tree.height, tree.size);
      this.bed.add(crown);
    }
    if (lawn) {
      const blades = new Mesh(grass(w, d), this.blades);
      blades.receiveShadow = true;
      this.bed.add(blades);
    }
  }
  dispose() {
    disposeGeometry(this.root);
    this.sky.material.dispose();
    this.bark.dispose();
    this.leaves.dispose();
    this.blades.dispose();
  }
}
