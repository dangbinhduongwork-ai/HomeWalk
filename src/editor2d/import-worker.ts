import { upgradeLegacyHouse } from '../schema/house';
import { houseFileSchema } from '../schema/house-file';
import type { HouseFile } from '../schema/house-file';

export type ImportResult = { house: HouseFile } | { error: string };

self.onmessage = async ({ data }: MessageEvent<File>) => {
  let result: ImportResult;
  try {
    const parsed = houseFileSchema.safeParse(
      upgradeLegacyHouse(JSON.parse(await data.text())),
    );
    const problem = parsed.error?.issues[0];
    result = parsed.success
      ? { house: parsed.data }
      : {
          error:
            problem?.code === 'custom' && /[À-ỹ]/u.test(problem.message)
              ? problem.message
              : 'Tệp không đúng cấu trúc house.json phiên bản 1.',
        };
  } catch {
    result = { error: 'Không thể đọc dữ liệu JSON trong tệp.' };
  }
  self.postMessage(result);
};
