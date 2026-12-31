import { snapToEdge } from './walk/edge-snap';
import {
  Box3,
  DoubleSide,
  CircleGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Scene,
} from 'three';
import { InteriorLight, lightWall, wallLightUV } from './interior-light';
import { FloorOcclusion } from './floor-occlusion';
import { siteMaterials } from '../schema/site';
import { buildRoof, roofBounds } from './roof';
import { gardenSite } from './garden-layout';
import { buildSite } from './site-mesh';
import type {
  WebGLRenderer,
  DataTexture,
  Material,
  Object3D,
  Raycaster,
} from 'three';
import { detectRooms, doorSwingSign } from '../schema/plan-geometry';
import {
  GEOMETRY_TOLERANCE,
  slidingTravel,
  stairStart,
  wallLength,
} from '../schema/geometry';
import type {
  FurnitureItem,
  HouseFile,
  Level,
  Opening,
  Point2D,
  Stair,
  Wall,
} from '../schema/house-file';
import type { HouseSelection } from '../schema/house-selection';
import { railMesh } from './railing';
import { levelGlassRail } from './glass-rail';
import { stairWallSides } from '../schema/rail-layout';
import {
  DEFAULT_RAIL_COLOR,
  furniturePreset,
  normalizeFurnitureKind,
} from '../schema/furniture';
import { furnitureMesh } from './furniture-meshes';
import {
  holesAt,
  openHoles,
  stairCutouts,
  type Cutout,
} from '../schema/surfaces';
import { wallFootprint } from '../schema/model-geometry';
import {
  createFinishMaterial,
  createMaterials,
  disposeMaterials,
  finishFor,
  type Finish,
} from './materials';
import {
  box,
  disposeGeometry,
  horizontalGeometry,
  joinBoxes,
  mesh,
  openingMesh,
  stairMesh,
} from './meshes';
import { createWallAoGroup, wallJunctionOffsets } from './wall-ao';
import { openingCut, wallPanels } from '../schema/wall-panels';

type Part = { group: Group; signature: string };
type LevelGroup = { group: Group; elevation: number };
export class HouseScene {
  readonly scene = new Scene();
  readonly model = new Group();
  #materials: ReturnType<typeof createMaterials>;
  get foliageMap() {
    return this.#materials.leaves.map;
  }
  get groundTextures() {
    return this.#materials.textures?.ground;
  }
  #customMaterials = new Map<string, MeshStandardMaterial>();
  #usedMaterials = new Set<string>();
  #floorShade = new FloorOcclusion();
  #bounce = new InteriorLight();
  #night = false;
  setNight(enabled: boolean) {
    this.#night = enabled;
    for (const material of this.#customMaterials.values())
      if (material.lightMap) material.lightMapIntensity = enabled ? 0.13 : 1;
  }
  #highlight = new MeshStandardMaterial({
    color: 0x43b8ca,
    emissive: 0x146c7c,
    emissiveIntensity: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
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
  #exterior = false;
  #isolated?: ReadonlySet<string>;
  #cutaway = false;
  #stairLevels = new Map<string, readonly [string, string]>();
  #levelElevations = new Map<string, number>();
  #sliders: {
    panel: Object3D;
    travel: number;
    levelId: string;
    x: number;
    z: number;
    cos: number;
    sin: number;
    halfWidth: number;
  }[] = [];

  readonly #compact: boolean;
  constructor(
    house: HouseFile,
    onTextureReady?: () => void,
    compact = false,
    renderer?: WebGLRenderer,
  ) {
    this.#compact = compact;
    this.#materials = createMaterials(onTextureReady, compact, renderer);
    this.scene.add(this.model);
    this.update(house);
  }

  update(house: HouseFile): boolean {
    this.#changed = false;
    this.#sliders = [];
    this.#stairLevels = new Map(
      house.stairs.map((s) => [s.id, [s.levelId, s.toLevelId] as const]),
    );
    this.#levelElevations = new Map(
      house.levels.map((l) => [l.id, l.elevation]),
    );
    this.#floorShade.update(house);
    this.#bounce.update(house);
    this.#usedMaterials.clear();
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

    const cutouts = this.#syncStairs(
      previous,
      house.stairs,
      levels,
      house.walls,
    );
    this.#syncFurniture(previous, house.furniture, levels);
    const extensions = gardenSite(house)?.extensions ?? [];
    for (const strip of [...(house.site ?? []), ...extensions]) {
      const extra = extensions.indexOf(strip);
      const level = this.#levels.get(strip.levelId);
      if (!level) continue;
      const parent = extra >= 0 ? this.model : level.group;
      const { color, surface } = siteMaterials[strip.finish];
      const top = this.#materialFor(surface, color);
      const side = this.#materialFor('concrete', '#848077');
      const white = this.#materialFor('paint', '#f5f4ea');
      const yellow = this.#materialFor('paint', '#ffcc48');
      const group = this.#sync(
        previous,
        extra >= 0 ? 'road-extension:' + extra : 'site:' + strip.id,
        [strip],
        (g) => buildSite(g, strip, top, side, white, yellow),
      );
      this.#targets.set(group, { kind: 'site', id: strip.id });
      const slab = group.children[0];
      if (slab instanceof Mesh && Array.isArray(slab.material)) {
        const finish =
          this.#selection?.kind === 'site' && this.#selection.id === strip.id
            ? this.#highlight
            : top;
        if (slab.material[0] !== finish) {
          slab.material[0] = finish;
          this.#changed = true;
        }
      }
      const angle = Math.atan2(
        strip.end[1] - strip.start[1],
        strip.end[0] - strip.start[0],
      );
      this.#place(
        group,
        parent,
        strip.start[0],
        extra >= 0 ? level.elevation : 0,
        strip.start[1],
        -angle,
      );
    }
    const openingsByWall = new Map<string, Opening[]>();
    for (const opening of house.openings) {
      const openings = openingsByWall.get(opening.wallId) ?? [];
      openings.push(opening);
      openingsByWall.set(opening.wallId, openings);
    }
    const wallsByLevel = new Map<string, Wall[]>();
    for (const wall of house.walls) {
      const list = wallsByLevel.get(wall.levelId) ?? [];
      list.push(wall);
      wallsByLevel.set(wall.levelId, list);
    }
    for (const [slot, wall] of house.walls.entries()) {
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
      const glazed = wall.material === 'glass-railing';
      const material = this.#materialFor(
        glazed ? 'windowFrame' : finishFor(wall.material, 'paint'),
        wall.color,
        false,
        undefined,
        !glazed ? this.#bounce.texture : undefined,
      );
      const target: HouseSelection = { kind: 'walls', id: wall.id };
      const phaseX = wall.start[0] * cos + wall.start[1] * sin;
      const body = this.#sync(
        previous,
        `wall:${wall.id}`,
        [
          length,
          height,
          wall.thickness,
          cuts,
          phaseX,
          glazed,
          slot,
          this.#bounce.rows,
          !!this.#bounce.texture,
        ],
        (group) => {
          const panels = wallPanels(length, height, cuts);
          if (glazed) {
            for (const { left, right, low, high } of panels) {
              const rail = levelGlassRail(
                right - left,
                wall.thickness,
                high - low,
                material,
                this.#materials,
              );
              if (!rail) continue;
              rail.position.set((left + right) / 2, low, 0);
              group.add(rail);
            }
            return;
          }
          const boxes = panels.map(({ left, right, low, high }) =>
            box(
              right - left,
              high - low,
              wall.thickness,
              (left + right) / 2,
              (low + high) / 2,
              0,
              phaseX,
            ),
          );
          if (boxes.length) {
            const geometry = joinBoxes(boxes);
            if (this.#bounce.texture)
              wallLightUV(geometry, slot, length, height, this.#bounce.rows);
            group.add(mesh(geometry, material));
          }
        },
      );
      this.#targets.set(body, target);
      for (const child of body.children) this.#finish(child, material, target);
      this.#place(body, parent, wall.start[0], 0, wall.start[1], -angle);
      const junctions = wallJunctionOffsets(
        wall,
        wallsByLevel.get(wall.levelId) ?? [],
      );
      const hasCeiling =
        wall.height === undefined ||
        height >= level.height - GEOMETRY_TOLERANCE;
      const ao = this.#sync(
        previous,
        `wall-ao:${wall.id}`,
        [length, height, wall.thickness, cuts, junctions, glazed, hasCeiling],
        (group) => {
          if (glazed) return;
          group.add(
            createWallAoGroup(
              wall,
              length,
              height,
              cuts,
              junctions,
              this.#materials.aoCrease,
              hasCeiling,
            ),
          );
        },
      );
      this.#place(ao, parent, wall.start[0], 0, wall.start[1], -angle);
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
        const swing = opening.doorSwing
          ? doorSwingSign(wall, opening, house.rooms)
          : 0;
        const travel =
          opening.doorStyle === 'sliding'
            ? slidingTravel(length, opening, openingsByWall.get(wall.id)!)
            : 0;
        const frame = this.#sync(
          previous,
          `opening:${opening.id}`,
          [
            opening.type,
            width,
            height,
            wall.thickness,
            swing,
            travel,
            opening.doorStyle,
          ],
          (group) => {
            group.add(
              openingMesh(
                opening.type,
                width,
                height,
                wall.thickness,
                this.#materials,
                swing,
                opening.doorStyle,
                travel,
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
          opening.type === 'window' || travel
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
        if (travel) {
          const panel = frame.getObjectByName('sliding-panel')!;
          this.#sliders.push({
            panel,
            travel,
            levelId: wall.levelId,
            x: frame.position.x,
            z: frame.position.z,
            cos,
            sin,
            halfWidth: width / 2,
          });
        }
      }
    }

    // In the exterior view show the upper face of existing flat ceilings.
    // Their room outlines, openings and actual height stay unchanged.
    const highest = Math.max(...house.levels.map((l) => l.elevation));
    for (const wall of house.walls) {
      const level = levels.get(wall.levelId);
      if (
        !level ||
        level.elevation !== highest ||
        (wall.height ?? level.height) < level.height ||
        wall.material === 'glass-railing'
      )
        continue;
      const length = wallLength(wall);
      const group = this.#sync(
        previous,
        'coping:' + wall.id,
        [length, wall.thickness],
        (g) => {
          g.add(
            mesh(
              box(length, 0.13, wall.thickness, length / 2, 0.065),
              this.#materials.concrete,
            ),
          );
          g.add(
            mesh(
              box(
                length + 0.008,
                0.035,
                wall.thickness + 0.018,
                length / 2,
                0.146,
              ),
              this.#materials.windowFrame,
            ),
          );
        },
      );
      const angle = Math.atan2(
        wall.end[1] - wall.start[1],
        wall.end[0] - wall.start[0],
      );
      this.#place(
        group,
        this.model,
        wall.start[0],
        level.elevation + level.height,
        wall.start[1],
        -angle,
      );
      this.#targets.set(group, { kind: 'walls', id: wall.id });
    }
    const roomLevels = new Set<string>();
    for (const room of house.rooms) {
      const level = levels.get(room.levelId);
      if (!level) continue;
      roomLevels.add(level.id);
      const floorFinish = finishFor(room.floorMaterial, 'tile');
      const target: HouseSelection = { kind: 'rooms', id: room.id };
      this.#surface(
        previous,
        `floor:${room.id}`,
        room.polygon,
        level,
        cutouts,
        false,
        this.#materialFor(
          floorFinish === 'wood' ? 'oak' : floorFinish,
          room.floorColor,
          false,
          this.#floorShade.get(level.id),
        ),
        target,
        room.holes,
      );
      const bamboo = room.ceilingMaterial === 'mai-tre';
      const roof =
        (bamboo || room.ceilingMaterial === 'mai-bang') &&
        roofBounds(room.polygon);
      if (
        roof &&
        !openHoles(room, level.elevation + level.height, cutouts).length
      ) {
        const material = this.#materialFor(
          bamboo ? 'wood' : 'paint',
          room.ceilingColor,
        );
        const cover = this.#sync(
          previous,
          `ceiling:${room.id}`,
          [room.ceilingMaterial, room.ceilingColor, roof.width, roof.depth],
          (g) =>
            buildRoof(
              g,
              roof.width,
              roof.depth,
              bamboo,
              material,
              this.#materials.windowFrame,
              this.#materials.glass,
            ),
        );
        this.#targets.set(cover, target);
        this.#place(
          cover,
          this.#levels.get(level.id)!.group,
          roof.x,
          level.height,
          roof.z,
        );
        continue;
      }
      if (level.elevation === highest) {
        const y = level.elevation + level.height;
        const holes = openHoles(room, y, cutouts);
        const top = this.#sync(
          previous,
          'exterior:' + room.id,
          [room.polygon, holes],
          (g) => {
            const surface = horizontalGeometry(room.polygon, holes, 0, false);
            if (surface) g.add(mesh(surface, this.#materials.concrete));
          },
        );
        this.#place(top, this.model, 0, y, 0);
        this.#targets.set(top, target);
      }
      this.#surface(
        previous,
        `ceiling:${room.id}`,
        room.polygon,
        level,
        cutouts,
        true,
        this.#materialFor(
          finishFor(room.ceilingMaterial, 'paint'),
          room.ceilingColor,
          true,
        ),
        target,
        room.holes,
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
    for (const [key, material] of this.#customMaterials) {
      if (!this.#usedMaterials.has(key)) {
        material.dispose();
        this.#customMaterials.delete(key);
      }
    }
    this.showThrough(this.#highestLevel, this.#cutaway, this.#isolated);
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

  // Preview doors are closed. During a walk, retract a leaf on approach
  // from either side, before the player reaches the clear opening.
  positionSlidingDoors(walker?: {
    levelId: string;
    point: Point2D;
    stairId?: string;
    feet?: number;
  }) {
    const stairLevels = walker?.stairId
      ? this.#stairLevels.get(walker.stairId)
      : undefined;
    for (const door of this.#sliders) {
      let open = 0;
      const sameLevel = walker?.levelId === door.levelId;
      const onConnectedStair =
        stairLevels !== undefined &&
        (stairLevels[0] === door.levelId || stairLevels[1] === door.levelId) &&
        (walker?.feet === undefined ||
          Math.abs(
            walker.feet - (this.#levelElevations.get(door.levelId) ?? 0),
          ) <= 1.2);
      if (walker && (sameLevel || onConnectedStair)) {
        const x = walker.point[0] - door.x,
          z = walker.point[1] - door.z;
        const across = Math.max(
          0,
          Math.abs(x * door.cos + z * door.sin) - door.halfWidth,
        );
        const distance = Math.hypot(across, z * door.cos - x * door.sin);
        open = 1 - MathUtils.smoothstep(distance, 0.55, 1.65);
      }
      door.panel.position.x = door.travel * open;
    }
  }

  focusPointWithDistance(ray: Raycaster, snapRatio = 0) {
    this.model.updateMatrixWorld(true);
    for (const { object, point, distance } of ray.intersectObject(this.model)) {
      let current: Object3D | null = object;
      while (current?.visible) current = current.parent;
      if (!current) {
        if (snapRatio > 0 && object instanceof Mesh) {
          const hitDistance = ray.ray.origin.distanceTo(point);
          return {
            point: snapToEdge(
              object.geometry,
              object.matrixWorld,
              point,
              Math.min(0.05, hitDistance * snapRatio),
            ),
            distance,
          };
        }
        return { point, distance };
      }
    }
    return undefined;
  }

  focusPoint(ray: Raycaster, snapRatio = 0) {
    return this.focusPointWithDistance(ray, snapRatio)?.point;
  }

  pick(ray: Raycaster): HouseSelection | undefined {
    this.model.updateMatrixWorld(true);
    // Ray intersections use Float32 positions, not the material's depth bias.
    // Resolve sub-micrometre slab/ceiling ties just as the renderer does.
    let slab: { distance: number; target?: HouseSelection } | undefined;
    for (const { object, distance } of ray.intersectObject(this.model)) {
      if (slab && distance - slab.distance > 1e-6) break;
      let node: Object3D | null = object;
      let target: HouseSelection | undefined;
      while (node && node.visible) {
        target ??= this.#targets.get(node);
        node = node.parent;
      }
      if (node) continue;
      const part = object.parent?.name;
      if (part?.startsWith('ceiling:')) return target;
      if (slab) continue;
      if (
        ray.ray.direction.y > 0 &&
        (part?.startsWith('floor:') || part?.startsWith('slab-edge:'))
      ) {
        slab = { distance, target };
      } else return target;
    }
    return slab?.target;
  }

  #syncStairs(
    previous: Map<string, Part>,
    stairs: Stair[],
    levels: Map<string, Level>,
    walls: readonly Wall[],
  ): Cutout[] {
    for (const stair of stairs) {
      const start = levels.get(stair.levelId);
      const end = levels.get(stair.toLevelId);
      if (!start || !end) continue;
      const rise = end.elevation - stairStart(stair, start).elevation;
      const lower = rise > 0 ? start : end;
      const parent = this.#levels.get(lower.id)?.group;
      if (
        !parent ||
        Math.abs(rise) <= GEOMETRY_TOLERANCE ||
        stair.length <= GEOMETRY_TOLERANCE ||
        stair.width <= GEOMETRY_TOLERANCE
      )
        continue;

      const sides = stairWallSides(stair, walls);
      const stairMaterial = this.#materialFor(
        stair.finish ?? 'concrete',
        stair.color,
      );
      const railMaterial =
        stair.railing === 'traditional'
          ? this.#materialFor('oak', stair.railColor ?? DEFAULT_RAIL_COLOR)
          : stair.railing === 'glass'
            ? this.#materials.windowFrame
            : stair.railing && this.#materials[stair.railing];
      const group = this.#sync(
        previous,
        `stair:${stair.id}`,
        [
          rise,
          stair.startHeight,
          stair.width,
          stair.length,
          stair.style ?? 'straight',
          stair.steps,
          stair.landing,
          stair.gap,
          stair.flightSteps,
          stair.sweep,
          stair.mirrored,
          stair.treadThickness,
          stair.railing,
          stair.railHeight,
          stair.railSide,
          sides,
        ],
        (group) => {
          const built = stairMesh(stair, rise, stairMaterial);
          if (built) group.add(built);
          if (railMaterial) {
            const rails = railMesh(
              stair,
              rise,
              railMaterial,
              sides,
              this.#materials,
            );
            if (rails) group.add(rails);
          }
        },
      );
      this.#targets.set(group, { kind: 'stairs', id: stair.id });
      this.#finish(group.children[0], stairMaterial);
      if (railMaterial) this.#finish(group.children[1], railMaterial);
      this.#place(
        group,
        parent,
        stair.position[0],
        rise > 0 ? (stair.startHeight ?? 0) : 0,
        stair.position[1],
        -((stair.rotationDeg % 360) * Math.PI) / 180,
      );
    }
    return stairCutouts(stairs, levels);
  }

  #syncFurniture(
    previous: Map<string, Part>,
    furniture: FurnitureItem[],
    levels: Map<string, Level>,
  ): void {
    for (const item of furniture) {
      const parent = this.#levels.get(item.levelId)?.group;
      if (!parent || !levels.has(item.levelId)) continue;
      const kind = normalizeFurnitureKind(item.kind);
      const preset = furniturePreset(kind);
      const plant = ['tree', 'shrub', 'planter'].includes(kind);
      const finish = plant
        ? 'leaves'
        : (item.finish ??
          (kind === 'washer'
            ? 'paint'
            : kind === 'drying-rack' || kind === 'shower'
              ? 'metal'
              : kind === 'toilet'
                ? 'ceramic'
                : kind === 'fridge' || kind === 'hood'
                  ? 'metal'
                  : kind === 'paver'
                    ? 'stone'
                    : preset.category === 'kitchen'
                      ? 'paint'
                      : ['sofa', 'bed', 'person'].includes(kind)
                        ? 'fabric'
                        : 'wood'));
      const color =
        item.color ??
        (!item.finish &&
        (preset.category ||
          [
            'washer',
            'drying-rack',
            'vanity',
            'shower',
            'shelf',
            'block',
            'round-block',
            'cylinder',
            'wood-railing',
          ].includes(kind))
          ? preset.defaultColor
          : undefined);
      const customMaterial = this.#materialFor(
        kind === 'glass-railing'
          ? 'windowFrame'
          : kind === 'wood-railing' && finish === 'wood'
            ? 'oak'
            : finish,
        color,
      );
      const group = this.#sync(
        previous,
        `furniture:${item.id}`,
        [
          item.kind,
          item.size,
          item.color,
          item.finish,
          item.sections,
          item.topFinish,
          item.topThickness,
          item.front,
          item.handles,
        ],
        (holder) => {
          holder.add(
            furnitureMesh(item, this.#materials, customMaterial, this.#compact),
          );
        },
      );
      this.#targets.set(group, { kind: 'furniture', id: item.id });
      this.#place(
        group,
        parent,
        item.position[0],
        item.elevation ?? 0,
        item.position[1],
        -((item.rotationDeg % 360) * Math.PI) / 180,
      );
    }
  }

  setExterior(enabled: boolean) {
    if (this.#exterior === enabled) return false;
    this.#exterior = enabled;
    this.showThrough(this.#highestLevel, this.#cutaway, this.#isolated);
    return true;
  }

  showThrough(
    id: string,
    cutaway = false,
    isolated?: ReadonlySet<string>,
  ): void {
    this.#isolated = isolated;
    this.#highestLevel = id;
    this.#cutaway = cutaway;
    const highest = this.#levels.get(id)?.elevation ?? Infinity;
    for (const { group, elevation } of this.#levels.values()) {
      group.visible = elevation <= highest;
    }
    const ceilingLevel = cutaway ? this.#levels.get(id)?.group : undefined;
    for (const [key, { group }] of this.#parts) {
      group.visible = isolated
        ? isolated.has(key)
        : key.startsWith('exterior:') || key.startsWith('coping:')
          ? this.#exterior && !id
          : key.startsWith('road-extension:')
            ? group.position.y <= highest
            : !key.startsWith('ceiling:') || group.parent !== ceilingLevel;
    }
  }

  bounds(): Box3 {
    this.model.updateMatrixWorld(true);
    const bounds = new Box3();
    if (this.#isolated) {
      for (const key of this.#isolated) {
        const part = this.#parts.get(key);
        if (part?.group.parent?.visible) bounds.expandByObject(part.group);
      }
      return bounds;
    }
    for (const { group } of this.#levels.values()) {
      if (group.visible) bounds.expandByObject(group);
    }
    return bounds;
  }

  dispose(): void {
    disposeGeometry(this.model);
    this.#floorShade.dispose();
    this.#bounce.dispose();
    disposeMaterials(this.#materials);
    for (const material of this.#customMaterials.values()) material.dispose();
    this.#customMaterials.clear();
    this.#usedMaterials.clear();
    this.#highlight.dispose();
    this.#parts.clear();
    this.#levels.clear();
    this.#inferredFloors.clear();
  }

  #materialFor(
    finish:
      | Finish
      | 'oak'
      | 'windowFrame'
      | 'fabric'
      | 'ceramic'
      | 'metal'
      | 'glass'
      | 'leaves',
    color?: string,
    ceiling = false,
    shade?: DataTexture,
    bounce?: DataTexture,
  ): MeshStandardMaterial {
    const base = this.#materials[finish];
    if (!color && !ceiling && !shade && !bounce) return base;
    const key = `${finish}:${color?.toLowerCase() ?? 'default'}:${ceiling}:${shade?.uuid ?? ''}:${bounce?.uuid ?? ''}`;
    this.#usedMaterials.add(key);
    let material = this.#customMaterials.get(key);
    if (!material) {
      material = color ? createFinishMaterial(base, color) : base.clone();
      if (shade) {
        material.aoMap = shade;
        material.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <aomap_fragment>',
            `
            #include <aomap_fragment>
            // Reduce the studio environment reflected through the roof.
            // Retain sunlight and the room's warm direct illumination.
            reflectedLight.indirectSpecular *= .42;
            reflectedLight.indirectDiffuse *= .84;
            #ifdef USE_CLEARCOAT
              clearcoatSpecularIndirect *= .42;
            #endif
          `,
          );
        };
      }
      if (bounce) {
        lightWall(material, bounce);
        material.shadowSide = DoubleSide;
        material.lightMapIntensity = this.#night ? 0.13 : 1;
      }
      // A finished ceiling shares its plane with the underside of the next
      // slab. Prefer the finish in the depth buffer without moving geometry.
      if (ceiling) {
        material.polygonOffset = true;
        material.polygonOffsetFactor = -1;
        material.polygonOffsetUnits = -2;
      }
      this.#customMaterials.set(key, material);
    }
    return material;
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
    voids?: Point2D[][],
  ) {
    const origin = polygon[0];
    const parent = this.#levels.get(level.id)?.group;
    if (!origin || !parent) return;
    const height = ceiling ? level.height : 0;
    const elevation = level.elevation + height;
    const depth = ceiling ? 0 : level.floorThickness;
    const holes = voids
      ? openHoles({ polygon, holes: voids }, elevation, cutouts)
      : holesAt(polygon, elevation, cutouts);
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
          origin,
        );
        if (geometry) {
          // The underside faces the room. It must block direct sun even
          // when the exterior roof skin is hidden for an orbit cutaway.
          const surface = mesh(geometry, material);
          surface.receiveShadow = !ceiling;
          group.add(surface);
          if (ceiling && !holes.length) {
            const rectangle = roofBounds(polygon);
            if (!rectangle || Math.min(rectangle.width, rectangle.depth) < 0.95)
              return;
            const { width, depth, x, z } = rectangle;
            const cols = Math.min(4, Math.ceil(width / 3.2)),
              rows = Math.min(5, Math.ceil(depth / 3.2));
            const spots = [];
            for (let i = 0; i < cols; i++)
              for (let j = 0; j < rows; j++) {
                spots.push(
                  new CircleGeometry(0.061, 12)
                    .rotateX(Math.PI / 2)
                    .translate(
                      x -
                        origin[0] +
                        (cols === 1
                          ? 0
                          : (i / (cols - 1) - 0.5) * (width - 1.65)),
                      -0.006,
                      z -
                        origin[1] +
                        (rows === 1
                          ? 0
                          : (j / (rows - 1) - 0.5) * (depth - 1.65)),
                    ),
                );
              }
            const lamps = mesh(
              joinBoxes(spots),
              this.#materials.downlight,
              false,
            );
            lamps.raycast = () => {};
            group.add(lamps);
          }
        }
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
