import featuredSource from '../../public/samples/nha-6x20-loi-vao-tang-2.json?raw';
import { parseHouseFile, type HouseFile } from '../schema/house-file';
import { bedroomId, bedroomTitle, withRearBedroom } from './rear-bedroom';
import { drawPlan, levelPlan, svgElement } from './floor-plan';
import { planBounds } from './geometry';
import { frontageSettings, setFrontage } from './site-layout';

export const featuredId = 'nha-6x20-loi-vao-tang-2';
const roadSample = 'nha-6x20-duong-cao';
const samples = [
  {
    id: featuredId,
    title: 'Nhà 6 × 20 m · Lối vào tầng 2',
    label: 'Ban công sau',
    detail:
      'Hai phòng ngủ trên tầng 2, ban công kính và khu giặt phơi có mái tre.',
  },
  {
    id: bedroomId,
    title: bedroomTitle,
    label: 'Phòng ngủ thứ 3',
    detail:
      'Phòng ngủ 27,44 m² thay ban công, có cửa từ sảnh thang và bàn làm việc nhìn ra vườn.',
  },
  {
    id: roadSample,
    title: 'Nhà 6 × 20 m · Đường cao',
    label: 'Đường cao',
    detail: 'Dốc dài 4 m nối sân trước với đường cao hơn sàn 60 cm.',
  },
  {
    id: 'nha-6x20-tang-am',
    title: 'Nhà 6 × 20 m',
    label: 'Tầng âm',
    detail: 'Ba phòng và bếp chữ L ở tầng âm, ban công ở tầng trên.',
  },
  {
    id: 'nha-ong-5x20',
    title: 'Nhà ống 5 × 20 m',
    label: 'Nhà ống',
    detail: 'Hai tầng nổi, phòng khách và bếp ở tầng 1, có sân trước.',
  },
];

export function linkedSample(search: string) {
  const id = new URLSearchParams(search).get('mau');
  return samples.find((sample) => sample.id === id);
}

// Ship the published house with the app. A visitor never needs a file, a
// second request to /samples, or access to somebody else's saved work.
export function featuredHouse(): HouseFile {
  return parseHouseFile(JSON.parse(featuredSource));
}

export async function loadSample(id: string) {
  if (id === featuredId) return featuredHouse();
  if (id === bedroomId) return withRearBedroom(featuredHouse());
  const source = id === roadSample ? 'nha-6x20-tang-am' : id;
  const response = await fetch(
    `${import.meta.env.BASE_URL}samples/${source}.json`,
  );
  if (!response.ok) throw new Error('Không thể tải nhà mẫu.');
  const house = parseHouseFile(await response.json());
  if (id !== roadSample) return house;
  const level = house.levels[0]!.id;
  house.meta.name = 'Nhà 6 × 20 m · Đường cao và sân dốc';
  return parseHouseFile(
    setFrontage(house, level, frontageSettings(house, level)),
  );
}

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

export function tourLink(id: string) {
  return '?mau=' + encodeURIComponent(id) + '&xem=3d';
}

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
  return (tour: TourPicker) => open(tour);
}
