import { expect, it } from 'vitest';
import { Mesh, MeshStandardMaterial } from 'three';
import sample from '../../public/samples/nha-6x20-loi-vao-tang-2.json';
import { parseHouseFile } from '../schema/house-file';
import { HouseScene } from './house-scene';
import { InteriorLight } from './interior-light';

const house = parseHouseFile(sample);
it('reuses baked illumination until a wall, opening or furnishing changes', () => {
  const light = new InteriorLight();
  light.update(house);
  const texture = light.texture!,
    before = texture.version;
  const data = texture.image.data!.slice();
  light.update(house);
  expect(texture.version).toBe(before);
  light.update({ ...house, furniture: [] });
  expect(light.texture).toBe(texture);
  expect(texture.version).toBeGreaterThan(before);
  expect(texture.image.data!.some((n, i) => n !== data[i])).toBe(true);
  light.dispose();
});
it('keeps lighting on separate UVs, shades rooms at night and shuts out sun with the ceiling', () => {
  const model = new HouseScene(house);
  try {
    const wall = model.model.getObjectByName('wall:t2-khach-ngu')!.children[0];
    const ceiling =
      model.model.getObjectByName('ceiling:t2-khach')!.children[0]!;
    expect(ceiling.castShadow).toBe(true);
    if (
      !(wall instanceof Mesh) ||
      !(wall.material instanceof MeshStandardMaterial)
    )
      throw Error('missing wall');
    const uv = wall.geometry.getAttribute('uv1');
    expect(uv.count).toBe(wall.geometry.getAttribute('position').count);
    expect(Math.min(...uv.array)).toBeGreaterThan(0);
    expect(Math.max(...uv.array)).toBeLessThan(1);
    expect(wall.material.lightMap?.channel).toBe(1);
    const day = wall.material.lightMapIntensity;
    model.setNight(true);
    expect(wall.material.lightMapIntensity).toBeLessThan(day);
    model.setNight(false);
    expect(wall.material.lightMapIntensity).toBe(day);
  } finally {
    model.dispose();
  }
});
