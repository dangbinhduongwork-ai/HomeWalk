import { describe, expect, it } from 'vitest';
import {
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Vector3,
} from 'three';
import source from '../../../public/samples/nha-6x20-loi-vao-tang-2.json';
import { parseHouseFile } from '../../schema/house-file';
import { HouseScene } from '../house-scene';
import { groundLayout, lawnGeometry } from '../landscape';
import { createAvatar } from './avatar';
import { newPlayer } from './player';
import { distanceLabel, measureSpan, surfacePoint } from './measurement';

const rect = { left: 35, top: 216, width: 1000, height: 500 };
describe('walkthrough laser meter', () => {
  it('separates slope length, plan length and rise in world metres', () => {
    const a = new Vector3(2, 1, 7);
    const b = new Vector3(5, 13, 3);
    expect(measureSpan(a, b)).toEqual({
      distance: 13,
      horizontal: 5,
      vertical: 12,
    });
    expect(measureSpan(b, a)).toEqual(measureSpan(a, b));
    expect(measureSpan(a, a)).toEqual({
      distance: 0,
      horizontal: 0,
      vertical: 0,
    });
    expect(distanceLabel(1.65)).toBe('1,65 m');
    expect(distanceLabel(0.1 + 0.2)).toBe('0,30 m');
    expect(distanceLabel(1.2348)).toBe('1,235 m');
  });

  it('measures the actual balcony floor from offset screen coordinates at different zooms', () => {
    const house = new HouseScene(parseHouseFile(source));
    const camera = new PerspectiveCamera(65, 2, 0.055, 150);
    const ground = new Group();
    try {
      camera.position.set(3.4, 5.3, 15.4);
      camera.lookAt(3.4, 3, 16.8);
      camera.updateMatrixWorld();
      for (const fov of [65, 85]) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
        const hit = (x: number, z: number) => {
          const p = new Vector3(x, 3, z).project(camera);
          return surfacePoint(
            camera,
            house,
            ground,
            rect,
            rect.left + (rect.width * (p.x + 1)) / 2,
            rect.top + (rect.height * (1 - p.y)) / 2,
          )!;
        };
        const a = hit(2.25, 16),
          b = hit(4.25, 17.5);
        expect(a.y).toBeCloseTo(3, 5);
        expect(b.y).toBeCloseTo(3, 5);
        expect(measureSpan(a, b).distance).toBeCloseTo(2.5, 5);
      }
    } finally {
      house.dispose();
    }
  });

  it('reads the designed 1 m rise from the lawn to the road, including its painted stripe', () => {
    const file = parseHouseFile(source);
    const house = new HouseScene(file);
    const { y, holes } = groundLayout(file, '');
    const ground = new Mesh(
      lawnGeometry(holes, new Vector3(), 80),
      new MeshBasicMaterial(),
    );
    ground.scale.set(80, 1, 80);
    ground.position.y = y;
    const camera = new PerspectiveCamera(65, 2, 0.055, 150);
    camera.position.set(-2, 5, -11);
    try {
      function read(x: number, z: number) {
        camera.lookAt(x, 0, z);
        return surfacePoint(camera, house, ground, rect, 535, 466)!;
      }
      const lawn = read(-2, -6);
      expect(lawn.y).toBeCloseTo(0, 6);
      expect(lawn.z).toBeCloseTo(-6, 6);
      // Look straight down at the painted white edge of the street.
      camera.position.set(-2, 5, -8.3);
      const stripe = read(-2, -8.3);
      expect(measureSpan(lawn, stripe).vertical).toBeCloseTo(1, 6);
      expect(ground.position.y).toBe(y);
    } finally {
      house.dispose();
      ground.material.dispose();
      ground.geometry.dispose();
    }
  });

  it('takes the closest surface and rejects sky, off-canvas and empty viewports', () => {
    const camera = new PerspectiveCamera(65, 2, 0.055, 150);
    const ground = new Mesh(new PlaneGeometry(4, 4), new MeshBasicMaterial());
    ground.position.z = -2;
    const target = { focusPoint: () => new Vector3(0, 0, -3) };
    const snapped = {
      focusPoint: () => new Vector3(0, 0, -3.02),
      focusPointWithDistance: () => ({
        point: new Vector3(0, 0, -3.02),
        distance: 2,
      }),
    };
    const empty = { focusPoint: () => undefined };
    try {
      expect(surfacePoint(camera, target, ground, rect, 535, 466)?.z).toBe(-2);
      expect(
        surfacePoint(camera, snapped, ground, rect, 535, 466, true)?.z,
      ).toBeCloseTo(-3.02, 5);
      ground.position.z = -5;
      expect(surfacePoint(camera, target, ground, rect, 535, 466)?.z).toBe(-3);
      ground.visible = false;
      expect(
        surfacePoint(camera, empty, ground, rect, 535, 466),
      ).toBeUndefined();
      expect(
        surfacePoint(camera, target, ground, rect, 34, 466),
      ).toBeUndefined();
      expect(
        surfacePoint(camera, target, ground, { ...rect, width: 0 }, 35, 466),
      ).toBeUndefined();
    } finally {
      ground.geometry.dispose();
      ground.material.dispose();
    }
  });

  it('keeps the instrument in the right hand, then returns the arm to its original pose', () => {
    const avatar = createAvatar();
    const player = newPlayer();
    const pos = {
      point: [3, 17] as [number, number],
      levelId: 'tang-2',
      feet: 3,
    };
    try {
      const rig = () => {
        avatar.root.updateMatrixWorld();
        const pose: number[] = [];
        avatar.root.traverse((node) => pose.push(...node.matrixWorld.elements));
        return pose;
      };
      avatar.pose(player, pos, 0);
      const before = rig();
      expect(avatar.meter.visible).toBe(false);
      avatar.pose(player, pos, 0, true);
      expect(avatar.meter.visible).toBe(true);
      expect(avatar.meter.position.x).toBeGreaterThan(3.25);
      expect(avatar.meter.position.y).toBeGreaterThan(4);
      expect(avatar.meter.position.z).toBeLessThan(17);
      avatar.pose(player, pos, 0);
      expect(avatar.meter.visible).toBe(false);
      expect(rig()).toEqual(before);
      for (const aspect of [0.56, 1, 1.95]) {
        const camera = new PerspectiveCamera(65, aspect, 0.055, 150);
        camera.position.set(4, 1.52, 2);
        camera.rotation.set(-0.2, Math.PI, 0);
        avatar.showMeterInFirstPerson(camera);
        const point = avatar.tip
          .getWorldPosition(new Vector3())
          .project(camera);
        expect(Math.max(...point.toArray().map(Math.abs))).toBeLessThan(1);
      }
    } finally {
      avatar.dispose();
    }
  });
});
