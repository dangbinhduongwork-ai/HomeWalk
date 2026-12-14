import featuredSource from '../../public/samples/nha-6x20-loi-vao-tang-2.json?raw';
import { parseHouseFile, type HouseFile } from '../schema/house-file';
import { drawPlan, levelPlan, svgElement } from './floor-plan';
import { planBounds } from './geometry';
import { frontageSettings, setFrontage } from './site-layout';

export const featuredId = 'nha-6x20-loi-vao-tang-2';
const roadSample = 'nha-6x20-duong-cao';
const samples = [
  {
    id: featuredId,
    title: 'Nhà 6 × 20 m · Lối vào tầng 2',
    detail:
      'Lan can kính hiện đại ở hai cầu thang, sân và ban công 27,44 m². Cửa lùa ra khu giặt phơi có mái tre. Phòng tắm và WC ở sân sau bếp.',
  },
  {
    id: roadSample,
    title: 'Nhà 6 × 20 m · Đường cao',
    detail:
      'Mặt đường cao hơn sàn 60 cm. Dốc dài 4 m nối với sân trước, nhà có tầng âm.',
  },
  {
    id: 'nha-6x20-tang-am',
    title: 'Nhà 6 × 20 m',
    detail:
      'Tầng 1 có phòng khách, hai phòng ngủ, thang chữ U và ban công sau. Tầng âm có ba phòng và bếp chữ L.',
  },
  {
    id: 'nha-ong-5x20',
    title: 'Nhà ống 5 × 20 m',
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

export function mountSamples(
  trigger: HTMLElement,
  choose: (house: HouseFile) => void,
) {
  const dialog = document.createElement('dialog');
  dialog.className = 'projects sample-picker';
  dialog.setAttribute('aria-labelledby', 'sample-title');
  dialog.innerHTML = `
    <header><h2 id="sample-title">Chọn nhà mẫu</h2><button type="button" aria-label="Đóng">×</button></header>
    <p>Bản đang chỉnh sửa được sao lưu trong Dự án → Khôi phục gần đây.</p>
    <div class="sample-list"></div>`;
  dialog.querySelector('button')!.onclick = () => dialog.close();
  document.body.append(dialog);
  trigger.addEventListener('click', () => {
    const list = dialog.querySelector('.sample-list')!;
    list.replaceChildren();
    for (const sample of samples) {
      const card = document.createElement('button');
      card.type = 'button';
      card.disabled = true;
      const title = document.createElement('strong');
      title.textContent = sample.title;
      const detail = document.createElement('small');
      detail.textContent = sample.detail;
      const action = document.createElement('span');
      action.textContent = 'Đang tải…';
      card.append(title, detail, action);
      list.append(card);
      void loadSample(sample.id)
        .then((house) => {
          card.prepend(samplePreview(house));
          card.disabled = false;
          action.textContent = 'Mở mẫu →';
          card.onclick = () => {
            dialog.close();
            choose(house);
          };
        })
        .catch(() => {
          action.textContent = 'Tải mẫu thất bại. Hãy mở lại danh sách.';
        });
    }
    dialog.showModal();
  });
}
