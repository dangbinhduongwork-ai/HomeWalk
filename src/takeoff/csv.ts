import { estimateCost } from './prices';
import type { Prices } from './prices';
import { dimensions } from './quantities';
import type { Takeoff } from './quantities';

type Cell = string | number | undefined;

function csvCell(value: Cell): string {
  if (value === undefined) return '';
  if (typeof value === 'number') {
    return String(
      Number.isInteger(value) ? value : Number(value.toPrecision(15)),
    );
  }
  // Keep user-entered names and material labels as text when opened in a spreadsheet.
  const safe = /^[\t\r\n]|^\s*[=+\-@＝＋－＠]/u.test(value)
    ? `'${value}`
    : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function takeoffCsv(takeoff: Takeoff, prices: Prices): string {
  const estimate = estimateCost(takeoff, prices);
  const rows: Cell[][] = [
    [
      'Phạm vi',
      'Mã tầng',
      'Tầng',
      'Hạng mục',
      'Đối tượng',
      'Chi tiết',
      'Đơn vị',
      'Khối lượng',
      'Đơn giá (VND)',
      'Thành tiền (VND)',
    ],
  ];

  for (const [index, level] of [...takeoff.levels, undefined].entries()) {
    const scope = level ? 'Theo tầng' : 'Toàn nhà';
    const location = [scope, level?.id, level?.name];
    for (const line of takeoff.lines) {
      const cost = estimate.lines.get(line.key);
      rows.push([
        ...location,
        line.label,
        '',
        line.detail,
        line.unit,
        level ? line.quantities[index] : line.total,
        line.rate && line.total > 0 ? prices.get(line.key) : undefined,
        level ? cost?.levels[index] : cost?.total,
      ]);
    }
    const cost = level ? estimate.levels[index]! : estimate.total;
    rows.push([
      ...location,
      'Ước tính sơ bộ',
      '',
      `${cost.priced}/${cost.items} hạng mục có đơn giá`,
      'VND',
      undefined,
      undefined,
      cost.priced > 0 ? cost.amount : undefined,
    ]);
  }

  for (const {
    level,
    room,
    floorArea,
    ceilingArea,
    paintedCeiling,
  } of takeoff.rooms) {
    const location = ['Theo phòng', level.id, level.name];
    rows.push(
      [
        ...location,
        'Diện tích sàn',
        room.name,
        room.floorMaterial,
        'm²',
        floorArea,
      ],
      [
        ...location,
        'Diện tích trần',
        room.name,
        room.ceilingMaterial ?? 'Chưa khai báo',
        'm²',
        ceilingArea,
      ],
      [
        ...location,
        'Sơn trần',
        room.name,
        room.ceilingMaterial ?? 'Chưa khai báo',
        'm²',
        paintedCeiling,
      ],
    );
  }
  for (const { from, to, stair, footprint, rise } of takeoff.stairs) {
    const location = ['Theo cầu thang', from.id, from.name];
    rows.push(
      [...location, 'Cầu thang', stair.id, to.name, 'bộ', 1],
      [
        ...location,
        'Diện tích chiếu bằng cầu thang',
        stair.id,
        dimensions(stair.width, stair.length),
        'm²',
        footprint,
      ],
      [...location, 'Chênh cao cầu thang', stair.id, to.name, 'm', rise],
    );
  }

  return (
    '\uFEFF' +
    rows
      .map((row) =>
        Array.from({ length: 10 }, (_, index) => csvCell(row[index])).join(','),
      )
      .join('\r\n') +
    '\r\n'
  );
}
