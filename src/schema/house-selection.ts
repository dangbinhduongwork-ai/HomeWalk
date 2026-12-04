import type { HouseFile } from './house-file';

export type HouseSelection = { kind: 'rooms' | 'walls'; id: string };

export function selectionLevel(house: HouseFile, selection?: HouseSelection) {
  return selection
    ? house[selection.kind].find(({ id }) => id === selection.id)?.levelId
    : undefined;
}
