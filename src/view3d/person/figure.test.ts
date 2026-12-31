import { Box3, type BufferAttribute, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { fromArm, handPose, toArm } from './anatomy';
import { createFigure, createGrip } from './figure';
import { bindHand, bindLower, bindUpper, createRig } from './skeleton';
import { standingPerson } from './standing';

function expectFinite(geometry: BufferGeometry) {
  for (const { array } of Object.values(geometry.attributes))
    expect(array.every(Number.isFinite)).toBe(true);
  const count = geometry.getAttribute('position').count;
  const index = geometry.index!.array;
  expect(index.length % 3).toBe(0);
  expect(index.every((i) => i < count)).toBe(true);
}
const size = (geometry: BufferGeometry) =>
  new Box3().setFromBufferAttribute(
    geometry.getAttribute('position') as BufferAttribute,
  );

describe('sculpted figure', () => {
  it.each(['sport', 'casual'] as const)(
    'builds a complete %s figure',
    (outfit) => {
      const geometry = createFigure(outfit, 'low');
      expectFinite(geometry);
      const bones = createRig().skeleton.bones.length;
      const indices = geometry.getAttribute('skinIndex').array;
      expect(indices.every((bone) => bone < bones)).toBe(true);
      const weights = geometry.getAttribute('skinWeight');
      for (let i = 0; i < weights.count; i += 7) {
        let sum = 0;
        for (let n = 0; n < 4; n++) sum += weights.getComponent(i, n);
        expect(sum).toBeCloseTo(1, 5);
      }
      const { min, max } = size(geometry);
      expect(max.x).toBeCloseTo(-min.x, 2);
      // Figures of one kind share their geometry.
      expect(createFigure(outfit, 'low')).toBe(geometry);
    },
  );
  it('closes the grip around a phone-sized object', () => {
    const grip = createGrip('low');
    expectFinite(grip);
    const curled = handPose(0.8).segments,
      open = handPose(0).segments;
    // Fingertips move towards the palm (-X) and back up the hand.
    for (const tip of [2, 5, 8, 11]) {
      expect(curled[tip]![1][0]).toBeLessThan(open[tip]![1][0] - 0.03);
      expect(curled[tip]![1][1]).toBeGreaterThan(open[tip]![1][1]);
    }
    grip.dispose();
  });
  it('stands a person 1 m tall on the floor, facing +Z', () => {
    const { body, shirt } = standingPerson();
    expectFinite(body);
    expectFinite(shirt);
    const { min, max } = size(body);
    expect(min.y).toBeCloseTo(0, 6);
    expect(max.y).toBeCloseTo(1, 6);
    // The toes reach further from the ankles than the heels.
    expect(max.z).toBeGreaterThan(-min.z);
    expect(size(shirt).max.y).toBeLessThan(0.9);
    expect(shirt.hasAttribute('uv')).toBe(true);
  });
});

describe('joint weights', () => {
  const total = (weights: [number, number][]) =>
    weights.reduce((sum, [, weight]) => sum + weight, 0);
  it('maps the arm to body space and back', () => {
    const [x, y, z] = fromArm(...toArm(0.31, 0.22, -0.04));
    expect(x).toBeCloseTo(0.31, 9);
    expect(y).toBeCloseTo(0.22, 9);
    expect(z).toBeCloseTo(-0.04, 9);
  });
  it('adds up to one everywhere on the body', () => {
    for (let y = -0.9; y <= 0.75; y += 0.05)
      for (const x of [-0.4, -0.2, -0.1, 0, 0.05, 0.15, 0.3]) {
        expect(total(bindLower(x, y))).toBeCloseTo(1, 9);
        expect(total(bindLower(x, y, true))).toBeCloseTo(1, 9);
        expect(total(bindUpper(x, y, 0))).toBeCloseTo(1, 9);
        expect(total(bindHand(1, [x / 10, y, -0.03]))).toBeCloseTo(1, 9);
      }
  });
  it('separates the legs below the crotch', () => {
    const left = createRig().skeleton.bones.length;
    const bones = (x: number) =>
      new Set(
        bindLower(x, -0.3)
          .filter(([, w]) => w > 0)
          .map(([bone]) => bone),
      );
    expect(left).toBe(31);
    for (const bone of bones(0.01)) expect(bones(-0.01).has(bone)).toBe(false);
  });
});
