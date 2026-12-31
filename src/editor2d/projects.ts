import type { Selection } from './edits';
import { emptyHouse, encodeHouse, type HouseStore } from './house-store';
import './projects.css';

export type Design = {
  id: string;
  name: string;
  date: number;
  json: string;
  levels?: number;
  rooms?: number;
};

export async function accessProjectsDb<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
  factory: IDBFactory | undefined = globalThis.indexedDB,
): Promise<T> {
  if (!factory) throw new Error('IndexedDB is unavailable');
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open('homewalk.projects', 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('designs')) {
        request.result.createObjectStore('designs', { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    request.onblocked = () =>
      reject(new Error('IndexedDB upgrade blocked by another tab'));
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('designs', mode);
      let request: IDBRequest<T> | undefined;
      tx.oncomplete = () => resolve(request!.result);
      tx.onabort = () =>
        reject(
          tx.error ??
            request?.error ??
            new Error('IndexedDB transaction aborted'),
        );
      tx.onerror = () =>
        reject(
          tx.error ??
            request?.error ??
            new Error('IndexedDB transaction failed'),
        );
      try {
        request = operation(tx.objectStore('designs'));
      } catch (error) {
        reject(error);
        return;
      }
      request.onerror = () =>
        reject(
          request?.error ?? tx.error ?? new Error('IndexedDB request failed'),
        );
    });
  } finally {
    db.close();
  }
}

export function isDesign(value: unknown): value is Design {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'name' in value &&
    typeof value.name === 'string' &&
    'date' in value &&
    typeof value.date === 'number' &&
    'json' in value &&
    typeof value.json === 'string' &&
    (!('levels' in value) ||
      value.levels === undefined ||
      typeof value.levels === 'number') &&
    (!('rooms' in value) ||
      value.rooms === undefined ||
      typeof value.rooms === 'number')
  );
}

export function summarizeHouseJson(
  json: string,
): { name?: string; levels: number; rooms: number } | undefined {
  try {
    const raw: unknown = JSON.parse(json);
    if (typeof raw !== 'object' || raw === null) return undefined;
    const record = raw as Record<string, unknown>;
    if (
      !Array.isArray(record.levels) ||
      !Array.isArray(record.rooms) ||
      typeof record.meta !== 'object' ||
      record.meta === null
    )
      return undefined;
    const meta = record.meta as Record<string, unknown>;
    return {
      name: typeof meta.name === 'string' ? meta.name : undefined,
      levels: record.levels.length,
      rooms: record.rooms.length,
    };
  } catch {
    return undefined;
  }
}
export function downloadJson(json: string, name = 'house.json') {
  const url = URL.createObjectURL(
    new Blob([json], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function mountProjects(
  trigger: HTMLElement,
  store: HouseStore,
  onReplace: () => void,
  onInspect: (selection: Selection | undefined, level: string) => void,
) {
  const dialog = document.createElement('dialog');
  dialog.className = 'projects';
  dialog.setAttribute('aria-labelledby', 'projects-title');
  dialog.innerHTML = `
 <header><h2 id="projects-title">Dự án của tôi</h2><button type="button" data-close aria-label="Đóng">×</button></header>
 <p>Lưu bản riêng trên trình duyệt này. Xuất JSON để mang thiết kế sang máy khác.</p>
 <form><input aria-label="Tên bản lưu" required maxlength="120" placeholder="Tên bản lưu">
 <button class="editor-button editor-primary">Lưu bản mới</button></form>
 <div class="project-actions"><button type="button" class="editor-button" data-new>+ Nhà mới</button>
 <button type="button" class="editor-button" data-export>Xuất bản hiện tại</button>
 <button type="button" class="editor-button" data-check>Kiểm tra thiết kế</button></div>
 <section data-findings aria-live="polite" hidden></section>
 <output role="status"></output>
 <h3>Bản đã lưu</h3><div data-list></div>
 <h3>Khôi phục gần đây</h3>
 <p>Giữ tối đa 10 bản trước khi mở dự án khác, nhập JSON hoặc tải nhà mẫu.</p>
 <div data-backups></div>`;
  document.body.append(dialog);
  const output = dialog.querySelector('output')!;
  const input = dialog.querySelector('input')!;
  const list = dialog.querySelector<HTMLElement>('[data-list]')!;
  const backups = dialog.querySelector<HTMLElement>('[data-backups]')!;
  const action = (label: string, run: () => void) => {
    const b = document.createElement('button');
    b.className = 'editor-button editor-compact';
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', run);
    return b;
  };
  function replace(value: unknown) {
    if (!store.commit(value, 'replace')) {
      output.textContent =
        store.lastError ||
        'Bản lưu không hợp lệ. Có thể tải JSON về để kiểm tra.';
      return;
    }
    dialog.close();
    onReplace();
  }
  function row(json: string, date: number, design?: Design) {
    const entry = document.createElement('article');
    const info = document.createElement('div');
    const title = document.createElement('strong');
    const meta = document.createElement('small');
    const summary =
      design?.levels !== undefined && design?.rooms !== undefined
        ? { name: design.name, levels: design.levels, rooms: design.rooms }
        : summarizeHouseJson(json);
    title.textContent = design?.name ?? summary?.name ?? 'Bản cần kiểm tra';
    meta.textContent =
      new Date(date).toLocaleString('vi-VN') +
      (summary
        ? ' · ' + summary.levels + ' tầng · ' + summary.rooms + ' phòng'
        : ' · Dữ liệu không hợp lệ');
    info.append(title, meta);
    entry.append(
      info,
      action('JSON', () => downloadJson(json)),
    );
    if (summary)
      entry.append(
        action(design ? 'Mở' : 'Khôi phục', () => {
          try {
            replace(JSON.parse(json));
          } catch {
            output.textContent =
              'Bản lưu không hợp lệ. Có thể tải JSON về để kiểm tra.';
          }
        }),
      );
    if (design) {
      const remove = action('Xóa', async () => {
        if (remove.textContent !== 'Xác nhận xóa') {
          remove.textContent = 'Xác nhận xóa';
          return;
        }
        try {
          await accessProjectsDb('readwrite', (s) => s.delete(design.id));
          await refresh();
        } catch {
          output.textContent = 'Không xóa được bản lưu.';
        }
      });
      remove.classList.add('editor-danger');
      entry.append(remove);
    } else if (json !== store.invalidSource) {
      const remove = action('Xóa', () => {
        if (remove.textContent !== 'Xác nhận xóa') {
          remove.textContent = 'Xác nhận xóa';
          return;
        }
        if (store.removeRecovery(date, json)) void refresh();
        else output.textContent = 'Không xóa được bản khôi phục.';
      });
      remove.classList.add('editor-danger');
      entry.append(remove);
    }
    return entry;
  }
  async function refresh() {
    backups.replaceChildren(...store.recovery.map((b) => row(b.json, b.date)));
    if (store.invalidSource)
      backups.prepend(row(store.invalidSource, Date.now()));
    if (!backups.childElementCount)
      backups.textContent = 'Chưa có bản sao tự động.';
    try {
      const entries: unknown[] = await accessProjectsDb('readonly', (s) =>
        s.getAll(),
      );
      const designs = entries.filter(isDesign).sort((a, b) => b.date - a.date);
      list.replaceChildren(...designs.map((d) => row(d.json, d.date, d)));
      if (!designs.length) list.textContent = 'Chưa có bản lưu riêng.';
    } catch {
      list.textContent =
        'Không mở được kho dự án. Hãy xuất JSON để giữ thiết kế.';
    }
  }
  const findings = dialog.querySelector<HTMLElement>('[data-findings]')!;
  const check = dialog.querySelector<HTMLButtonElement>('[data-check]')!;
  check.addEventListener('click', async () => {
    findings.hidden = false;
    findings.textContent = 'Đang kiểm tra thiết kế…';
    check.disabled = true;
    try {
      const { checkDesign } = await import('./design-check');
      const issues = checkDesign(store.house);
      findings.textContent = issues.length
        ? issues.length + ' điểm cần xem lại'
        : 'Chưa phát hiện chồng tầng, vùng kín thiếu cửa hoặc đồ lấn lối vào.';
      for (const item of issues) {
        const row = document.createElement('article');
        const message = document.createElement('span');
        message.textContent = item.message;
        row.append(message);
        const level = item.level;
        if (level)
          row.append(
            action('Xem trên 2D', () => {
              dialog.close();
              onInspect(item.target, level);
            }),
          );
        findings.append(row);
      }
    } catch {
      findings.textContent = 'Không thể kiểm tra thiết kế. Hãy thử lại.';
    } finally {
      check.disabled = false;
    }
  });
  trigger.addEventListener('click', () => {
    findings.hidden = true;
    input.value = store.house.meta.name;
    output.textContent = '';
    dialog.showModal();
    void refresh();
  });
  dialog
    .querySelector('[data-close]')!
    .addEventListener('click', () => dialog.close());
  dialog
    .querySelector('[data-export]')!
    .addEventListener('click', () => downloadJson(encodeHouse(store.house)));
  dialog
    .querySelector('[data-new]')!
    .addEventListener('click', () => replace(emptyHouse()));
  const form = dialog.querySelector('form')!;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) {
      input.focus();
      return;
    }
    const button = form.querySelector('button')!;
    button.disabled = true;
    try {
      const design: Design = {
        id:
          crypto.randomUUID?.() ??
          crypto.getRandomValues(new Uint32Array(4)).join('-'),
        name,
        date: Date.now(),
        json: JSON.stringify(store.house),
        levels: store.house.levels.length,
        rooms: store.house.rooms.length,
      };
      await accessProjectsDb('readwrite', (s) => s.add(design));
      output.textContent = 'Đã lưu “' + name + '”.';
      await refresh();
    } catch {
      output.textContent = 'Không lưu được. Hãy xuất JSON để giữ thiết kế.';
    } finally {
      button.disabled = false;
    }
  });
  return {
    dispose() {
      dialog.remove();
    },
  };
}
