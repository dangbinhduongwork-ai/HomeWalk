import { mobileLayout, mobileSheet, moveOnMobile } from '../ui/mobile';

export const tools = {
  select: {
    label: 'Chọn',
    key: 'V',
    hint: 'Kéo trái từ vùng trống để khoanh chọn · Ctrl+A chọn cả nhà · Kéo phải để dịch khung nhìn.',
    icon: 'M5 3l14 10-7 1-3 6z',
  },
  wall: {
    label: 'Vẽ tường',
    key: 'W',
    hint: 'Bấm để đặt điểm đầu của tường. Giữ Shift để khóa góc 45°/90°.',
    icon: 'M3 17l14-14 4 4L7 21zM8 12l2 2m2-6 2 2',
  },
  box: {
    label: 'Khung phòng',
    key: 'B',
    hint: 'Bấm 2 góc đối diện để vẽ nhanh một phòng chữ nhật.',
    icon: 'M4 5h16v14H4z',
  },
  door: {
    label: 'Thêm cửa đi',
    key: 'D',
    hint: 'Bấm vào một đoạn tường để đặt cửa đi.',
    icon: 'M4 21h16M6 21V3l11 2v16m-4-8h1',
  },
  window: {
    label: 'Thêm cửa sổ',
    key: 'N',
    hint: 'Bấm vào một đoạn tường để đặt cửa sổ.',
    icon: 'M4 4h16v16H4zM12 4v16M4 12h16',
  },
  room: {
    label: 'Phòng',
    key: 'R',
    hint: 'Bấm vào bên trong một vùng khép kín để chọn hoặc tạo phòng.',
    icon: 'M9 20H4V4h16v16h-6m-5 0v-5h5',
  },
  stair: {
    label: 'Cầu thang',
    key: 'S',
    hint: 'Chọn kiểu cầu thang rồi bấm lên mặt bằng để đặt.',
    icon: 'M4 20h4v-4h4v-4h4V8h4',
  },
  furniture: {
    label: 'Nội thất',
    key: 'F',
    hint: 'Chọn loại nội thất rồi bấm lên mặt bằng để đặt.',
    icon: 'M4 11h16v6H4zM6 11V7h12v4M6 17v3m12-3v3',
  },
  kitchen: {
    label: 'Nhà bếp',
    key: 'K',
    hint: 'Bấm để đặt bộ bếp hoặc từng thiết bị. Đặt bộ theo tâm dãy tủ chính, sau đó xoay hoặc kéo cả nhóm.',
    icon: 'M3 4h18v16H3zM3 11h18M10 11v9m4-5h3M6 7h2m5 0h5',
  },
  site: {
    label: 'Đường & nền',
    key: 'L',
    hint: 'Nhập độ chênh tại Thuộc tính để tạo đường trước nhà, hoặc chọn vẽ từng đoạn bằng hai điểm.',
    icon: 'M8 3 3 21m13-18 5 18M12 3v4m0 3v4m0 3v4',
  },
  garden: {
    label: 'Sân vườn',
    key: 'G',
    hint: 'Chỉnh nắng và thảm cỏ trong Thuộc tính. Chọn cây hoặc đá lát rồi bấm vào mặt bằng để đặt.',
    icon: 'M12 21V11m0 5-4-4m4 2 4-4M5 16a5 5 0 0 1-1-8 8 8 0 0 1 16 0 5 5 0 0 1-1 8M6 21h12',
  },
  person: {
    label: 'Người 1,65 m',
    key: 'P',
    hint: 'Bấm vào vị trí bất kỳ để đặt mô hình người cao 1,65 m.',
    icon: 'M12 5a2 2 0 1 0 0 .01M9 10h6l-1 5v5m-4-5v5m0-10-1 4m6-4 1 4',
  },
  measure: {
    label: 'Thước đo',
    key: 'M',
    hint: 'Bấm điểm đầu và điểm cuối để đo khoảng cách thực tế.',
    icon: 'M3 17l14-14 4 4L7 21zM7 13l2 2m3-7 2 2m-1 3 1.5 1.5',
  },
  delete: {
    label: 'Xóa',
    key: 'X',
    hint: 'Bấm vào đối tượng cần xóa.',
    icon: 'M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13m-8 3v7m4-7v7',
  },
} as const;

export type Tool = keyof typeof tools;

const icons = {
  undo: 'M9 14l-5-5 5-5M4 9h9a6 6 0 0 1 0 12',
  redo: 'M15 14l5-5-5-5m5 5h-9a6 6 0 0 0 0 12',
  import: 'M12 3v12m-4-4 4 4 4-4M5 15v5h14v-5',
  export: 'M12 16V4m-4 4 4-4 4 4M5 15v5h14v-5',
  fit: 'M9 4H4v5m11-5h5v5m0 6v5h-5M4 15v5h5',
  minus: 'M5 12h14',
  plus: 'M5 12h14m-7-7v14',
  settings: 'M4 7h16M4 17h16M8 4v6m8 4v6',
};

function icon(path: string): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
}

export function mountEditorUI(root: HTMLElement) {
  root.classList.add('floor-editor');
  root.innerHTML = `
    <div class="mobile-only mobile-editor-bar">
      <button type="button" id="editor-files" aria-label="Tệp và dự án" class="editor-icon">
        ${icon('M3 7V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3 10h18')}
      </button>
    </div>
    <div id="editor-unsaved" hidden role="alert"><span></span><button type="button" id="editor-load-saved" title="Mở bản do tab khác lưu. Bản ở tab này được giữ trong Dự án.">Tải bản mới</button><button type="button" id="editor-overwrite" title="Lưu bản ở tab này. Bản của tab khác được giữ trong Dự án.">Ghi đè</button><button type="button" id="editor-unsaved-export">Xuất JSON</button></div>
    <div class="editor-header">
      <div class="editor-title">
        <h3>Mặt bằng 2D</h3>
        <span id="editor-save" class="editor-save" aria-live="polite"></span>
      </div>
      <div class="editor-actions">
        <button type="button" class="editor-button" id="editor-projects">Dự án</button>
        <button type="button" class="editor-button" id="editor-split" aria-pressed="false" title="Xem đồng thời mặt bằng và mô hình 3D">2D + 3D</button>
        <button type="button" class="editor-button" id="editor-open-3d" title="Chuyển nhanh sang góc nhìn 3D">Xem 3D</button>
        <button type="button" class="editor-button" id="editor-sample">Tải nhà mẫu</button>
        <button type="button" class="editor-button" id="editor-import">${icon(icons.import)} Nhập JSON</button>
        <button type="button" class="editor-button editor-primary" id="editor-export">${icon(icons.export)} Xuất JSON</button>
        <input type="file" id="editor-file" accept=".json,application/json" hidden>
      </div>
    </div>
    <div class="editor-strip">
      <label class="editor-level-label"><span>Tầng</span><select id="editor-level" aria-label="Tầng"></select></label>
      <button type="button" class="editor-button editor-compact" id="editor-add-level" title="Thêm tầng mới">+ Tầng</button>
      <button type="button" class="editor-button editor-compact" id="editor-copy-level" title="Sao chép mặt bằng tầng hiện tại lên tầng mới">Nhân bản tầng</button>
      <span id="editor-level-meta" class="editor-level-meta"></span>
      <div class="editor-history">
        <button type="button" class="editor-icon" id="editor-undo" title="Hoàn tác (Ctrl+Z)" aria-label="Hoàn tác">${icon(icons.undo)}</button>
        <button type="button" class="editor-icon" id="editor-redo" title="Làm lại (Ctrl+Shift+Z hoặc Ctrl+Y)" aria-label="Làm lại">${icon(icons.redo)}</button>
      </div>
      <button type="button" class="editor-button editor-compact" id="editor-select-all" aria-pressed="false" title="Chọn cả nhà, gồm mọi tầng (Ctrl+A)">${icon('M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M8 8h8v8H8z')} Chọn cả nhà</button>
      <button type="button" class="editor-button editor-compact" id="editor-dims" aria-pressed="true" title="Hiện hoặc ẩn số đo chiều dài tường">Kích thước</button>
      <button type="button" class="editor-button editor-compact" id="editor-ortho" aria-pressed="false" title="Khóa góc vẽ tường theo bội 45°/90° (hoặc giữ Shift)">Gióng góc</button>
      <button type="button" class="editor-button editor-compact" id="editor-underlay" aria-pressed="false" title="Hiện mờ tường và cầu thang của tầng dưới để căn thẳng trục">Tầng dưới mờ</button>
      <button type="button" class="editor-button editor-compact" id="editor-trace-btn" title="Tải ảnh bản vẽ hoặc phác thảo để đồ lại">Ảnh nền</button>
      <input type="file" id="editor-trace-file" accept="image/*" hidden>
      <button type="button" class="editor-button editor-compact" id="editor-settings" title="Chỉnh độ cao tầng, màu tường, màu nền">${icon(icons.settings)} Độ cao &amp; Màu</button>
      <label class="editor-level-label editor-grid-label">Bắt điểm <select id="editor-grid"><option value="0.1">10 cm</option><option value="0.05">5 cm</option><option value="0.01">1 cm</option></select></label>
    </div>
    <div id="editor-trace-bar" class="editor-trace-bar" hidden></div>
    <div id="editor-tool-options" class="editor-subbar" hidden></div>
    <div class="editor-workspace">
      <div class="editor-tools" role="group" aria-label="Công cụ">
        ${Object.entries(tools)
          .map(
            ([id, { label, key, icon: path }]) => `
          <button type="button" data-tool="${id}" title="${label} (${key})" class="editor-tool" aria-pressed="false">
            ${icon(path)} <span>${label}</span> <kbd>${key}</kbd>
          </button>`,
          )
          .join('')}
      </div>
      <div class="editor-stage">
        <div id="editor-surface" class="editor-surface" tabindex="0" role="group" aria-label="Vùng vẽ mặt bằng" aria-describedby="editor-hint"></div>
        <div class="editor-guide" id="editor-guide">
          <span class="editor-guide-icon">${icon('M4 4h16v16H4zM4 12h7v8m0-8h9M11 8V4')}</span>
          <strong>Tầng này còn trống</strong>
          <span>Đặt hai điểm để vẽ đoạn tường đầu tiên.</span>
          <div class="start-actions">
            <button type="button" id="editor-start" class="editor-button editor-primary">Vẽ tường <kbd>W</kbd></button>
            <button type="button" id="editor-start-sample" class="editor-button mobile-only">Tải nhà mẫu</button>
          </div>
        </div>
        <div id="editor-clipboard" role="group" aria-label="Thao tác nội thất" hidden>
          <button type="button" class="editor-button editor-compact" id="editor-multi" aria-pressed="false">Chọn nhiều</button>
          <button type="button" class="editor-button editor-compact" id="editor-copy">Sao chép</button>
          <button type="button" class="editor-button editor-compact" id="editor-paste">Dán</button>
          <button type="button" class="editor-button editor-compact" id="editor-unselect" aria-label="Bỏ chọn và xóa bộ nhớ sao chép" title="Bỏ chọn và xóa bộ nhớ sao chép">×</button>
        </div>
        <div class="editor-scale" aria-hidden="true" id="editor-scale"></div>
        <div class="editor-zoom" role="group" aria-label="Thu phóng">
          <button type="button" class="editor-icon" id="editor-zoom-out" title="Thu nhỏ" aria-label="Thu nhỏ">${icon(icons.minus)}</button>
          <span id="editor-zoom"></span>
          <button type="button" class="editor-icon" id="editor-zoom-in" title="Phóng to" aria-label="Phóng to">${icon(icons.plus)}</button>
          <button type="button" class="editor-icon" id="editor-room-fit" title="Vừa phòng" aria-label="Vừa phòng" hidden>${icon('M14 4H4v10h10zM7 9h4m-2-2v4m5 3 6 6')}</button>
          <button type="button" class="editor-icon" id="editor-house-fit" title="Vừa nhà" aria-label="Vừa nhà">${icon('M3 10l9-7 9 7v11h-6v-7H9v7H3z')}</button>
          <button type="button" class="editor-icon" id="editor-fit" title="Vừa khu đất" aria-label="Vừa khu đất">${icon(icons.fit)}</button>
        </div>
      </div>
      <div id="editor-live" hidden></div>
      <aside class="editor-inspector" aria-labelledby="editor-inspector-title">
        <h4 id="editor-inspector-title">${icon(icons.settings)} Thuộc tính</h4>
        <select id="editor-objects" aria-label="Chọn đồ vật, cầu thang hoặc mặt đường và nền" title="Chọn cả các món nằm chồng lên nhau"></select>
        <button type="button" class="editor-button editor-compact" id="editor-isolate" hidden>Xem riêng 3D</button>
        <div id="editor-inspector"></div>
      </aside>
    </div>
    <div class="editor-status">
      <span id="editor-hint" role="status"></span>
      <span id="editor-count"></span>
      <button class="mobile-only" type="button" id="editor-cancel" hidden>Hủy</button>
    </div>
    <div class="mobile-only editor-dock">
      <button type="button" id="editor-palette" aria-label="Công cụ">
        ${icon('M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm14 0v7m-3-3.5h6')}<span>Công cụ</span>
      </button>
      <button type="button" id="editor-config">
        ${icon('M4 7h4m4 0h8M4 17h8m4 0h4M8 5h4v4H8zm4 10h4v4h-4z')}<span>Tùy chọn</span>
      </button>
      <button type="button" id="editor-properties">
        ${icon('M4 4h16v16H4zM4 10h16M11 10v10')}<span>Thuộc tính</span>
      </button>
    </div>
    <details class="editor-shortcuts">
      <summary>Phím tắt và thao tác</summary>
      <ul>
        ${Object.values(tools)
          .map(({ label, key }) => `<li><kbd>${key}</kbd> ${label}</li>`)
          .join('')}
        <li>Kéo chuột trái từ vùng trống để khoanh toàn bộ mặt bằng hoặc chọn nội thất bên trong khung.</li>
        <li><kbd>Ctrl/⌘</kbd> + <kbd>A</kbd> Chọn cả nhà. Kéo trong khung để dời, giữ <kbd>Alt</kbd> để bỏ bắt lưới. Dùng phím mũi tên để dịch từng bước.</li>
        <li><kbd>Delete</kbd> Xóa đối tượng đã chọn</li>
        <li><kbd>Ctrl/⌘</kbd> + <kbd>D</kbd> Nhân bản đối tượng đã chọn</li>
        <li><kbd>Shift</kbd> + bấm chọn nhiều món nội thất. Dùng phím mũi tên để dịch theo bước lưới.</li>
        <li><kbd>Ctrl/⌘</kbd> + <kbd>C</kbd>, <kbd>X</kbd>, <kbd>V</kbd> Sao chép, cắt, dán nội thất giữa các tầng</li>
        <li>Chọn cầu thang và kéo nút ↻ để xoay. Giữ <kbd>Shift</kbd> để xoay theo nấc 15°.</li>
        <li><kbd>Shift</kbd> Khóa góc 45°/90° khi vẽ tường</li>
        <li><kbd>Esc</kbd> Hủy thao tác</li>
        <li><kbd>Ctrl/⌘</kbd> + <kbd>Z</kbd> Hoàn tác</li>
        <li><kbd>Ctrl/⌘</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> hoặc <kbd>Ctrl/⌘</kbd> + <kbd>Y</kbd> Làm lại</li>
        <li><kbd>Space</kbd> + kéo hoặc kéo chuột phải / giữa để dịch khung nhìn</li>
        <li>Cuộn chuột để thu phóng. Trên màn hình cảm ứng, dùng công cụ Chọn rồi kéo vùng trống để di chuyển hoặc dùng hai ngón để thu phóng.</li>
      </ul>
    </details>
  `;
  const layout = mobileLayout();
  const find = (selector: string) => root.querySelector<HTMLElement>(selector)!;
  const button = (id: string) =>
    root.querySelector<HTMLButtonElement>('#editor-' + id)!;
  const bar = find('.mobile-editor-bar');
  const unbindMove = moveOnMobile(
    layout,
    bar,
    find('.editor-level-label'),
    find('.editor-history'),
    button('split'),
  );
  const files = mobileSheet(
    layout,
    root,
    button('files'),
    'Tệp và dự án',
    [find('.editor-header')],
    'button',
  );
  const palette = mobileSheet(
    layout,
    root,
    button('palette'),
    'Công cụ thiết kế',
    [find('.editor-tools')],
    '[data-tool]',
  );
  const config = mobileSheet(
    layout,
    root,
    button('config'),
    'Tầng và mặt bằng',
    [find('.editor-strip'), find('.editor-shortcuts')],
    '#editor-settings, #editor-select-all, #editor-trace-btn, #editor-add-level, #editor-copy-level',
  );
  const properties = mobileSheet(
    layout,
    root,
    button('properties'),
    'Thuộc tính',
    [find('.editor-inspector')],
    '#editor-isolate',
  );
  const toolName = find('#editor-palette span');
  return {
    layout,
    properties,
    dispose() {
      unbindMove();
      files.dispose();
      palette.dispose();
      config.dispose();
      properties.dispose();
    },
    update(tool: Tool, selected: boolean) {
      const choosing = tool === 'select';
      toolName.textContent = choosing ? 'Công cụ' : tools[tool].label;
      button('palette').classList.toggle('is-active', !choosing);
      button('properties').classList.toggle('is-active', selected);
      button('cancel').hidden = choosing && !selected;
      button('cancel').textContent = choosing ? 'Bỏ chọn' : 'Hủy';
    },
  };
}
