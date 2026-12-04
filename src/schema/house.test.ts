import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseHouse } from './house';

const sampleFile = new URL('../../public/samples/house.json', import.meta.url);
const data: unknown = JSON.parse(readFileSync(sampleFile, 'utf8'));
const sample = parseHouse(data);

describe('parseHouse', () => {
  it('preserves the room dimensions in the bundled sample', () => {
    expect(sample).toEqual({
      name: 'Phòng mẫu',
      units: 'm',
      width: 6,
      depth: 4,
      height: 2.8,
    });
  });

  it.each([
    { width: 0 },
    { depth: -1 },
    { height: Infinity },
    { width: NaN },
    { depth: '4' },
    { height: undefined },
    { units: 'cm' },
  ])('rejects invalid geometry or units (%j)', (fields) => {
    expect(() => parseHouse({ ...sample, ...fields })).toThrow();
  });
});
