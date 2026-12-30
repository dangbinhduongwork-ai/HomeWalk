import featuredSource from '../../public/samples/nha-6x20-loi-vao-tang-2.json?raw';
import { parseHouseFile, type HouseFile } from '../schema/house-file';
import { bedroomId, bedroomTitle, withRearBedroom } from './rear-bedroom';
import { frontageSettings, setFrontage } from './site-layout';

export const featuredId = 'nha-6x20-loi-vao-tang-2';
export const roadSample = 'nha-6x20-duong-cao';

export const samples = [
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

export function tourLink(id: string) {
  return '?mau=' + encodeURIComponent(id) + '&xem=3d';
}
