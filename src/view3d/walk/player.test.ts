import { describe, expect, it } from 'vitest';
import {
  Box3,
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Vector3,
} from 'three';
import source from '../../../public/samples/nha-6x20-loi-vao-tang-2.json';
import { parseHouseFile } from '../../schema/house-file';
import { createAvatar } from './avatar';
import { createChaseCamera } from './chase-camera';
import { EYE_HEIGHT, type Barrier } from './collision';
import {
  createWalkWorld,
  entranceSpawn,
  isSafePosition,
  outdoorFloor,
  stairApproach,
  type WalkPosition,
} from './navigation';
import {
  alignProne,
  bodyHeight,
  moving,
  newPlayer,
  performAction,
  stepPlayer,
} from './player';

const world = createWalkWorld(parseHouseFile(source));
const road = entranceSpawn(world)!.position;
const lawn = outdoorFloor(world, road.levelId, [15, 10]);
const ceiling: Barrier = {
  start: [14, 10],
  end: [16, 10],
  bottom: 1.25,
  top: 2.5,
  halfThickness: 0.1,
};
const low = { ...world, barriers: [ceiling] };

describe('walkthrough character', () => {
  it('toggles crouch and prone, slows movement, and returns to idle', () => {
    const player = newPlayer();
    let pos = lawn;
    for (const [key, target] of [
      ['crouch', 1],
      ['crouch', 0],
      ['prone', 2],
      ['prone', 0],
    ] as const) {
      expect(performAction(player, key, world, pos, 0)).toBeUndefined();
      for (let i = 0; i < 95; i++)
        pos = stepPlayer(player, world, pos, 0, [0, 0], false);
      expect(player.pose).toBe(target);
      expect(moving(player)).toBe(false);
      for (let i = 0; i < 60; i++)
        pos = stepPlayer(player, world, pos, 0, [0, 1], true);
      expect(-player.velocity[1]).toBeCloseTo([3.4, 0.867, 0.442][target]!);
    }
  });
  it('stands before jumping, ignores repeat jumps and lands at the raised road height', () => {
    const player = newPlayer();
    player.stance = player.pose = 1;
    performAction(player, 'jump', world, road, 0);
    let pos = road,
      apex = 0;
    for (let i = 0; i < 165; i++) {
      pos = stepPlayer(player, world, pos, 0, [0, 0], false);
      if (player.pose > 0) expect(player.lift).toBe(0);
      if (i === 70) {
        expect(player.lift).toBeGreaterThan(0.5);
        performAction(player, 'jump', world, road, 0);
        expect(player.queuedJump).toBe(false);
      }
      apex = Math.max(apex, player.lift);
    }
    expect(apex).toBeLessThan(0.55);
    expect(pos.feet).toBe(1);
    expect(player.lift).toBe(0);
    expect(moving(player)).toBe(false);
  });
  it('can walk up steps and jump in place but cannot lie across treads', () => {
    const stairs = world.stairs.find(
      (s) => s.stair.id !== world.entry?.stair.id,
    )!;
    const { position, yaw } = stairApproach(world, stairs, true)!;
    const player = newPlayer();
    let pos = position;
    for (let i = 0; i < 100; i++)
      pos = stepPlayer(player, world, pos, yaw, [0, 1], false);
    for (let i = 0; i < 25; i++)
      pos = stepPlayer(player, world, pos, yaw, [0, 0], false);
    expect(pos.stairId).toBe(stairs.stair.id);
    expect(pos.feet).toBeGreaterThan(position.feet);
    expect(performAction(player, 'prone', world, pos, yaw)).toBeTruthy();
    expect(performAction(player, 'jump', world, pos, yaw)).toBeUndefined();
    const foot = pos.feet;
    for (let i = 0; i < 125; i++)
      pos = stepPlayer(player, world, pos, yaw, [0, 0], false);
    expect(moving(player)).toBe(false);
    expect(pos.feet).toBe(foot);
  });
  it('does not stand through a low obstacle or jump through a ceiling', () => {
    const player = newPlayer();
    player.stance = player.pose = 1;
    for (const action of ['crouch', 'jump'] as const)
      expect(performAction(player, action, low, lawn, 0)).toBeTruthy();
    expect(player.stance).toBe(1);
    player.stance = player.pose = 0;
    const room = { ...world, barriers: [{ ...ceiling, bottom: 1.96 }] };
    performAction(player, 'jump', room, lawn, 0);
    let peak = 0;
    for (let i = 0; i < 120; i++) {
      stepPlayer(player, room, lawn, 0, [0, 0], false);
      peak = Math.max(peak, player.lift);
    }
    expect(peak).toBeGreaterThan(0.22);
    expect(peak + bodyHeight(0)).toBeLessThanOrEqual(1.961);
    expect(moving(player)).toBe(false);
  });
  it('keeps a prone character lengthwise when turning across a narrow passage', () => {
    const walls: Barrier[] = [14.5, 15.5].map((x) => ({
      ...ceiling,
      bottom: 0,
      start: [x, 8],
      end: [x, 12],
    }));
    const passage = { ...world, barriers: walls };
    const player = newPlayer();
    expect(
      performAction(player, 'prone', passage, lawn, Math.PI / 2),
    ).toBeTruthy();
    expect(player.stance).toBe(0);
    expect(performAction(player, 'prone', passage, lawn, 0)).toBeUndefined();
    expect(alignProne(player, passage, lawn, Math.PI / 2)).toBe(false);
    expect(player.proneYaw).toBe(0);
    expect(alignProne(player, world, lawn, Math.PI / 2)).toBe(true);
    expect(player.proneYaw).toBe(Math.PI / 2);
  });
  it.each([
    ['high', 170_000],
    ['low', 65_000],
  ] as const)('draws the %s detail character in 2 meshes', (detail, budget) => {
    const avatar = createAvatar(detail);
    avatar.pose(newPlayer(), lawn, 0);
    let draws = 0,
      triangles = 0;
    avatar.root.traverseVisible((node) => {
      if (!(node instanceof Mesh)) return;
      draws++;
      triangles +=
        (node.geometry.index?.count ??
          node.geometry.getAttribute('position').count) / 3;
    });
    expect(draws).toBe(2);
    expect(triangles).toBeGreaterThan(18_808);
    expect(triangles).toBeLessThan(budget);
    avatar.dispose();
  });
  it('measures exactly 1.65 m from soles to crown at any floor elevation', () => {
    const avatar = createAvatar();
    const player = newPlayer();
    expect(bodyHeight(0)).toBe(1.65);
    for (const feet of [0, road.feet, 3]) {
      for (const lift of [0, 0.34]) {
        player.lift = lift;
        avatar.pose(player, { ...road, feet }, Math.PI / 3);
        const box = new Box3().setFromObject(avatar.root, true);
        if (lift === 0) {
          expect(box.min.y).toBeCloseTo(feet, 6);
          expect(box.max.y - box.min.y).toBeCloseTo(1.65, 6);
        } else {
          // The head pitches forward slightly during flight.
          expect(box.max.y - feet).toBeCloseTo(1.65 + lift, 1);
        }
      }
    }
    avatar.dispose();
  });
  it('uses the same standing height for a low passage', () => {
    const canPass = (bottom: number) =>
      isSafePosition({ ...world, barriers: [{ ...ceiling, bottom }] }, lawn);
    expect(canPass(1.64)).toBe(false);
    expect(canPass(1.66)).toBe(true);
  });
  it('keeps the animated body above ground and matches collision heights', () => {
    const avatar = createAvatar('low');
    const player = newPlayer();
    for (let i = 0; i <= 20; i++) {
      player.pose = i / 10;
      avatar.pose(player, lawn, 0);
      const bounds = new Box3().setFromObject(avatar.root, true);
      expect(bounds.min.y - lawn.feet).toBeGreaterThan(-0.015);
      expect(bounds.max.y - lawn.feet).toBeLessThan(
        bodyHeight(player.pose) + 0.025,
      );
      if (i % 10 === 0)
        expect(
          Math.abs(bounds.max.y - lawn.feet - bodyHeight(player.pose)),
        ).toBeLessThan(0.005);
    }
    avatar.dispose();
  });
});

describe('third-person view', () => {
  it('keeps both ends of the character in frame at closest zoom on a phone', () => {
    const camera = new PerspectiveCamera(65, 0.57, 0.055, 100);
    const chase = createChaseCamera(camera, new Group());
    const player = newPlayer();
    chase.zoom(-2000);
    for (const pitch of [-0.8, 0, 0.11, 0.54]) {
      chase.update(lawn, player, 0, pitch, true, 1 / 60);
      for (const y of [0, bodyHeight(0)]) {
        const projected = new Vector3(15, y, 10).project(camera);
        expect(Math.abs(projected.x)).toBeLessThan(0.95);
        expect(Math.abs(projected.y)).toBeLessThan(0.95);
      }
    }
  });
  it('uses the free shoulder when backed into a corner', () => {
    const scene = new Group();
    const rear = new Mesh(new BoxGeometry(10, 4, 0.2), new MeshBasicMaterial());
    rear.position.set(15, 1, 10.35);
    const side = rear.clone();
    side.rotation.y = Math.PI / 2;
    side.position.set(15.44, 1, 10);
    scene.add(rear, side);
    const camera = new PerspectiveCamera(65, 1, 0.055, 100);
    const chase = createChaseCamera(camera, scene);
    const player = newPlayer();
    chase.update(lawn, player, 0, -0.38, true, 0);
    camera.updateMatrixWorld();
    expect(camera.position.z).toBeLessThan(10.25);
    expect(camera.position.x).toBeLessThan(15);
    expect(camera.rotation.z).toBeCloseTo(0);
    for (const y of [0, bodyHeight(0)]) {
      const projected = new Vector3(15, y, 10).project(camera);
      expect(Math.abs(projected.x)).toBeLessThan(1);
      expect(Math.abs(projected.y)).toBeLessThan(1);
    }
    rear.geometry.dispose();
    rear.material.dispose();
  });
  it('frames head and feet, retracts against a wall and switches back to eye level', () => {
    const scene = new Group();
    const camera = new PerspectiveCamera(65, 1, 0.055, 100);
    const chase = createChaseCamera(camera, scene);
    const player = newPlayer();
    const update = (position: WalkPosition, third = true) =>
      chase.update(position, player, 0, 0, third, 1 / 60);
    update(lawn);
    camera.updateMatrixWorld();
    for (const y of [0, bodyHeight(0)]) {
      const screen = new Vector3(15, y, 10).project(camera);
      expect(Math.abs(screen.y)).toBeLessThan(1);
      expect(Math.abs(screen.x)).toBeLessThan(1);
    }
    const wall = new Mesh(new BoxGeometry(10, 4, 0.2), new MeshBasicMaterial());
    wall.position.set(15, 1, 10.8);
    scene.add(wall);
    update(lawn);
    expect(camera.position.z).toBeLessThan(10.7);
    expect(camera.position.y).toBeGreaterThan(bodyHeight(0));
    wall.removeFromParent();
    update(lawn);
    expect(chase.settling).toBe(true);
    update(road, false);
    expect(camera.position.toArray()).toEqual([
      road.point[0],
      road.feet + EYE_HEIGHT,
      road.point[1],
    ]);
    expect(camera.fov).toBe(65);
    wall.geometry.dispose();
    wall.material.dispose();
  });
});
