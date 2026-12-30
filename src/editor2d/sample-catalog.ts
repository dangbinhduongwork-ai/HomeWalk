export const featuredId = 'nha-6x20-loi-vao-tang-2';
export const bedroomId = 'nha-6x20-phong-ngu-3';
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
    title: 'Nhà 6 × 20 m · Phòng ngủ thứ 3',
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

export function tourLink(id: string) {
  return '?mau=' + encodeURIComponent(id) + '&xem=3d';
}
