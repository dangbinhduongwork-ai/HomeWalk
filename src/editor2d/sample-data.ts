import featuredSource from '../../public/samples/nha-6x20-loi-vao-tang-2.json?raw';
import { parseHouseFile, type HouseFile } from '../schema/house-file';
import { bedroomId, withRearBedroom } from './rear-bedroom';
import {
  featuredId,
  linkedSample,
  roadSample,
  samples,
  tourLink,
} from './sample-catalog';
import { frontageSettings, setFrontage } from './site-layout';

export { featuredId, linkedSample, roadSample, samples, tourLink };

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
