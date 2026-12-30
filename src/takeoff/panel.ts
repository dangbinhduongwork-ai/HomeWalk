import type { HouseFile } from '../schema/house-file';
import { takeoffCsv } from './csv';
import {
  estimateCost,
  LINE_PREFIX,
  getLinePrice,
  saveLinePrice,
  PRICE_STORAGE_KEY,
  readPrices,
  validPrice,
} from './prices';
import { dimensions, measureHouse } from './quantities';
import type { QuantityLine } from './quantities';
import { mobileLayout } from '../ui/mobile';
import './takeoff.css';

const quantity = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
const money = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
});
const formatCost = (amount: number | undefined) =>
  amount === undefined ? '—' : money.format(amount);
const labelOf = ({ label, detail }: QuantityLine) =>
  detail ? `${label} · ${detail}` : label;

function cell(
  row: HTMLTableRowElement,
  value: string | HTMLElement,
  scope?: 'col' | 'row',
) {
  const element = document.createElement(scope ? 'th' : 'td');
  if (scope) element.scope = scope;
  element.append(value);
  row.append(element);
  return element;
}

function createTable(container: HTMLElement, headers: string[]) {
  const table = document.createElement('table');
  const header = table.createTHead().insertRow();
  for (const label of headers) cell(header, label, 'col');
  const body = table.createTBody();
  container.replaceChildren(table);
  return { body, table };
}

export function mountTakeoff(container: HTMLElement) {
  container.innerHTML = `
    <div class="takeoff-heading">
      <div>
        <h3>Khối lượng vật liệu</h3>
        <p class="panel-note">Ước tính sơ bộ từ mô hình nhà hiện tại.</p>
      </div>
      <label class="price-option"><input type="checkbox" id="takeoff-items"> Tính giá đồ vật và cây</label>
      <button type="button" id="takeoff-export">Xuất CSV</button>
    </div>
    <details class="takeoff-assumptions" open>
      <summary>Giả định tính khối lượng</summary>
      <ul>
        <li>Tường tính theo chiều dài tim × chiều cao riêng của tường hoặc chiều cao tầng. Trừ phần hợp các ô cửa, rồi nhân độ dày để tính thể tích. Giao giữa các tường được tính theo từng tường.</li>
        <li>Sàn và trần tính riêng từ đường bao phòng, trừ phần ô cầu thang giao với từng mặt ở đúng cao độ như trong 3D.</li>
        <li>Sơn tường tính theo số mặt đã chọn (mặc định hai) sau khi trừ cửa và diện tích trần có sơn, mặc định bỏ qua mái tre. Mép tường, cạnh ô cửa và số lớp sơn nằm ngoài phạm vi tính.</li>
        <li>Cửa được nhóm theo cấu tạo và kích thước rộng × cao. Dòng cửa đi chỉ ghi kích thước tính phần khung. Lối thông không tính tiền cửa. Cầu thang tính theo bộ ở tầng xuất phát, diện tích chiếu bằng theo đường bao ô thang.</li>
        <li>Lan can kính ngang tính theo chiều dài × chiều cao, trừ ô mở. Phần này được tách khỏi tường xây và sơn. Lan can dốc tính trong bộ cầu thang.</li>
        <li>Mái là diện tích chiếu bằng đã nằm trong trần. Sân và đường tính từng dải theo độ dốc, chưa trừ chỗ giao nhau. Có thể bật tính giá từng đồ vật và cây, kể cả chi tiết trong nhóm. Bỏ trống giá của phần đã tính trong bộ khác.</li>
        <li>Chi phí dùng thể tích tường, diện tích sàn, trần, sơn và lan can kính ngang, số cửa, số bộ cầu thang và các dòng đường, sân, đồ vật có nhập giá. Mỗi thành tiền theo tầng được làm tròn đến đồng. Hao hụt, nhân công và thuế nằm ngoài phạm vi tính.</li>
      </ul>
    </details>
    <p id="takeoff-empty" class="panel-note" hidden>Mô hình chưa có khối lượng để thống kê.</p>
    <div id="takeoff-report" hidden>
      <details id="takeoff-summary" open><summary id="takeoff-quantity-title">Tổng hợp khối lượng</summary>
      <div id="takeoff-quantities" class="takeoff-scroll" role="region" tabindex="0" aria-labelledby="takeoff-quantity-title"></div></details>
      <details open>
        <summary id="takeoff-price-title">Bảng đơn giá</summary>
        <p id="takeoff-price-help" class="panel-note">Nhập số nguyên VND từ 0 trở lên. Ô trống được bỏ qua khi tính chi phí. Đơn giá được lưu trong trình duyệt này.</p>
        <p id="takeoff-price-status" class="panel-note" role="status" hidden></p>
        <div id="takeoff-prices" class="takeoff-scroll" role="region" tabindex="0" aria-labelledby="takeoff-price-title"></div>
      </details>
      <details id="takeoff-object-details">
        <summary id="takeoff-object-title">Đồ vật và cây theo kích thước</summary>
        <div id="takeoff-objects" class="takeoff-scroll" role="region" tabindex="0" aria-labelledby="takeoff-object-title"></div>
      </details>
      <details id="takeoff-room-details">
        <summary id="takeoff-room-title">Sàn và trần theo phòng</summary>
        <div id="takeoff-rooms" class="takeoff-scroll" role="region" tabindex="0" aria-labelledby="takeoff-room-title"></div>
      </details>
      <details id="takeoff-stair-details">
        <summary id="takeoff-stair-title">Chi tiết cầu thang</summary>
        <div id="takeoff-stairs" class="takeoff-scroll" role="region" tabindex="0" aria-labelledby="takeoff-stair-title"></div>
      </details>
    </div>`;

  const assumptions = container.querySelector<HTMLDetailsElement>(
    '.takeoff-assumptions',
  )!;
  const layout = mobileLayout();
  assumptions.open = !layout.matches;
  const element = (name: string) =>
    container.querySelector<HTMLElement>(`#takeoff-${name}`)!;
  const exportButton =
    container.querySelector<HTMLButtonElement>('#takeoff-export')!;
  const priceStatus = element('price-status');
  const prices = new Map<string, number>();
  let legacy = new Map<string, number>();
  const unsaved = new Set<string>();
  const fields = new Map<string, HTMLInputElement>();
  let recalculate = () => {};
  function refreshPrice(key: string) {
    if (unsaved.has(key)) return;
    try {
      const value = getLinePrice(window.localStorage, key, legacy);
      if (value === undefined) prices.delete(key);
      else prices.set(key, value);
    } catch {
      setPriceStatus('Không thể đọc đơn giá đã lưu.');
    }
  }
  function loadLegacy() {
    try {
      legacy = readPrices(window.localStorage.getItem(PRICE_STORAGE_KEY));
    } catch {
      setPriceStatus('Không thể đọc đơn giá cũ.');
    }
  }
  loadLegacy();
  const events = new AbortController();
  window.addEventListener(
    'storage',
    (event) => {
      if (
        event.key !== null &&
        !event.key.startsWith(LINE_PREFIX) &&
        event.key !== PRICE_STORAGE_KEY
      )
        return;
      if (!event.key || event.key === PRICE_STORAGE_KEY) loadLegacy();
      let changed = false;
      for (const [key, input] of fields) {
        if (
          event.key &&
          event.key !== PRICE_STORAGE_KEY &&
          event.key !== LINE_PREFIX + key
        )
          continue;
        if (unsaved.has(key)) continue;
        refreshPrice(key);
        const value = String(prices.get(key) ?? '');
        if (input.value === value && input.validity.valid) continue;
        input.value = value;
        input.removeAttribute('aria-invalid');
        changed = true;
      }
      if (changed) {
        recalculate();
        setPriceStatus(
          'Đã cập nhật đơn giá từ tab khác. Khi cùng sửa một dòng, giá lưu sau cùng được dùng.',
        );
      }
    },
    { signal: events.signal },
  );
  let current: HouseFile | undefined;
  const includeItems =
    container.querySelector<HTMLInputElement>('#takeoff-items')!;
  includeItems.addEventListener('change', () => {
    const house = current;
    current = undefined;
    if (house) update(house);
  });
  let takeoff: ReturnType<typeof measureHouse> | undefined;
  exportButton.addEventListener('click', () => {
    if (!takeoff) return;
    const file = new Blob([takeoffCsv(takeoff, prices)], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(file);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'homewalk-khoi-luong-vat-lieu.csv';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  function setPriceStatus(message: string) {
    priceStatus.textContent = message;
    priceStatus.hidden = !message;
  }

  function hasInvalidFields() {
    for (const input of fields.values()) {
      if (input.getAttribute('aria-invalid') === 'true') return true;
    }
    return false;
  }

  function update(house: HouseFile) {
    if (house === current) return;
    fields.clear();
    if (!unsaved.size) setPriceStatus('');
    current = house;
    const report = measureHouse(house, includeItems.checked);
    takeoff = report;
    const empty = report.lines.length === 0;
    element('empty').hidden = !empty;
    element('report').hidden = empty;
    exportButton.disabled = empty;
    if (empty) return;

    const { body, table } = createTable(element('quantities'), [
      'Hạng mục',
      'Đơn vị',
      ...report.levels.map(({ name }) => name),
      'Toàn nhà',
    ]);
    const objects = createTable(element('objects'), [
      'Đồ vật và cây',
      'Đơn vị',
      ...report.levels.map(({ name }) => name),
      'Toàn nhà',
    ]).body;
    for (const line of report.lines) {
      const row = (
        line.item === 'furniture' && line.detail ? objects : body
      ).insertRow();
      if (line.detail) row.className = 'takeoff-breakdown';
      cell(row, labelOf(line), 'row');
      cell(row, line.unit);
      for (const amount of [...line.quantities, line.total]) {
        cell(row, quantity.format(amount));
      }
    }
    element('object-details').hidden = !objects.rows.length;
    const costRow = table.createTFoot().insertRow();
    cell(costRow, 'Ước tính sơ bộ', 'row').colSpan = 2;
    const estimates = Array.from({ length: report.levels.length + 1 }, () =>
      cell(costRow, ''),
    );

    const priceTable = createTable(element('prices'), [
      'Hạng mục',
      'Đơn vị',
      'Khối lượng',
      'Đơn giá (VND)',
      'Thành tiền (VND)',
    ]);
    const priceAmounts = new Map<string, HTMLTableCellElement>();
    for (const line of report.lines.filter(
      (line) => line.rate && line.total > 0,
    )) {
      const row = priceTable.body.insertRow();
      cell(row, labelOf(line), 'row');
      cell(row, line.unit);
      cell(row, quantity.format(line.total));
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.step = '1';
      input.max = String(Number.MAX_SAFE_INTEGER);
      input.inputMode = 'numeric';
      input.placeholder = '—';
      fields.set(line.key, input);
      refreshPrice(line.key);
      const price = prices.get(line.key);
      input.value = price === undefined ? '' : String(price);
      input.setAttribute(
        'aria-label',
        `Đơn giá VND trên ${line.unit} · ${labelOf(line)}`,
      );
      input.setAttribute('aria-describedby', 'takeoff-price-help');
      input.addEventListener('input', () => {
        if (
          !input.validity.valid ||
          (input.value && !validPrice(input.valueAsNumber))
        ) {
          input.setAttribute('aria-invalid', 'true');
          setPriceStatus(
            'Đơn giá cần là số nguyên VND từ 0 trở lên. Tạm dùng giá hợp lệ gần nhất.',
          );
          return;
        }
        input.removeAttribute('aria-invalid');
        if (input.value === '') prices.delete(line.key);
        else prices.set(line.key, input.valueAsNumber);
        try {
          saveLinePrice(window.localStorage, line.key, prices.get(line.key));
          unsaved.delete(line.key);
          if (!unsaved.size && !hasInvalidFields()) setPriceStatus('');
        } catch {
          unsaved.add(line.key);
          setPriceStatus(
            'Không thể lưu đơn giá trong trình duyệt. Giá đang được dùng trong phiên này.',
          );
        }
        showEstimate();
      });
      cell(row, input);
      priceAmounts.set(line.key, cell(row, ''));
    }
    const priceTotal = priceTable.table.createTFoot().insertRow();
    cell(priceTotal, 'Ước tính sơ bộ toàn nhà', 'row').colSpan = 4;
    const priceTotalCell = cell(priceTotal, '');
    priceTotalCell.setAttribute('aria-live', 'polite');

    recalculate = showEstimate;
    function showEstimate() {
      const { levels, total, lines } = estimateCost(report, prices);
      for (const [index, cost] of [...levels, total].entries()) {
        const coverage = document.createElement('small');
        coverage.textContent = `${cost.priced}/${cost.items} có giá`;
        estimates[index]?.replaceChildren(
          formatCost(cost.priced > 0 ? cost.amount : undefined),
          coverage,
        );
      }
      for (const [key, target] of priceAmounts) {
        target.textContent = formatCost(lines.get(key)?.total);
      }
      priceTotalCell.textContent = formatCost(
        total.priced > 0 ? total.amount : undefined,
      );
    }

    showEstimate();
    renderDetails(report);
  }

  function renderDetails(report: ReturnType<typeof measureHouse>) {
    element('room-details').hidden = report.rooms.length === 0;
    const rooms = createTable(element('rooms'), [
      'Phòng',
      'Tầng',
      'Vật liệu sàn',
      'Sàn (m²)',
      'Vật liệu trần',
      'Trần (m²)',
      'Sơn trần (m²)',
    ]).body;
    for (const {
      level,
      room,
      floorArea,
      ceilingArea,
      paintedCeiling,
    } of report.rooms) {
      const row = rooms.insertRow();
      cell(row, room.name, 'row');
      cell(row, level.name);
      cell(row, room.floorMaterial);
      cell(row, quantity.format(floorArea));
      cell(row, room.ceilingMaterial ?? 'Chưa khai báo');
      cell(row, quantity.format(ceilingArea));
      cell(row, quantity.format(paintedCeiling));
    }
    element('stair-details').hidden = report.stairs.length === 0;
    const stairs = createTable(element('stairs'), [
      'Cầu thang',
      'Tầng xuất phát',
      'Tầng đến',
      'Rộng × dài',
      'Chiếu bằng (m²)',
      'Chênh cao (m)',
    ]).body;
    for (const { from, to, stair, footprint, rise } of report.stairs) {
      const row = stairs.insertRow();
      cell(row, stair.id, 'row');
      cell(row, from.name);
      cell(row, to.name);
      cell(row, dimensions(stair.width, stair.length));
      cell(row, quantity.format(footprint));
      cell(row, quantity.format(rise));
    }
  }

  return {
    update,
    dispose() {
      events.abort();
    },
  };
}
