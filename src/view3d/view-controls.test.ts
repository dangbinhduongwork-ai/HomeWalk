import { Box3, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { expect, it } from 'vitest';
import sample from '../../public/samples/nha-ong-5x20.json';
import { parseHouseFile } from '../schema/house-file';
import { HouseScene } from './house-scene';
import {
  previewPixelRatio,
  flyDirection,
  lookAround,
  viewDirection,
  viewDistance,
  viewpoints,
  type Viewpoint,
} from './view-controls';

it('caps dense mobile render targets while preserving smaller displays and desktop quality', () => {
  expect(previewPixelRatio(390, 680, 3, true)).toBe(1.25);
  expect(previewPixelRatio(360, 640, 1, true)).toBe(1);
  expect(previewPixelRatio(1280, 960, 2, true) ** 2 * 1280 * 960).toBeCloseTo(
    720000,
  );
  expect(previewPixelRatio(1600, 900, 2, false)).toBe(1.5);
});

it.each(Object.keys(viewpoints) as Viewpoint[])(
  'frames all corners for %s even in the narrow split pane',
  (preset) => {
    const bounds = new Box3(new Vector3(-3, -1, 0), new Vector3(6, 6, 20));
    const center = bounds.getCenter(new Vector3());
    const camera = new PerspectiveCamera(38, 0.52, 0.01, 1000);
    const direction = viewDirection(preset);
    const distance = viewDistance(bounds, direction, camera);
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    for (const x of [-3, 6])
      for (const y of [-1, 6])
        for (const z of [0, 20]) {
          const p = new Vector3(x, y, z).project(camera);
          expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(1);
          expect(Math.abs(p.z)).toBeLessThan(1);
        }
    if (preset === 'top') {
      expect(new Vector3(6, 0, 20).project(camera).y).toBeLessThan(0);
      expect(new Vector3(6, 0, 20).project(camera).x).toBeGreaterThan(0);
    }
  },
);
it('orients isolated front views to the selected piece', () => {
  expect(viewDirection('front', 0).z).toBeCloseTo(1);
  expect(viewDirection('front', 90).x).toBeCloseTo(-1);
});
it('flies according to camera yaw, maintains world vertical and clamps pitch', () => {
  const camera = new PerspectiveCamera();
  lookAround(camera, Math.PI / 0.008, 0);
  expect(flyDirection(camera, new Set(['KeyW'])).x).toBeCloseTo(1);
  expect(
    flyDirection(camera, new Set(['KeyW', 'KeyD', 'KeyE'])).length(),
  ).toBeCloseTo(1);
  expect(flyDirection(camera, new Set(['KeyW', 'KeyS'])).length()).toBe(0);
  lookAround(camera, 0, -5000);
  expect(camera.rotation.x).toBeLessThan(Math.PI / 2);
  expect(flyDirection(camera, new Set(['KeyQ'])).toArray()).toEqual([0, -1, 0]);
});
it('focuses on visible geometry through a cutaway and ignores empty space', () => {
  const scene = new HouseScene(parseHouseFile(sample));
  const ray = new Raycaster(new Vector3(2.5, 10, 3), new Vector3(0, -1, 0));
  const top = scene.focusPoint(ray)!;
  scene.showThrough('tang-1', true);
  const floor = scene.focusPoint(ray)!;
  expect(top.y).toBeGreaterThan(floor.y + 3);
  expect(floor.y).toBeCloseTo(0, 2);
  ray.ray.origin.x = -500;
  expect(scene.focusPoint(ray)).toBeUndefined();
  scene.dispose();
});
