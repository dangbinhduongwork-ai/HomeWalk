import { Box3, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import type { Material, Object3D, Raycaster } from 'three';
import { detectRooms } from '../editor2d/geometry';
import { GEOMETRY_TOLERANCE, wallLength } from '../schema/geometry';
import type {
  HouseFile,
  Level,
  Opening,
  Point2D,
  Stair,
} from '../schema/house-file';
import type { HouseSelection } from '../schema/house-selection';
import {
  footprintBounds,
  stairFootprint,
  stairSteps,
  wallFootprint,
} from './geometry';
import { createMaterials, finishFor } from './materials';
import {
  box,
  disposeGeometry,
  horizontalGeometry,
  joinBoxes,
  mesh,
  openingMesh,
} from './meshes';
import { openingCut, wallPanels } from './wall-panels';

type Part = { group: Group; signature: string };
type LevelGroup = { group: Group; elevation: number };
type Cutout = {
  bottom: number;
  top: number;
  polygon: Point2D[];
  bounds: ReturnType<typeof footprintBounds>;
};

export class HouseScene {
  readonly scene = new Scene();
  readonly model = new Group();
  #materials = createMaterials();
  #highlight = new MeshStandardMaterial({
    color: 0x43b8ca,
    emissive: 0x146c7c,
    emissiveIntensity: 0.55,
    roughness: 0.75,
  });
  #targets = new WeakMap<Object3D, HouseSelection>();
  #selection?: HouseSelection;
  #levels = new Map<string, LevelGroup>();
  #parts = new Map<string, Part>();
  #inferredFloors = new Map<
    string,
    { signature: string; polygons: Point2D[][] }
  >();
  #changed = false;
  #highestLevel = '';
  #cutaway = false;

  constructor(house: HouseFile) {
    this.scene.add(this.model);
    this.update(house);
  }

  update(house: HouseFile): boolean {
    this.#changed = false;
    const previous = this.#parts;
    this.#parts = new Map();
    const levels = new Map(house.levels.map((level) => [level.id, level]));
    for (const { id, name, elevation } of house.levels) {
      let entry = this.#levels.get(id);
      if (!entry) {
        entry = { group: new Group(), elevation };
        this.#levels.set(id, entry);
        this.model.add(entry.group);
      }
      entry.group.name = name;
      entry.elevation = elevation;
      this.#place(entry.group, this.model, 0, elevation, 0);
    }

    const cutouts = this.#syncStairs(previous, house.stairs, levels);
    const openingsByWall = new Map<string, Opening[]>();
    for (const opening of house.openings) {
      const openings = openingsByWall.get(opening.wallId) ?? [];
      openings.push(opening);
      openingsByWall.set(opening.wallId, openings);
    }
    for (const wall of house.walls) {
      const level = levels.get(wall.levelId);
      const parent = this.#levels.get(wall.levelId)?.group;
      if (!level || !parent) continue;
      const length = wallLength(wall);
      const height = wall.height ?? level.height;
      const angle = Math.atan2(
        wall.end[1] - wall.start[1],
        wall.end[0] - wall.start[0],
      );
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const openings = (openingsByWall.get(wall.id) ?? [])
        .map((opening) => ({
          opening,
          cut: openingCut(length, height, opening),
        }))
        .filter(
          ({ cut }) =>
            cut.right - cut.left > GEOMETRY_TOLERANCE &&
            cut.high - cut.low > GEOMETRY_TOLERANCE,
        )
        .sort(
          (a, b) =>
            a.cut.left - b.cut.left ||
            a.cut.right - b.cut.right ||
            a.cut.low - b.cut.low ||
            a.cut.high - b.cut.high,
        );
      const cuts = openings.map(({ cut }) => cut);
      const material = this.#materials[finishFor(wall.material, 'paint')];
      const target: HouseSelection = { kind: 'walls', id: wall.id };
      const body = this.#sync(
        previous,
        `wall:${wall.id}`,
        [length, height, wall.thickness, cuts],
        (group) => {
          const boxes = wallPanels(length, height, cuts).map(
            ({ left, right, low, high }) =>
              box(
                right - left,
                high - low,
                wall.thickness,
                (left + right) / 2,
                (low + high) / 2,
              ),
          );
          if (boxes.length) group.add(mesh(joinBoxes(boxes), material));
        },
      );
      this.#targets.set(body, target);
      this.#finish(body.children[0], material, target);
      this.#place(body, parent, wall.start[0], 0, wall.start[1], -angle);
      if (level.floorThickness > 0) {
        this.#surface(
          previous,
          `slab-edge:${wall.id}`,
          wallFootprint(wall, angle),
          level,
          cutouts,
          false,
          this.#materials.slabEdge,
          target,
        );
      }

      for (const { opening, cut } of openings) {
        const width = cut.right - cut.left;
        const height = cut.high - cut.low;
        const middle = (cut.left + cut.right) / 2;
        const frame = this.#sync(
          previous,
          `opening:${opening.id}`,
          [opening.type, width, height, wall.thickness],
          (group) => {
            group.add(
              openingMesh(
                opening.type,
                width,
                height,
                wall.thickness,
                this.#materials,
              ),
            );
          },
        );
        this.#targets.set(frame, target);
        const rails = frame.children[0]?.children.find(
          (child) =>
            child instanceof Mesh && child.material !== this.#materials.glass,
        );
        this.#finish(
          rails,
          opening.type === 'window'
            ? this.#materials.windowFrame
            : this.#materials.wood,
          target,
        );
        this.#place(
          frame,
          parent,
          wall.start[0] + cos * middle,
          cut.low,
          wall.start[1] + sin * middle,
          -angle,
        );
      }
    }

    const roomLevels = new Set<string>();
    for (const room of house.rooms) {
      const level = levels.get(room.levelId);
      if (!level) continue;
      roomLevels.add(level.id);
      const target: HouseSelection = { kind: 'rooms', id: room.id };
      this.#surface(
        previous,
        `floor:${room.id}`,
        room.polygon,
        level,
        cutouts,
        false,
        this.#materials[finishFor(room.floorMaterial, 'tile')],
        target,
      );
      this.#surface(
        previous,
        `ceiling:${room.id}`,
        room.polygon,
        level,
        cutouts,
        true,
        this.#materials[finishFor(room.ceilingMaterial, 'paint')],
        target,
      );
    }
    for (const level of house.levels) {
      if (roomLevels.has(level.id)) {
        this.#inferredFloors.delete(level.id);
        continue;
      }
      // Imported wall-only levels can still define closed floor outlines.
      const walls = house.walls.filter((wall) => wall.levelId === level.id);
      const signature = JSON.stringify(
        walls.map(({ start, end }) => [start, end]),
      );
      let inferred = this.#inferredFloors.get(level.id);
      if (inferred?.signature !== signature) {
        inferred = { signature, polygons: detectRooms(walls) };
        this.#inferredFloors.set(level.id, inferred);
      }
      inferred.polygons.forEach((polygon, index) => {
        this.#surface(
          previous,
          `inferred-floor:${level.id}:${index}`,
          polygon,
          level,
          cutouts,
          false,
          this.#materials.concrete,
        );
      });
    }

    for (const { group } of previous.values()) {
      disposeGeometry(group);
      this.#changed = true;
    }
    for (const [id, { group }] of this.#levels) {
      if (levels.has(id)) continue;
      group.removeFromParent();
      this.#levels.delete(id);
      this.#inferredFloors.delete(id);
    }
    this.showThrough(this.#highestLevel, this.#cutaway);
    return this.#changed;
  }

  setSelection(house: HouseFile, selection?: HouseSelection): boolean {
    if (
      this.#selection?.kind === selection?.kind &&
      this.#selection?.id === selection?.id
    )
      return false;
    this.#selection = selection;
    return this.update(house);
  }

  pick(ray: Raycaster): HouseSelection | undefined {
    this.model.updateMatrixWorld(true);
    for (const { object } of ray.intersectObject(this.model)) {
      let node: Object3D | null = object;
      let target: HouseSelection | undefined;
      while (node && node.visible) {
        target ??= this.#targets.get(node);
        node = node.parent;
      }
      if (!node) return target;
    }
    return undefined;
  }

  #syncStairs(
    previous: Map<string, Part>,
    stairs: Stair[],
    levels: Map<string, Level>,
  ): Cutout[] {
    const cutouts: Cutout[] = [];
    for (const stair of stairs) {
      const start = levels.get(stair.levelId);
      const end = levels.get(stair.toLevelId);
      if (!start || !end) continue;
      const rise = end.elevation - start.elevation;
      const lower = rise > 0 ? start : end;
      const parent = this.#levels.get(lower.id)?.group;
      if (
        !parent ||
        Math.abs(rise) <= GEOMETRY_TOLERANCE ||
        stair.length <= GEOMETRY_TOLERANCE ||
        stair.width <= GEOMETRY_TOLERANCE
      )
        continue;

      const group = this.#sync(
        previous,
        `stair:${stair.id}`,
        [rise, stair.width, stair.length],
        (group) => {
          const boxes = stairSteps(rise, stair.length).map(
            ({ depth, height, z }) =>
              box(stair.width, height, depth, 0, height / 2, z),
          );
          group.add(mesh(joinBoxes(boxes), this.#materials.concrete));
        },
      );
      this.#place(
        group,
        parent,
        stair.position[0],
        0,
        stair.position[1],
        -((stair.rotationDeg % 360) * Math.PI) / 180,
      );
      const polygon = stairFootprint(stair);
      cutouts.push({
        bottom: lower.elevation,
        top: Math.max(start.elevation, end.elevation),
        polygon,
        bounds: footprintBounds(polygon),
      });
    }

    return cutouts;
  }

  showThrough(id: string, cutaway = false): void {
    this.#highestLevel = id;
    this.#cutaway = cutaway;
    const highest = this.#levels.get(id)?.elevation ?? Infinity;
    for (const { group, elevation } of this.#levels.values()) {
      group.visible = elevation <= highest;
    }
    const ceilingLevel = cutaway ? this.#levels.get(id)?.group : undefined;
    for (const [key, { group }] of this.#parts) {
      if (key.startsWith('ceiling:'))
        group.visible = group.parent !== ceilingLevel;
    }
  }

  bounds(): Box3 {
    this.model.updateMatrixWorld(true);
    const bounds = new Box3();
    for (const { group } of this.#levels.values()) {
      if (group.visible) bounds.expandByObject(group);
    }
    return bounds;
  }

  dispose(): void {
    disposeGeometry(this.model);
    for (const material of Object.values(this.#materials)) material.dispose();
    this.#highlight.dispose();
    this.#parts.clear();
    this.#levels.clear();
    this.#inferredFloors.clear();
  }

  #surface(
    previous: Map<string, Part>,
    key: string,
    polygon: Point2D[],
    level: Level,
    cutouts: Cutout[],
    ceiling: boolean,
    material: Material,
    target?: HouseSelection,
  ) {
    const origin = polygon[0];
    const parent = this.#levels.get(level.id)?.group;
    if (!origin || !parent) return;
    const height = ceiling ? level.height : 0;
    const elevation = level.elevation + height;
    const depth = ceiling ? 0 : level.floorThickness;
    const { left, right, front, back } = footprintBounds(polygon);
    const holes = cutouts
      .filter(
        ({ bottom, top, bounds }) =>
          elevation - bottom > GEOMETRY_TOLERANCE &&
          elevation <= top + GEOMETRY_TOLERANCE &&
          left < bounds.right &&
          right > bounds.left &&
          front < bounds.back &&
          back > bounds.front,
      )
      .map(({ polygon }) => polygon);
    const group = this.#sync(
      previous,
      key,
      [polygon, depth, holes],
      (group) => {
        const local = (points: Point2D[]): Point2D[] =>
          points.map(([x, z]) => [x - origin[0], z - origin[1]]);
        const geometry = horizontalGeometry(
          local(polygon),
          holes.map(local),
          depth,
          ceiling,
        );
        if (geometry) group.add(mesh(geometry, material, !ceiling));
      },
    );
    if (target) this.#targets.set(group, target);
    this.#finish(group.children[0], material, target);
    this.#place(group, parent, origin[0], height, origin[1]);
  }

  #sync(
    previous: Map<string, Part>,
    key: string,
    inputs: unknown[],
    build: (group: Group) => void,
  ): Group {
    const signature = JSON.stringify(inputs);
    const entry = previous.get(key);
    previous.delete(key);
    if (entry?.signature === signature) {
      this.#parts.set(key, entry);
      return entry.group;
    }
    if (entry) disposeGeometry(entry.group);
    const group = new Group();
    group.name = key;
    build(group);
    this.#parts.set(key, { group, signature });
    this.#changed = true;
    return group;
  }

  #place(
    group: Group,
    parent: Group,
    x: number,
    y: number,
    z: number,
    angle = 0,
  ): void {
    if (group.parent !== parent) {
      parent.add(group);
      this.#changed = true;
    }
    if (
      group.position.x === x &&
      group.position.y === y &&
      group.position.z === z &&
      group.rotation.y === angle
    )
      return;
    group.position.set(x, y, z);
    group.rotation.y = angle;
    this.#changed = true;
  }

  #finish(
    surface: Object3D | undefined,
    material: Material,
    target?: HouseSelection,
  ): void {
    if (
      target &&
      this.#selection?.kind === target.kind &&
      this.#selection.id === target.id
    )
      material = this.#highlight;
    if (surface instanceof Mesh && surface.material !== material) {
      surface.material = material;
      this.#changed = true;
    }
  }
}
