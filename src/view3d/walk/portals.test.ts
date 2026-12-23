import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { it, expect } from 'vitest';
import sample from '../../../public/samples/nha-6x20-loi-vao-tang-2.json';
import { parseHouseFile } from '../../schema/house-file';
import { createPortalView } from './portals';

const house = parseHouseFile(sample);
const cube = (x: number, y: number, z: number) =>
  new Box3().setFromCenterAndSize(
    new Vector3(x, y, z),
    new Vector3(0.05, 0.05, 0.05),
  );
function view() {
  const portals = createPortalView(house)!;
  const camera = new PerspectiveCamera(65, 844 / 390, 0.055, 100);
  return (
    x: number,
    y: number,
    z: number,
    toX: number,
    toY: number,
    toZ: number,
  ) => {
    camera.position.set(x, y, z);
    camera.lookAt(toX, toY, toZ);
    camera.updateMatrixWorld();
    portals.update(camera);
    return portals.visible;
  };
}
it('keeps the corridor and garden through aligned bedroom and facade windows', () => {
  const look = view();
  const front = look(2, 4.6, 7, 9, 4.6, 7);
  expect(front(cube(5.2, 4.6, 7))).toBe(true);
  expect(front(cube(12, 4.6, 7))).toBe(true);
  expect(front(cube(12, 4.6, 11))).toBe(false);
  const back = look(2, 4.6, 7, -5, 4.6, 7);
  expect(back(cube(-3, 4.6, 7))).toBe(false);
  expect(back(cube(12, 4.6, 7))).toBe(false);
});
it('propagates the sight line through three doors and the glass balcony', () => {
  const visible = view()(5.18, 4.55, 3, 5.18, 4.55, 25);
  for (const z of [6, 10, 13, 17, 24, 32])
    expect(visible(cube(5.18, 4.55, z))).toBe(true);
  expect(visible(cube(2, 4.55, 7))).toBe(false);
  const balcony = view()(4, 3.6, 18, 4, 3.6, 25);
  expect(balcony(cube(4, 3.6, 24))).toBe(true);
});
it('allows the view both ways through a stairwell and rejects solid floor slabs', () => {
  const look = view();
  for (const [a, b] of [
    [1.5, 4.5],
    [4.5, 1.5],
  ] as const) {
    expect(look(2.4, a, 13.4, 2.4, b, 13.4)(cube(2.4, b, 13.4))).toBe(true);
    expect(look(2, a, 6.7, 2, b, 6.7)(cube(2, b, 6.7))).toBe(false);
  }
});
it('keeps the near plane open in a doorway and clears interior filters outside', () => {
  const look = view();
  expect(look(5.18, 4.5, 4.92, 5.18, 4.5, 9)(cube(5.18, 4.5, 8))).toBe(true);
  expect(look(2, 4.5, 7, -5, 4.5, 7)(cube(-3, 4.5, 7))).toBe(false);
  expect(look(2, 4.5, -5, 2, 4.5, 7)(cube(-3, 4.5, 7))).toBe(true);
  expect(createPortalView({ ...house, rooms: [] })).toBeUndefined();
});
