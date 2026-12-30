import { describe, expect, it } from 'vitest';
import { Box3, Mesh, MeshBasicMaterial, Vector3, Raycaster } from 'three';
import { createMaterials, disposeMaterials } from './materials';
import { stairTransform } from '../schema/stair-layout';
import { applyColorToLevelWalls } from '../editor2d/edits';
import source from '../../public/samples/nha-6x20-loi-vao-tang-2.json';
import { parseHouseFile } from '../schema/house-file';
import { railMesh, railPaths } from './railing';
import { stairWallSides } from '../schema/rail-layout';
import { landingRail } from './turned-wood';
import { HouseScene } from './house-scene';
const house = parseHouseFile(source);
// Exercise the historical timber option independently of the sample's finish.
for (const stair of house.stairs) stair.railing = 'traditional';
const inside = house.stairs.find((s) => s.style === 'u-shape')!;
const front = house.stairs.find((s) => s.id === 'thang-mat-tien')!;
const wood = new MeshBasicMaterial();

describe('turned timber staircase', () => {
  it('does not build a railing for a missing flight or disabled style', () => {
    expect(railMesh(front, 0, wood)).toBeUndefined();
    expect(railMesh({ ...front, width: 0 }, 2, wood)).toBeUndefined();
    expect(railMesh({ ...front, length: 1e-12 }, 2, wood)).toBeUndefined();
    expect(railMesh({ ...front, railing: undefined }, 2, wood)).toBeUndefined();
  });
  it('removes only the two wall runs while preserving the inner rail and exposed side', () => {
    const sides = stairWallSides(inside, house.walls);
    expect(sides).toEqual(['left', 'back']);
    const [outer, inner] = railPaths(inside, 3, sides);
    expect(outer!.length).toBeGreaterThan(inside.flightSteps!);
    expect(outer!.every((p) => p.x > 1)).toBe(true);
    expect(inner).toEqual(railPaths(inside, 3)[1]);
    expect(
      stairWallSides({ ...inside, railSide: 'both' }, house.walls),
    ).toEqual([]);
    expect(stairWallSides({ ...inside, rotationDeg: 0 }, house.walls)).toEqual(
      [],
    );
    expect(
      stairWallSides(
        { ...inside, position: [inside.position[0] + 0.3, inside.position[1]] },
        house.walls,
      ),
    ).toEqual(['left']);
    expect(
      stairWallSides(
        inside,
        house.walls.filter((w) => w.levelId === inside.levelId),
      ),
    ).toEqual([]);
    expect(
      stairWallSides(
        inside,
        house.walls.map((w) => ({ ...w, start: w.end, end: w.start })),
      ),
    ).toEqual(sides);
  });

  it('restores the wall-side handrail on rotation and removes it again on undo', () => {
    const scene = new HouseScene(house);
    try {
      const count = () =>
        (
          scene.model.getObjectByName('stair:' + inside.id)!.children[1] as Mesh
        ).geometry.getAttribute('position').count;
      const previous = count();
      scene.update({
        ...house,
        stairs: [{ ...inside, rotationDeg: 45 }, front],
      });
      expect(count()).toBeGreaterThan(previous);
      scene.update(house);
      expect(count()).toBe(previous);
    } finally {
      scene.dispose();
    }
  });

  it('positions the two returns on either side of the centre well and allows mirroring', () => {
    const paths = railPaths(inside, 3);
    const mirrored = railPaths({ ...inside, mirrored: !inside.mirrored }, 3);
    expect(paths).toHaveLength(2);
    paths.forEach((points, i) =>
      points.forEach((p, j) => {
        const q = mirrored[i]![j]!;
        expect(q.x).toBeCloseTo(-p.x);
        expect(q.z).toBeCloseTo(p.z);
        expect(q.y).toBeCloseTo(p.y);
        expect(Math.abs(p.x)).toBeLessThan(inside.width / 2);
        if (i === 1) expect(Math.abs(p.x)).toBeGreaterThan(inside.gap! / 2);
      }),
    );
  });
  it.each(['straight', 'l-shape', 'u-shape', 'spiral'] as const)(
    'places the finials above the grip of %s stairs in either direction',
    (style) => {
      for (const rise of [-3, 3]) {
        const stair = { ...inside, style };
        const rail = railMesh(stair, rise, wood)!;
        rail.geometry.computeBoundingBox();
        const bounds = rail.geometry.boundingBox!;
        expect(bounds.max.y).toBeCloseTo(3 + inside.railHeight! * 1.22);
        expect(bounds.min.y).toBeCloseTo(3 / inside.steps!);
        expect(
          rail.geometry.getAttribute('position').array.every(Number.isFinite),
        ).toBe(true);
        rail.geometry.dispose();
      }
    },
  );
  it('respects the selected handrail side and the dimensions of a separate landing', () => {
    const left = railMesh({ ...front, railSide: 'left' }, 2, wood)!;
    left.geometry.computeBoundingBox();
    expect(left.geometry.boundingBox!.max.x).toBeLessThan(0);
    const panel = landingRail(1.4, 0.15, 1.22, wood);
    panel.geometry.computeBoundingBox();
    const bounds = panel.geometry.boundingBox!;
    expect(bounds.max.y).toBeCloseTo(1.22);
    expect(bounds.max.x).toBeCloseTo(0.7);
    expect(bounds.min.x).toBeCloseTo(-0.7);
    expect(bounds.min.y).toBeCloseTo(0);
    left.geometry.dispose();
    panel.geometry.dispose();
  });
  it('rotates steps and handrails together and recolours only the wood without rebuilding it', () => {
    const scene = new HouseScene(house);
    try {
      const name = 'stair:' + front.id;
      const group = scene.model.getObjectByName(name)!;
      const rail = group.children[1] as Mesh;
      const previous = rail.material;
      const steps = (group.children[0] as Mesh).material;
      scene.update({
        ...house,
        stairs: [inside, { ...front, rotationDeg: 37.5, railColor: '#60341f' }],
      });
      expect(scene.model.getObjectByName(name)).toBe(group);
      expect(group.rotation.y).toBeCloseTo((-37.5 * Math.PI) / 180);
      expect(group.children[1]).toBe(rail);
      expect(rail.material).not.toBe(previous);
      expect((group.children[0] as Mesh).material).toBe(steps);
    } finally {
      scene.dispose();
    }
  });
});

describe('modern glass guards', () => {
  const model = parseHouseFile(source);
  const stairs = model.stairs[0]!;

  it.each(['straight', 'l-shape', 'u-shape', 'spiral'] as const)(
    'builds transparent panels and separate opaque hardware for %s in both directions',
    (style) => {
      const materials = createMaterials();
      try {
        for (const rise of [3, -3]) {
          const stair = { ...stairs, style, mirrored: rise < 0 };
          const rail = railMesh(
            stair,
            rise,
            materials.windowFrame,
            [],
            materials,
          )!;
          const glass = rail.getObjectByName('rail-glass') as Mesh;
          expect(glass.material).toBe(materials.railGlass);
          expect(materials.railGlass).toMatchObject({
            transparent: true,
            depthWrite: false,
          });
          expect(glass.castShadow).toBe(false);
          expect(rail.material).toBe(materials.windowFrame);
          expect(new Box3().setFromObject(rail).max.y).toBeCloseTo(
            3 + stair.railHeight!,
          );
          rail.traverse((o) => {
            if (o instanceof Mesh) {
              expect(
                o.geometry
                  .getAttribute('position')
                  .array.every(Number.isFinite),
              ).toBe(true);
              o.geometry.dispose();
            }
          });
        }
      } finally {
        disposeMaterials(materials);
      }
    },
  );

  it('joins the upper return to the landing and keeps the wall-side paths clear', () => {
    const sides = stairWallSides(stairs, model.walls);
    expect(sides).toEqual(['left', 'back']);
    const [outer, inner] = railPaths(stairs, 3, sides);
    expect(outer!.every((p) => p.x > 1)).toBe(true);
    const last = inner!.at(-1)!;
    const [x, z] = stairTransform(stairs).world([last.x, last.z]);
    const guard = model.furniture.find((f) => f.id === 't2-chan-thang-ben')!;
    expect(x).toBeCloseTo(guard.position[0] - guard.size[1] / 2, 5);
    expect(z).toBeCloseTo(guard.position[1] + guard.size[0] / 2, 5);
    expect(last.y + stairs.railHeight!).toBeCloseTo(3 + guard.size[2]);
    expect(railPaths({ ...stairs, railing: undefined }, 3, sides)).toEqual([]);
  });

  it('picks the transparent panels, preserves the tint and replaces glass with masonry on edit', () => {
    const scene = new HouseScene(model);
    try {
      const id = 't2-lan-can-phai';
      const wall = () => scene.model.getObjectByName('wall:' + id)!;
      const pane = () =>
        wall().getObjectByName('rail-glass') as Mesh | undefined;
      const glass = pane()!;
      expect(glass).toBeInstanceOf(Mesh);
      const ray = new Raycaster(
        new Vector3(5, 3.62, 16.4),
        new Vector3(1, 0, 0),
      );
      expect(scene.pick(ray)).toEqual({ kind: 'walls', id });
      expect(scene.focusPoint(ray)?.x).toBeCloseTo(5.9 - 0.008);
      const painted = applyColorToLevelWalls(model, 'tang-2', '#eeeeee');
      expect(painted.walls.find((w) => w.id === id)?.color).not.toBe('#eeeeee');
      scene.update(applyColorToLevelWalls(painted, 'tang-2', '#335577', true));
      expect(pane()).toBe(glass);
      expect((wall().children[0] as Mesh).material).not.toBe(glass.material);
      scene.update({
        ...model,
        walls: model.walls.map((w) =>
          w.id === id ? { ...w, material: 'son' } : w,
        ),
      });
      expect(pane()).toBeUndefined();
      expect(scene.focusPoint(ray)?.x).toBeCloseTo(5.8);
      scene.update(model);
      expect(pane()).toBeInstanceOf(Mesh);
      for (const f of model.furniture.filter((f) => f.kind === 'glass-railing'))
        expect(
          scene.model
            .getObjectByName('furniture:' + f.id)
            ?.getObjectByName('rail-glass'),
        ).toBeInstanceOf(Mesh);
    } finally {
      scene.dispose();
    }
  });
});
