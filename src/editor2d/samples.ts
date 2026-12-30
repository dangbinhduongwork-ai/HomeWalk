import type { HouseFile } from '../schema/house-file';
import { drawPlan, levelPlan, svgElement } from './floor-plan';
import { planBounds } from './geometry';
import { loadSample, samples, tourLink } from './sample-data';
export {
  featuredHouse,
  featuredId,
  linkedSample,
  loadSample,
  tourLink,
} from './sample-data';

export function samplePreview(house: HouseFile) {
  const row = document.createElement('div');
  row.className = 'sample-floors';
  for (const level of house.levels) {
    const bounds = planBounds(house, level.id, true);
    if (!bounds) continue;
    const { left, top, width, height } = bounds;
    const plan = svgElement('svg', {
      viewBox: [left - 0.2, top - 0.2, width + 0.4, height + 0.4].join(' '),
      'aria-hidden': 'true',
    });
    const shapes = svgElement('g');
    drawPlan(shapes, levelPlan(house, level.id), 0.048);
    plan.append(shapes);
    const figure = document.createElement('figure');
    const caption = document.createElement('figcaption');
    caption.textContent = level.name;
    figure.append(plan, caption);
    row.append(figure);
  }
  return row;
}

type TourPicker = { current?: string; newTab: boolean };

export function mountSamples(
  trigger: HTMLElement,
  choose: (house: HouseFile) => void,
) {
  const dialog = document.createElement('dialog');
  dialog.className = 'projects sample-picker';
  dialog.setAttribute('aria-labelledby', 'sample-title');
  dialog.innerHTML = `
  <header>
    <h2 id="sample-title">Chọn mẫu nhà</h2>
    <button type="button" class="sample-toggle"></button>
    <button type="button" aria-label="Đóng">×</button>
  </header>
  <p></p>
  <div class="sample-list"></div>`;
  const toggle = dialog.querySelector<HTMLButtonElement>('.sample-toggle')!;
  const list = dialog.querySelector<HTMLElement>('.sample-list')!;
  dialog.querySelector<HTMLButtonElement>('[aria-label="Đóng"]')!.onclick =
    () => dialog.close();
  document.body.append(dialog);

  function open(tour?: TourPicker) {
    list.replaceChildren();
    dialog.querySelector('p')!.textContent = tour
      ? 'Chọn một mẫu để tham quan 3D. Bản đang sửa được giữ riêng.'
      : 'Bản đang sửa được sao lưu trong Dự án → Khôi phục gần đây.';
    // A tour starts with lightweight covers. Build plans only on demand.
    const plans: Array<() => void> = [];
    toggle.onclick = () => {
      const active = list.classList.toggle('show-plans');
      toggle.textContent = active ? 'Xem ảnh 3D' : 'Xem mặt bằng';
      if (active) for (const draw of plans.splice(0)) draw();
    };
    list.classList.remove('show-plans');
    toggle.textContent = 'Xem mặt bằng';
    for (const sample of samples) {
      const card = document.createElement(tour ? 'a' : 'button');
      card.className = 'sample-card';
      card.dataset.sample = sample.id;
      const photo = document.createElement('img');
      photo.src = import.meta.env.BASE_URL + 'samples/' + sample.id + '.webp';
      photo.alt = '';
      const title = document.createElement('strong');
      title.textContent = sample.label;
      const size = document.createElement('span');
      size.textContent = sample.id === 'nha-ong-5x20' ? '5 × 20 m' : '6 × 20 m';
      title.append(size);
      const detail = document.createElement('small');
      detail.textContent = sample.detail;
      const action = document.createElement('span');
      action.className = 'sample-action';
      const current = sample.id === tour?.current;
      action.textContent = current
        ? '✓ Đang xem'
        : tour
          ? 'Tham quan 3D →'
          : 'Dùng mẫu này →';
      if (current) card.setAttribute('aria-current', 'true');
      card.append(photo, title, detail, action);
      list.append(card);
      if (card instanceof HTMLAnchorElement) {
        card.href = tourLink(sample.id);
        if (tour?.newTab) {
          card.target = '_blank';
          card.rel = 'noopener';
        }
        card.onclick = (event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
            return;
          if (current) event.preventDefault();
          dialog.close();
        };
      } else {
        card.type = 'button';
        card.disabled = true;
      }
      const load = async () => {
        try {
          const house = await loadSample(sample.id);
          if (card.parentElement !== list) return;
          const draw = () => card.prepend(samplePreview(house));
          if (list.classList.contains('show-plans')) draw();
          else plans.push(draw);
          if (card instanceof HTMLButtonElement) {
            card.disabled = false;
            card.onclick = () => {
              dialog.close();
              choose(house);
            };
          }
        } catch {
          card.removeAttribute('href');
          card.setAttribute('aria-disabled', 'true');
          action.textContent = 'Chưa tải được mẫu. Mở lại để thử lại.';
        }
      };
      if (tour) plans.push(() => void load());
      else void load();
    }
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  trigger.addEventListener('click', () => open());
  const openTour = Object.assign((tour: TourPicker) => open(tour), {
    dispose() {
      dialog.remove();
    },
  });
  return openTour;
}
