import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  TorusGeometry,
  Quaternion,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { box, joinBoxes, mesh } from './meshes';
import { seededRandom } from './seeded-random';

// A single indexed mesh for the small objects. Vertex tints keep individual
// books, ceramics, stems and leaves from each needing a material and draw.
class Details {
  constructor(private readonly rows = 4) {}
  parts: BufferGeometry[] = [];
  add(g: BufferGeometry, tint: number | Color, light = 1) {
    const n = g.getAttribute('position').count;
    const rgb = new Color(tint).multiplyScalar(light);
    const color = new Float32BufferAttribute(new Float32Array(n * 3), 3);
    for (let i = 0; i < n; i++) color.setXYZ(i, rgb.r, rgb.g, rgb.b);
    g.setAttribute('color', color);
    this.parts.push(g);
  }
  stem(a: Vector3, b: Vector3, thickness: number, tint: number) {
    const line = b.clone().sub(a);
    const g = new CylinderGeometry(
      thickness * 0.63,
      thickness,
      line.length(),
      5,
      1,
      true,
    );
    const mid = b.clone().lerp(a, 0.5);
    g.applyQuaternion(
      new Quaternion().setFromUnitVectors(
        new Vector3(0, 1, 0),
        line.normalize(),
      ),
    );
    this.add(g.translate(mid.x, mid.y, mid.z), tint);
  }
  leaf(
    start: Vector3,
    yaw: number,
    span: number,
    width: number,
    lift: number,
    shade: Color,
  ) {
    const xyz: number[] = [],
      uv: number[] = [],
      colors: number[] = [],
      faces: number[] = [];
    const cos = Math.cos(yaw),
      sin = Math.sin(yaw);
    for (let i = 0; i <= this.rows; i++) {
      const t = i / this.rows,
        arc = Math.sin(Math.PI * t);
      const reach = t * span,
        w = width * (0.018 + Math.pow(arc, 0.72));
      for (const side of [-1, 0, 1]) {
        const y =
          lift * t +
          span * (0.24 * arc - 0.22 * t * t) +
          w * (side === 0 ? 0.18 : side * 0.12);
        xyz.push(
          start.x + cos * reach - side * w * sin,
          start.y + y,
          start.z + sin * reach + side * w * cos,
        );
        uv.push((side + 1) * 0.5, t);
        const light =
          (0.43 + 0.83 * t) * (side === 0 ? 1.35 : side < 0 ? 0.88 : 1);
        colors.push(shade.r * light, shade.g * light, shade.b * light);
        if (i && side < 1) {
          const j = i * 3 + side + 1;
          faces.push(j - 3, j - 2, j, j - 2, j + 1, j);
        }
      }
    }
    const g = new BufferGeometry();
    g.setIndex(faces);
    g.setAttribute('position', new Float32BufferAttribute(xyz, 3));
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    this.parts.push(g);
  }
  finish(material: Material) {
    return mesh(joinBoxes(this.parts), material);
  }
}

// Plant proportions are normalised before the editor's object transform.
export function indoorPlant(tint: Color, material: Material, compact: boolean) {
  const model = new Details(compact ? 2 : 4),
    rand = seededRandom(117);
  model.add(
    new CylinderGeometry(0.333, 0.333, 0.02, 20).translate(0, 0.332, 0),
    0x42332a,
  );
  const trunk = new Vector3(0.026, 0.62, -0.025);
  model.stem(new Vector3(0, 0.32, 0), trunk, 0.028, 0x705338);
  for (let i = 0; i < 11; i++) {
    const theta = i * 2.4;
    const r = 0.24 - 0.016 * i;
    const start = trunk.clone().multiplyScalar(0.65 + i * 0.033);
    const top = new Vector3(
      Math.cos(theta) * r,
      0.59 + i * 0.029,
      Math.sin(theta) * r,
    );
    model.stem(start, top, 0.012, 0x6c6036);
    for (let k = 0; k < (compact ? 5 : 8); k++) {
      const a = theta + k * 2.4;
      const stem = top.clone().lerp(start, 0.055 * k);
      const light = 0.44 + rand() * 0.77;
      model.leaf(
        stem,
        a,
        0.16 + 0.078 * rand(),
        0.064 + 0.041 * rand(),
        0.115 * rand() - 0.035,
        tint.clone().multiplyScalar(light),
      );
    }
  }
  return model.finish(material);
}

export function shelfObjects(
  w: number,
  d: number,
  h: number,
  count: number,
  panel: number,
  board: number,
  material: Material,
) {
  const step = (h - board) / count,
    space = step - board;
  if (w < 1.35 || space < 0.2 || d < 0.19 || count > 8) return;
  const result = new Details(),
    rand = seededRandom(643);
  const s = Math.min(1, w / 2.2, space / 0.33, (d - panel) / 0.28);
  const tints = [
    0xe6dbc1, 0x5e4942, 0xe1d2b8, 0x9b7550, 0x526455, 0xe4d9cf, 0xc29e71,
    0x3c3836,
  ];
  for (let i = 0; i < count; i++) {
    const y = board + step * i,
      z = d * 0.11;
    const spine = (offset: number, n: number) => {
      let x = w * offset;
      for (let j = 0; j < n; j++) {
        const height = (0.19 + rand() * 0.125) * s,
          width = (0.022 + rand() * 0.03) * s,
          depth = 0.16 * s;
        const center = x + width / 2;
        result.add(
          box(width, height, depth, center, y + height / 2, z),
          tints[(j + i * 2) % 8]!,
        );
        for (const f of [0.19, 0.77, 0.82]) {
          result.add(
            box(
              width * 0.78,
              0.004 * s,
              0.001,
              center,
              y + height * f,
              z + depth / 2,
            ),
            j % 2 ? 0xd6c29b : 0x77614c,
          );
        }
        x += width + 0.003 * s;
      }
    };
    const pottery = (x: number, style: number, base = y) => {
      const outline =
        style === 0
          ? [
              [0, 0],
              [0.07, 0],
              [0.112, 0.05],
              [0.126, 0.112],
              [0.116, 0.109],
              [0.1, 0.054],
              [0.061, 0.014],
              [0, 0.014],
            ]
          : [
              [0, 0],
              [0.053, 0],
              [0.067, 0.052],
              [0.064, 0.094],
              [0.038, 0.132],
              [0.031, 0.178],
              [0.034, 0.187],
              [0.025, 0.187],
              [0.024, 0.149],
              [0, 0.13],
            ];
      result.add(
        new LatheGeometry(
          outline.map(([a, b]) => new Vector2(a! * s, b! * s)),
          16,
        ).translate(w * x, base, z),
        style === 0 ? 0xb29c7a : 0xdac2a4,
      );
    };
    const plant = (offset: number) => {
      const x = offset * w;
      result.add(
        new CylinderGeometry(0.08 * s, 0.058 * s, 0.117 * s, 14).translate(
          x,
          y + 0.0585 * s,
          z,
        ),
        0xa9a48b,
      );
      for (let k = 0; k < 18; k++) {
        const a = k * 2.39;
        result.leaf(
          new Vector3(x, y + 0.117 * s, z),
          a,
          (0.065 + rand() * 0.069) * s,
          0.038 * s,
          (rand() * 0.14 - 0.012) * s,
          new Color(k % 2 ? 0x5b8040 : 0x809854),
        );
      }
      if (i > 0 && d > 0.23 && d < 0.5) {
        let p = new Vector3(x, y + 0.1 * s, z);
        for (let n = 0; n < 10; n++) {
          const next = new Vector3(
            x + 0.028 * s * Math.sin(n * 0.8),
            y + (0.087 - 0.036 * n) * s,
            d * 0.5 + 0.018,
          );
          result.stem(p, next, 0.003 * s, 0x455b21);
          result.leaf(
            next,
            n % 2 ? 0.33 : 2.8,
            (0.049 + rand() * 0.041) * s,
            0.031 * s,
            -0.033 * s,
            new Color(n % 2 ? 0x445b25 : 0x839656),
          );
          p = next;
        }
      }
    };
    switch (i % 4) {
      case 0:
        spine(0.16, 6);
        pottery(0.045, 0);
        result.add(
          box(0.31 * s, 0.15 * s, 0.196 * s, -0.31 * w, y + 0.075 * s, z),
          0xa18a68,
        );
        result.add(
          box(
            0.082 * s,
            0.026 * s,
            0.004,
            -0.31 * w,
            y + 0.1 * s,
            z + 0.098 * s,
          ),
          0x544632,
        );
        break;
      case 1:
        spine(-0.2, 7);
        for (let j = 0; j < 3; j++)
          result.add(
            box(
              (0.31 - j * 0.015) * s,
              0.029 * s,
              0.18 * s,
              0.245 * w,
              y + (0.5 + j) * 0.029 * s,
              z,
            ),
            tints[5 - j]!,
          );
        pottery(0.245, 1, y + 0.087 * s);
        result.add(
          new TorusGeometry(0.068 * s, 0.023 * s, 6, 18).translate(
            -0.36 * w,
            y + 0.091 * s,
            z,
          ),
          0xdbc7ad,
        );
        break;
      case 2:
        plant(0.36);
        spine(-0.43, 4);
        pottery(0.09, 1);
        pottery(-0.18, 0);
        break;
      case 3:
        spine(0.28, 7);
        pottery(0.18, 1);
        plant(-0.365);
        result.add(
          box(0.188 * s, 0.26 * s, 0.018 * s, -w * 0.168, y + 0.13 * s, z),
          0x624933,
        );
        result.add(
          box(
            0.166 * s,
            0.24 * s,
            0.004 * s,
            -w * 0.168,
            y + 0.13 * s,
            z + 0.01 * s,
          ),
          0xe4d8bc,
        );
        result.add(
          new CylinderGeometry(0.051 * s, 0.051 * s, 0.004, 16)
            .rotateX(Math.PI / 2)
            .translate(-w * 0.168, y + 0.145 * s, z + 0.013 * s),
          0x988064,
        );
        break;
    }
  }
  return result.finish(material);
}
