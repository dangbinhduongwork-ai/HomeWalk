export const tools = {
  select: {
    label: 'Chọn',
    key: 'V',
    hint: 'Bấm vào tường, ô cửa hoặc phòng để xem thuộc tính.',
    icon: 'M5 3l14 10-7 1-3 6z',
  },
  wall: {
    label: 'Vẽ tường',
    key: 'W',
    hint: 'Bấm để đặt điểm đầu của tường.',
    icon: 'M3 17l14-14 4 4L7 21zM8 12l2 2m2-6 2 2',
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

export function mountEditorUI(root: HTMLElement): void {
  root.classList.add('floor-editor');
  root.innerHTML = `
    <div class="editor-header">
      <div class="editor-title">
        <h3>Mặt bằng 2D</h3>
        <span id="editor-save" class="editor-save" aria-live="polite"></span>
      </div>
      <div class="editor-actions">
        <button type="button" class="editor-button" id="editor-sample">Tải nhà mẫu</button>
        <button type="button" class="editor-button" id="editor-import">${icon(icons.import)} Nhập JSON</button>
        <button type="button" class="editor-button editor-primary" id="editor-export">${icon(icons.export)} Xuất JSON</button>
        <input type="file" id="editor-file" accept=".json,application/json" hidden>
      </div>
    </div>
    <div class="editor-strip">
      <label class="editor-level-label">Tầng <select id="editor-level"></select></label>
      <div class="editor-history">
        <button type="button" class="editor-icon" id="editor-undo" title="Hoàn tác (Ctrl+Z)" aria-label="Hoàn tác">${icon(icons.undo)}</button>
        <button type="button" class="editor-icon" id="editor-redo" title="Làm lại (Ctrl+Shift+Z hoặc Ctrl+Y)" aria-label="Làm lại">${icon(icons.redo)}</button>
      </div>
      <span class="editor-grid-label">Bắt điểm 0,1 m</span>
    </div>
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
          <button type="button" id="editor-start" class="editor-button editor-primary">Vẽ tường <kbd>W</kbd></button>
        </div>
        <div class="editor-scale" aria-hidden="true" id="editor-scale"></div>
        <div class="editor-zoom" role="group" aria-label="Thu phóng">
          <button type="button" class="editor-icon" id="editor-zoom-out" title="Thu nhỏ" aria-label="Thu nhỏ">${icon(icons.minus)}</button>
          <span id="editor-zoom"></span>
          <button type="button" class="editor-icon" id="editor-zoom-in" title="Phóng to" aria-label="Phóng to">${icon(icons.plus)}</button>
          <button type="button" class="editor-icon" id="editor-fit" title="Vừa khung" aria-label="Vừa khung">${icon(icons.fit)}</button>
        </div>
      </div>
      <aside class="editor-inspector" aria-labelledby="editor-inspector-title">
        <h4 id="editor-inspector-title">${icon(icons.settings)} Thuộc tính</h4>
        <div id="editor-inspector"></div>
      </aside>
    </div>
    <div class="editor-status">
      <span id="editor-hint" role="status"></span>
      <span id="editor-count"></span>
    </div>
    <details class="editor-shortcuts">
      <summary>Phím tắt và thao tác</summary>
      <ul>
        ${Object.values(tools)
          .map(({ label, key }) => `<li><kbd>${key}</kbd> ${label}</li>`)
          .join('')}
        <li><kbd>Delete</kbd> Xóa đối tượng đã chọn</li>
        <li><kbd>Esc</kbd> Hủy thao tác</li>
        <li><kbd>Ctrl/⌘</kbd> + <kbd>Z</kbd> Hoàn tác</li>
        <li><kbd>Ctrl/⌘</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> hoặc <kbd>Ctrl/⌘</kbd> + <kbd>Y</kbd> Làm lại</li>
        <li><kbd>Space</kbd> + kéo hoặc kéo bằng nút chuột giữa để di chuyển</li>
        <li>Cuộn chuột để thu phóng</li>
      </ul>
    </details>
  `;
}
