import { describe, expect, it } from 'vitest';
import sample from '../../public/samples/nha-ong-5x20.json';
import entrySample from '../../public/samples/nha-6x20-loi-vao-tang-2.json';
import { parseHouseFile } from '../schema/house-file';
import type { HouseFile } from '../schema/house-file';
import { exportPlanDxf, exportProfileDxf, exportSheetDxf } from './dxf';
import { defaultCut } from './plan';
import { projector, sectionProjector } from './profile-geometry';
import { generateSheets } from './sheets';

const house = parseHouseFile(sample);
const entryHouse = parseHouseFile(entrySample);

describe('DXF export', () => {
  it('exports spec-compliant AutoCAD R12 DXF for a floor plan with expected layers', () => {
    const dxf = exportPlanDxf(house, house.levels[0]!.id);
    expect(dxf.startsWith('0\nSECTION\n2\nHEADER')).toBe(true);
    expect(dxf).toContain('$ACADVER\n1\nAC1009');
    expect(dxf).not.toContain('$INSUNITS');
    expect(dxf).toContain('0\nLAYER\n2\n0\n70\n0\n62\n7\n6\nCONTINUOUS');
    expect(dxf).toContain('66\n1\n10\n0\n20\n0\n30\n0\n70\n1');
    expect(dxf.endsWith('0\nENDSEC\n0\nEOF\n')).toBe(true);
    for (const layer of ['WALL', 'OPENING', 'STAIR', 'FURNITURE', 'GRID']) {
      expect(dxf).toContain(`\n${layer}\n`);
    }
    // Non-ASCII Vietnamese text should be encoded as AutoCAD \U+XXXX escapes in R12 mode.
    expect(dxf).toContain('\\U+');
    expect(dxf).not.toContain('Phòng khách');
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
    expect(ascii).not.toContain('\\U+');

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

  it('omits duplicate closing vertex on closed wall polylines and includes site terrain in section DXF', () => {
    const planDxf = exportPlanDxf(house, house.levels[0]!.id);
    const wallPolyMatch = planDxf.match(
      /0\nPOLYLINE\n8\nWALL[\s\S]*?0\nSEQEND\n8\nWALL/,
    );
    expect(wallPolyMatch).toBeTruthy();
    const verts = [
      ...wallPolyMatch![0].matchAll(
        /0\nVERTEX\n8\nWALL\n10\n([^\n]+)\n20\n([^\n]+)/g,
      ),
    ];
    expect(verts.length).toBe(4);
    expect([verts[0]![1], verts[0]![2]]).not.toEqual([
      verts.at(-1)![1],
      verts.at(-1)![2],
    ]);

    const proj = projector([0, 0], [1, 0])!;
    const dxf = exportProfileDxf(house, proj, false);
    expect(dxf.startsWith('0\nSECTION\n2\nHEADER')).toBe(true);
    expect(dxf).toContain('0\nLINE\n8\nWALL');
    expect(dxf.endsWith('0\nENDSEC\n0\nEOF\n')).toBe(true);

    const cut = defaultCut(entryHouse)!;
    const secProj = sectionProjector(cut)!;
    const secDxf = exportProfileDxf(entryHouse, secProj, true);
    expect(secDxf).toContain('0\nPOLYLINE\n8\nSITE');
  });

  it('exports DXF for every drawable sheet type and skips schedule sheets', () => {
    const sheets = generateSheets(house, {
      paper: 'A3',
      scale: 100,
      date: '31/12/2026',
    });
    for (const sheet of sheets) {
      const result = exportSheetDxf(house, sheet);
      if (sheet.id === 'schedule') {
        expect(result).toBeUndefined();
      } else {
        expect(result).toBeDefined();
        expect(result!.startsWith('0\nSECTION\n2\nHEADER')).toBe(true);
        expect(result!.endsWith('0\nENDSEC\n0\nEOF\n')).toBe(true);
      }
    }
  });
});
