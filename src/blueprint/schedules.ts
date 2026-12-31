import type { HouseFile } from '../schema/house-file';
import { hasSwingLeaf } from '../schema/plan-geometry';
import { roomMeasurements } from '../schema/surfaces';
import {
  accent,
  elevationMark,
  fitText,
  ink,
  label,
  line,
  number,
  path,
  rect,
  rule,
  secondary,
  svg,
} from './svg';
import type { Drawing } from './svg';

export type OpeningTag = {
  code: string;
  openingId: string;
  type: 'door' | 'window';
  style: 'solid' | 'sliding' | 'frame' | 'window';
  widthMm: number;
  heightMm: number;
  sillMm: number;
};

export type OpeningScheduleRow = {
  code: string;
  label: string;
  widthMm: number;
  heightMm: number;
  sillMm: number;
  byLevel: Map<string, number>;
  total: number;
};

export type AreaRoomEntry = {
  id: string;
  name: string;
  materialLabel: string;
  floorArea: number;
};

export type AreaLevelSummary = {
  levelId: string;
  levelName: string;
  elevation: number;
  rooms: AreaRoomEntry[];
  levelTotal: number;
};

export type AreaSummary = {
  levels: AreaLevelSummary[];
  grandTotal: number;
};

const materialLabels: Record<string, string> = {
  'gach-men': 'Gạch men',
  tile: 'Gạch men',
  go: 'Gỗ',
  wood: 'Gỗ',
  'gach-chong-truot': 'Gạch chống trượt',
  grip: 'Gạch chống trượt',
  da: 'Đá',
  stone: 'Đá',
  marble: 'Đá marble',
  'be-tong': 'Bê tông',
  concrete: 'Bê tông',
  son: 'Sơn',
  paint: 'Sơn',
  'gach-tran': 'Gạch trần',
  'gach-moc': 'Gạch mộc',
  brick: 'Gạch trần',
  'thach-cao': 'Thạch cao',
  'mai-tre': 'Mái tre',
  'mai-bang': 'Mái bằng',
  co: 'Cỏ',
};

export function materialName(raw: string): string {
  return materialLabels[raw.trim().toLowerCase()] ?? raw;
}

const doorOrder: Record<OpeningTag['style'], number> = {
  solid: 0,
  sliding: 1,
  frame: 2,
  window: 3,
};

const openingStyleLabels: Record<OpeningTag['style'], string> = {
  solid: 'Cửa đi mở quay',
  sliding: 'Cửa đi lùa',
  frame: 'Khung cửa, không cánh',
  window: 'Cửa sổ',
};

export function buildOpeningCatalog(house: HouseFile): {
  byId: Map<string, OpeningTag>;
  rows: OpeningScheduleRow[];
} {
  const walls = new Map(house.walls.map((w) => [w.id, w]));
  type Group = {
    key: string;
    type: 'door' | 'window';
    style: OpeningTag['style'];
    widthMm: number;
    heightMm: number;
    sillMm: number;
    openings: { id: string; levelId: string }[];
  };
  const groups = new Map<string, Group>();

  for (const opening of house.openings) {
    if (opening.doorStyle === 'passage') continue;
    const wall = walls.get(opening.wallId);
    if (!wall) continue;
    const style: OpeningTag['style'] =
      opening.type === 'window'
        ? 'window'
        : (opening.doorStyle ?? (hasSwingLeaf(opening) ? 'solid' : 'frame'));
    const widthMm = Math.round(opening.width * 1000);
    const heightMm = Math.round(opening.height * 1000);
    const sillMm = Math.round(opening.sillHeight * 1000);
    const key = `${opening.type}:${style}:${widthMm}:${heightMm}:${sillMm}`;
    const existing = groups.get(key) ?? {
      key,
      type: opening.type,
      style,
      widthMm,
      heightMm,
      sillMm,
      openings: [],
    };
    existing.openings.push({ id: opening.id, levelId: wall.levelId });
    groups.set(key, existing);
  }

  const doors = [...groups.values()]
    .filter((g) => g.type === 'door')
    .sort(
      (a, b) =>
        doorOrder[a.style] - doorOrder[b.style] ||
        b.widthMm - a.widthMm ||
        b.heightMm - a.heightMm ||
        a.sillMm - b.sillMm,
    );
  const windows = [...groups.values()]
    .filter((g) => g.type === 'window')
    .sort(
      (a, b) =>
        b.widthMm - a.widthMm || b.heightMm - a.heightMm || a.sillMm - b.sillMm,
    );

  const byId = new Map<string, OpeningTag>();
  const rows: OpeningScheduleRow[] = [];

  const register = (group: Group, code: string) => {
    const byLevel = new Map<string, number>();
    for (const item of group.openings) {
      byId.set(item.id, {
        code,
        openingId: item.id,
        type: group.type,
        style: group.style,
        widthMm: group.widthMm,
        heightMm: group.heightMm,
        sillMm: group.sillMm,
      });
      byLevel.set(item.levelId, (byLevel.get(item.levelId) ?? 0) + 1);
    }
    rows.push({
      code,
      label: openingStyleLabels[group.style],
      widthMm: group.widthMm,
      heightMm: group.heightMm,
      sillMm: group.sillMm,
      byLevel,
      total: group.openings.length,
    });
  };

  doors.forEach((group, i) => register(group, `D${i + 1}`));
  windows.forEach((group, i) => register(group, `W${i + 1}`));

  return { byId, rows };
}

export function buildAreaSummary(house: HouseFile): AreaSummary {
  const measurements = roomMeasurements(house);
  const sortedLevels = [...house.levels].sort(
    (a, b) => a.elevation - b.elevation,
  );
  let grandTotal = 0;
  const levels: AreaLevelSummary[] = sortedLevels.map((level) => {
    const rooms = house.rooms
      .filter((r) => r.levelId === level.id)
      .map((r) => ({
        id: r.id,
        name: r.name,
        materialLabel: materialName(r.floorMaterial),
        floorArea: measurements.get(r.id)?.floorArea ?? 0,
      }));
    const levelTotal = rooms.reduce((sum, r) => sum + r.floorArea, 0);
    grandTotal += levelTotal;
    return {
      levelId: level.id,
      levelName: level.name,
      elevation: level.elevation,
      rooms,
      levelTotal,
    };
  });
  return { levels, grandTotal };
}

function formatAreaVi(area: number): string {
  return `${area.toLocaleString('vi-VN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function drawLegend(x: number, y: number, width: number): string {
  const items: { label: string; swatch: string }[] = [
    {
      label: 'Tường cắt đặc',
      swatch: rect(0, -1.6, 8, 3.2, { fill: ink }),
    },
    {
      label: 'Lan can kính',
      swatch: rect(0, -1.1, 8, 2.2, {
        fill: '#c2e4e7',
        stroke: ink,
        'stroke-width': 0.2,
      }),
    },
    {
      label: 'Cửa đi mở quay',
      swatch:
        line([1.5, 1.4], [1.5, -1.6], { stroke: ink, 'stroke-width': 0.28 }) +
        path('M4.5 1.4A3 3 0 0 0 1.5 -1.6', {
          stroke: secondary,
          'stroke-width': 0.2,
        }),
    },
    {
      label: 'Cửa đi lùa',
      swatch:
        line([0.5, -0.5], [5.2, -0.5], { stroke: ink, 'stroke-width': 0.4 }) +
        line([2.8, 0.7], [7.5, 0.7], { stroke: ink, 'stroke-width': 0.24 }),
    },
    {
      label: 'Cửa sổ',
      swatch:
        rect(0, -1.2, 8, 2.4, {
          fill: '#e6f1f4',
          stroke: ink,
          'stroke-width': 0.2,
        }) +
        line([0, -0.35], [8, -0.35], { stroke: ink, 'stroke-width': 0.2 }) +
        line([0, 0.35], [8, 0.35], { stroke: ink, 'stroke-width': 0.2 }),
    },
    {
      label: 'Đường cắt A–A / B–B',
      swatch: line([0, 0], [8, 0], {
        stroke: accent,
        'stroke-width': 0.34,
        'stroke-dasharray': '3.2 1 0.6 1',
      }),
    },
    {
      label: 'Trục định vị',
      swatch:
        line([0, 0], [4.5, 0], {
          stroke: '#7b8f99',
          'stroke-width': 0.16,
          'stroke-dasharray': '2.4 0.8 0.4 0.8',
        }) +
        svg('circle', {
          cx: 6.2,
          cy: 0,
          r: 1.7,
          fill: '#fff',
          stroke: secondary,
          'stroke-width': 0.22,
        }) +
        label('1', [6.2, 0.65], 1.85, {
          'text-anchor': 'middle',
          'font-weight': 700,
        }),
    },
    {
      label: 'Cao độ sàn (mm)',
      swatch:
        path('M1.5 1.1L3.3 -1.3H-0.3Z', { fill: accent }) +
        label('+0', [4.1, 0.7], 2.0, { fill: accent, 'font-weight': 700 }),
    },
  ];
  const headerH = 6.2;
  const colW = width / 2;
  const rowH = 6.2;
  const rowsCount = Math.ceil(items.length / 2);
  const bodyH = rowsCount * rowH + 2.4;
  const cells = items
    .map((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = x + 3.5 + col * colW;
      const cy = y + headerH + 3.8 + row * rowH;
      return (
        svg(
          'g',
          { transform: `translate(${number(cx)} ${number(cy)})` },
          item.swatch,
        ) +
        label(item.label, [cx + 10.5, cy + 0.78], 2.15, {
          fill: ink,
          ...fitText(item.label, 2.15, colW - 16),
        })
      );
    })
    .join('');
  return svg(
    'g',
    { 'data-schedule': 'legend' },
    rect(x, y, width, headerH + bodyH, {
      fill: '#fff',
      stroke: ink,
      'stroke-width': 0.25,
    }) +
      rect(x, y, width, headerH, {
        fill: '#edf3f4',
        stroke: ink,
        'stroke-width': 0.25,
      }) +
      label('CHÚ GIẢI KÝ HIỆU BẢN VẼ', [x + 3, y + 4.2], 2.35, {
        'font-weight': 700,
        fill: ink,
      }) +
      cells,
  );
}

type AreaRow =
  | {
      kind: 'level';
      title: string;
      elev: string;
      subtotal: number;
      continued?: boolean;
    }
  | { kind: 'room'; name: string; material: string; area: number }
  | { kind: 'empty' };

const sheetHeight = 146;
const legendHeight = 33.4;
const headerHeight = 11.4;
const footerHeight = 6.2;
const minOpeningRow = 3.6;
const minAreaRow = 3.4;

// Rows stay legible at these limits, and every page fits an A4 sheet.
const firstOpeningRows = Math.floor(
  (sheetHeight - legendHeight - 6 - headerHeight) / minOpeningRow,
);
const nextOpeningRows = Math.floor(
  (sheetHeight - headerHeight) / minOpeningRow,
);
const areaRowsPerPage = Math.floor(
  (sheetHeight - headerHeight - footerHeight) / minAreaRow,
);

function openingPages(rows: OpeningScheduleRow[]): OpeningScheduleRow[][] {
  const pages = [rows.slice(0, firstOpeningRows)];
  for (let i = firstOpeningRows; i < rows.length; i += nextOpeningRows)
    pages.push(rows.slice(i, i + nextOpeningRows));
  return pages;
}

// Repeat the level heading when its rooms continue on the next page.
function areaPages(area: AreaSummary): AreaRow[][] {
  const pages: AreaRow[][] = [[]];
  for (const level of area.levels) {
    const heading: AreaRow = {
      kind: 'level',
      title: level.levelName,
      elev: elevationMark(level.elevation),
      subtotal: level.levelTotal,
    };
    const spare = areaRowsPerPage - pages.at(-1)!.length;
    // Avoid a heading alone at the foot of a page.
    if (spare < Math.min(2, 1 + level.rooms.length)) pages.push([]);
    pages.at(-1)!.push(heading);
    for (const room of level.rooms) {
      if (pages.at(-1)!.length >= areaRowsPerPage)
        pages.push([{ ...heading, continued: true }]);
      pages.at(-1)!.push({
        kind: 'room',
        name: room.name,
        material: room.materialLabel,
        area: room.floorArea,
      });
    }
  }
  if (!pages[0]!.length) pages[0]!.push({ kind: 'empty' });
  return pages;
}

export function drawScheduleSheets(house: HouseFile): Drawing[] {
  const openings = openingPages(buildOpeningCatalog(house).rows);
  const area = buildAreaSummary(house);
  const areas = areaPages(area);
  return Array.from(
    { length: Math.max(openings.length, areas.length) },
    (_, page) =>
      drawSchedulePage(house, page, openings[page], areas[page], {
        grandTotal: area.grandTotal,
        last: page === areas.length - 1,
      }),
  );
}

function shortName(name: string): string {
  const letters = Array.from(name.trim());
  return letters.length > 10 ? letters.slice(0, 9).join('') + '…' : name.trim();
}

function drawSchedulePage(
  house: HouseFile,
  page: number,
  openingRows: OpeningScheduleRow[] | undefined,
  areaRows: AreaRow[] | undefined,
  area: { grandTotal: number; last: boolean },
): Drawing {
  const rows = openingRows ?? [];
  const totalWidth = 264;
  const leftW = 134;
  const rightX = 140;
  const rightW = totalWidth - rightX;

  // --- Left column: Opening schedule + Legend ---
  const legendH = page === 0 ? legendHeight : 0;
  const openingHeaderH = headerHeight;
  const openingBodyBudget =
    sheetHeight - legendH - (legendH ? 6 : 0) - openingHeaderH;
  const openingRowCount = Math.max(1, rows.length);
  const openingRowH = Math.min(
    5.6,
    Math.max(minOpeningRow, openingBodyBudget / openingRowCount),
  );
  const openingFont = openingRowH >= 4.8 ? 2.15 : 1.85;
  const sortedLevels = [...house.levels].sort(
    (a, b) => a.elevation - b.elevation,
  );
  const showLevelCols = sortedLevels.length >= 2 && sortedLevels.length <= 4;
  const levelColW = sortedLevels.length === 2 ? 12 : 11;
  const oCols: number[] = showLevelCols
    ? (() => {
        const codeW = 11;
        const dimW = 26;
        const sillW = 13;
        const totalW = 13;
        const typeW =
          leftW -
          codeW -
          dimW -
          sillW -
          levelColW * sortedLevels.length -
          totalW;
        const cols = [0, codeW, codeW + typeW, codeW + typeW + dimW];
        let x = cols.at(-1)! + sillW;
        cols.push(x);
        for (let i = 0; i < sortedLevels.length; i++) {
          x += levelColW;
          cols.push(x);
        }
        cols.push(leftW);
        return cols;
      })()
    : [0, 14, 62, 96, 117, leftW];
  const openingTotalH = openingHeaderH + openingRowCount * openingRowH;
  const totalColIdx = oCols.length - 2;

  const openingRowsSvg = rows.length
    ? rows
        .map((row, i) => {
          const ry = openingHeaderH + i * openingRowH;
          const cy = ry + openingRowH * 0.64;
          const dim = `${row.widthMm} × ${row.heightMm}`;
          const levelCells = showLevelCols
            ? sortedLevels
                .map((lvl, li) => {
                  const cx = (oCols[4 + li]! + oCols[5 + li]!) / 2;
                  const count = row.byLevel.get(lvl.id) ?? 0;
                  return label(
                    count ? String(count) : '–',
                    [cx, cy],
                    openingFont,
                    {
                      'text-anchor': 'middle',
                      fill: count ? ink : rule,
                    },
                  );
                })
                .join('')
            : '';
          return (
            (i % 2 === 1
              ? rect(0, ry, leftW, openingRowH, { fill: '#f6f9fa' })
              : '') +
            line([0, ry], [leftW, ry], { stroke: rule, 'stroke-width': 0.16 }) +
            label(row.code, [(oCols[0]! + oCols[1]!) / 2, cy], openingFont, {
              'text-anchor': 'middle',
              'font-weight': 700,
              fill: accent,
            }) +
            label(row.label, [oCols[1]! + 2.0, cy], openingFont, {
              ...fitText(row.label, openingFont, oCols[2]! - oCols[1]! - 3.2),
            }) +
            label(dim, [(oCols[2]! + oCols[3]!) / 2, cy], openingFont, {
              'text-anchor': 'middle',
              ...fitText(dim, openingFont, oCols[3]! - oCols[2]! - 2),
            }) +
            label(
              String(row.sillMm),
              [(oCols[3]! + oCols[4]!) / 2, cy],
              openingFont,
              {
                'text-anchor': 'middle',
                fill: secondary,
              },
            ) +
            levelCells +
            label(
              String(row.total),
              [(oCols[totalColIdx]! + oCols[totalColIdx + 1]!) / 2, cy],
              openingFont,
              {
                'text-anchor': 'middle',
                'font-weight': 700,
              },
            )
          );
        })
        .join('')
    : label(
        'Chưa có cửa đi hoặc cửa sổ.',
        [leftW / 2, openingHeaderH + openingRowH * 0.64],
        2.1,
        {
          'text-anchor': 'middle',
          fill: secondary,
        },
      );

  const levelHeaders = showLevelCols
    ? sortedLevels
        .map((level, li) =>
          label(
            shortName(level.name),
            [(oCols[4 + li]! + oCols[5 + li]!) / 2, 9.5],
            2.0,
            {
              'text-anchor': 'middle',
              'font-weight': 700,
              ...fitText(shortName(level.name), 2.0, levelColW - 1),
            },
          ),
        )
        .join('')
    : '';

  const openingTable = !openingRows
    ? ''
    : svg(
        'g',
        { 'data-schedule': 'openings' },
        rect(0, 0, leftW, openingTotalH, {
          fill: '#fff',
          stroke: ink,
          'stroke-width': 0.25,
        }) +
          rect(0, 0, leftW, openingHeaderH, {
            fill: '#edf3f4',
            stroke: ink,
            'stroke-width': 0.25,
          }) +
          label('BẢNG THỐNG KÊ CỬA ĐI & CỬA SỔ', [3, 4.3], 2.4, {
            'font-weight': 700,
          }) +
          line([0, 6.2], [leftW, 6.2], { stroke: ink, 'stroke-width': 0.2 }) +
          label('Mã', [(oCols[0]! + oCols[1]!) / 2, 9.5], 2.0, {
            'text-anchor': 'middle',
            'font-weight': 700,
          }) +
          label('Loại cửa', [oCols[1]! + 2.0, 9.5], 2.0, {
            'font-weight': 700,
          }) +
          label('R × C (mm)', [(oCols[2]! + oCols[3]!) / 2, 9.5], 2.0, {
            'text-anchor': 'middle',
            'font-weight': 700,
            ...fitText('R × C (mm)', 2.0, oCols[3]! - oCols[2]! - 2),
          }) +
          label('Bậu', [(oCols[3]! + oCols[4]!) / 2, 9.5], 2.0, {
            'text-anchor': 'middle',
            'font-weight': 700,
          }) +
          levelHeaders +
          label(
            showLevelCols ? 'Tổng' : 'SL',
            [(oCols[totalColIdx]! + oCols[totalColIdx + 1]!) / 2, 9.5],
            2.0,
            {
              'text-anchor': 'middle',
              'font-weight': 700,
            },
          ) +
          openingRowsSvg +
          oCols
            .slice(1, -1)
            .map((cx) =>
              line([cx, 6.2], [cx, openingTotalH], {
                stroke: rule,
                'stroke-width': 0.16,
              }),
            )
            .join(''),
      );

  const legendY = openingTotalH + 6;
  const legendSvg = legendH ? drawLegend(0, legendY, leftW) : '';
  const leftBottom = !openingRows
    ? 0
    : legendH
      ? legendY + legendH
      : openingTotalH;

  // --- Right column: Area summary ---
  if (!areaRows)
    return {
      bounds: { left: 0, top: 0, right: totalWidth, bottom: leftBottom },
      content: openingTable + legendSvg,
    };
  const areaHeaderH = headerHeight;
  const areaFooterH = area.last ? footerHeight : 0;
  const areaBodyBudget = sheetHeight - areaHeaderH - areaFooterH;
  const areaRowH = Math.min(
    5.6,
    Math.max(minAreaRow, areaBodyBudget / areaRows.length),
  );
  const areaFont = areaRowH >= 4.6 ? 2.15 : areaRowH >= 3.9 ? 1.9 : 1.7;
  const aCols = [0, 56, 74, 100, rightW];
  const areaTotalH = areaHeaderH + areaRows.length * areaRowH + areaFooterH;

  const areaRowsSvg = areaRows
    .map((row, i) => {
      const ry = areaHeaderH + i * areaRowH;
      const cy = ry + areaRowH * 0.65;
      if (row.kind === 'empty') {
        return label('Chưa có phòng.', [rightW / 2, cy], 2.1, {
          'text-anchor': 'middle',
          fill: secondary,
        });
      }
      if (row.kind === 'level') {
        const title = row.title + (row.continued ? ' (tiếp)' : '');
        return (
          rect(0, ry, rightW, areaRowH, { fill: '#f0f5f5' }) +
          line([0, ry], [rightW, ry], { stroke: rule, 'stroke-width': 0.2 }) +
          label(title, [2.4, cy], areaFont, {
            'font-weight': 700,
            fill: ink,
            ...fitText(title, areaFont, aCols[1]! - 4),
          }) +
          label(row.elev, [aCols[1]! + 9, cy], areaFont, {
            'text-anchor': 'middle',
            fill: accent,
            'font-weight': 700,
          }) +
          label(formatAreaVi(row.subtotal), [rightW - 2.6, cy], areaFont, {
            'text-anchor': 'end',
            'font-weight': 700,
            fill: accent,
          })
        );
      }
      return (
        line([0, ry], [rightW, ry], {
          stroke: '#d6dfe3',
          'stroke-width': 0.14,
        }) +
        label(row.name, [4.6, cy], areaFont, {
          ...fitText(row.name, areaFont, aCols[1]! - 6.5),
        }) +
        label(row.material, [aCols[2]! + 2, cy], areaFont, {
          fill: secondary,
          ...fitText(row.material, areaFont, aCols[3]! - aCols[2]! - 3),
        }) +
        label(formatAreaVi(row.area), [rightW - 2.6, cy], areaFont, {
          'text-anchor': 'end',
        })
      );
    })
    .join('');

  const footerY = areaHeaderH + areaRows.length * areaRowH;
  const areaTable = svg(
    'g',
    {
      transform: `translate(${rightX} 0)`,
      'data-schedule': 'areas',
    },
    rect(0, 0, rightW, areaTotalH, {
      fill: '#fff',
      stroke: ink,
      'stroke-width': 0.25,
    }) +
      rect(0, 0, rightW, areaHeaderH, {
        fill: '#edf3f4',
        stroke: ink,
        'stroke-width': 0.25,
      }) +
      label('BẢNG TỔNG HỢP DIỆN TÍCH SÀN', [3, 4.3], 2.4, {
        'font-weight': 700,
      }) +
      line([0, 6.2], [rightW, 6.2], { stroke: ink, 'stroke-width': 0.2 }) +
      label('Tầng / Phòng', [2.4, 9.5], 2.0, { 'font-weight': 700 }) +
      label('Cao độ', [aCols[1]! + 9, 9.5], 2.0, {
        'text-anchor': 'middle',
        'font-weight': 700,
      }) +
      label('Vật liệu', [aCols[2]! + 2, 9.5], 2.0, { 'font-weight': 700 }) +
      label('DT (m²)', [rightW - 2.6, 9.5], 2.0, {
        'text-anchor': 'end',
        'font-weight': 700,
      }) +
      areaRowsSvg +
      aCols
        .slice(1, -1)
        .map((cx) =>
          line([cx, 6.2], [cx, footerY], {
            stroke: rule,
            'stroke-width': 0.14,
          }),
        )
        .join('') +
      (area.last
        ? rect(0, footerY, rightW, areaFooterH, {
            fill: '#e7f0f1',
            stroke: ink,
            'stroke-width': 0.25,
          }) +
          label('TỔNG DIỆN TÍCH SÀN', [2.6, footerY + 4.15], 2.2, {
            'font-weight': 700,
          }) +
          label(
            `${formatAreaVi(area.grandTotal)} m²`,
            [rightW - 2.6, footerY + 4.15],
            2.25,
            {
              'text-anchor': 'end',
              'font-weight': 700,
              fill: accent,
              'data-total-area': formatAreaVi(area.grandTotal),
            },
          )
        : ''),
  );

  return {
    bounds: {
      left: 0,
      top: 0,
      right: totalWidth,
      bottom: Math.max(leftBottom, areaTotalH),
    },
    content: openingTable + legendSvg + areaTable,
  };
}
