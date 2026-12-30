import { describe, expect, it } from 'vitest';
import sample from '../../public/samples/nha-ong-5x20.json';
import { parseHouseFile } from '../schema/house-file';
import type { HouseFile } from '../schema/house-file';
import { exportPlanDxf, exportProfileDxf } from './dxf';
import { projector } from './profile-geometry';

const house = parseHouseFile(sample);

describe('DXF export', () => {
  it('exports valid AutoCAD R12 DXF for a floor plan with expected layers', () => {
    const dxf = exportPlanDxf(house, house.levels[0]!.id);
    expect(dxf.startsWith('0\nSECTION\n2\nHEADER')).toBe(true);
    expect(dxf).toContain('$ACADVER\n1\nAC1015');
    expect(dxf.endsWith('0\nENDSEC\n0\nEOF\n')).toBe(true);
    for (const layer of ['WALL', 'OPENING', 'STAIR', 'FURNITURE', 'GRID']) {
      expect(dxf).toContain(`\n${layer}\n`);
    }
    expect(dxf).toContain('$INSUNITS\n70\n4');
  });

  it('respects furniture, grid, and asciiOnly toggles and handles empty houses', () => {
    const bare = exportPlanDxf(house, house.levels[0]!.id, {
      showFurniture: false,
      showGrid: false,
    });
    expect(bare).not.toContain('0\nPOLYLINE\n8\nFURNITURE');
    expect(bare).not.toContain('0\nLINE\n8\nGRID');

    const ascii = exportPlanDxf(house, house.levels[0]!.id, {
      asciiOnly: true,
    });
    expect(ascii).toContain('Phong khach');
    expect(ascii).not.toContain('Phòng khách');

    const empty: HouseFile = {
      version: 1,
      meta: { name: 'Empty', northAngleDeg: 0 },
      levels: [
        {
          id: 't1',
          name: 'Tầng 1',
          elevation: 0,
          height: 3,
          floorThickness: 0.15,
        },
      ],
      walls: [],
      openings: [],
      rooms: [],
      stairs: [],
      furniture: [],
    };
    const emptyDxf = exportPlanDxf(empty, 't1');
    expect(emptyDxf).toContain('0\nENDSEC\n0\nEOF\n');
  });

  it('exports valid DXF for elevation/section profiles', () => {
    const proj = projector([0, 0], [1, 0])!;
    const dxf = exportProfileDxf(house, proj, false);
    expect(dxf.startsWith('0\nSECTION\n2\nHEADER')).toBe(true);
    expect(dxf).toContain('0\nLINE\n8\nWALL');
    expect(dxf.endsWith('0\nENDSEC\n0\nEOF\n')).toBe(true);
  });
});
