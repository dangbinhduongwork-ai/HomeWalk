import type { Takeoff } from './quantities';

export const PRICE_STORAGE_KEY = 'homewalk.takeoff.prices.v1';
export type Prices = ReadonlyMap<string, number>;

export function validPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function readPrices(raw: string | null): Map<string, number> {
  if (raw === null) return new Map();
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value)) return new Map();

  const prices = new Map<string, number>();
  for (const entry of value as unknown[]) {
    if (!Array.isArray(entry) || entry.length !== 2) continue;
    const [key, price] = entry as unknown[];
    if (typeof key === 'string' && validPrice(price)) prices.set(key, price);
  }
  return prices;
}

type Cost = { amount: number; priced: number; items: number };

export function estimateCost(takeoff: Takeoff, prices: Prices) {
  const levels: Cost[] = takeoff.levels.map(() => ({
    amount: 0,
    priced: 0,
    items: 0,
  }));
  const total: Cost = { amount: 0, priced: 0, items: 0 };
  const lines = new Map<
    string,
    { levels: (number | undefined)[]; total: number }
  >();

  for (const line of takeoff.lines) {
    if (!line.rate || line.total === 0) continue;
    total.items++;
    const price = prices.get(line.key);
    if (price !== undefined) total.priced++;
    let subtotal = 0;
    const amounts = levels.map((level, index) => {
      const quantity = line.quantities[index] ?? 0;
      if (quantity === 0) return undefined;
      level.items++;
      if (price === undefined) return undefined;
      const amount = Math.round(quantity * price);
      level.amount += amount;
      level.priced++;
      subtotal += amount;
      return amount;
    });
    if (price !== undefined) {
      lines.set(line.key, { levels: amounts, total: subtotal });
      total.amount += subtotal;
    }
  }

  return { levels, total, lines };
}
