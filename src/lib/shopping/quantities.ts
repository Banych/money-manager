import type { QuantityUnit } from '@/generated/prisma';

/** One amount to add: a list row, a recipe share. */
export interface QuantityPart {
  quantity: number | null;
  unit: QuantityUnit | null;
}

/** A total within one dimension. */
export interface QuantitySum {
  quantity: number;
  unit: QuantityUnit;
}

export type Dimension = 'mass' | 'volume' | 'count';

const DIMENSIONS: Dimension[] = ['mass', 'volume', 'count'];

/** Per dimension: the base unit and the larger one, if any. */
const UNITS: Record<
  Dimension,
  { base: QuantityUnit; large: QuantityUnit | null }
> = {
  mass: { base: 'G', large: 'KG' },
  volume: { base: 'ML', large: 'L' },
  count: { base: 'PCS', large: null },
};

const IN_BASE: Record<QuantityUnit, number> = {
  G: 1,
  KG: 1000,
  ML: 1,
  L: 1000,
  PCS: 1,
};

export function dimensionOf(unit: QuantityUnit): Dimension {
  if (unit === 'KG' || unit === 'G') return 'mass';
  if (unit === 'L' || unit === 'ML') return 'volume';
  return 'count';
}

/**
 * Adds amounts within one dimension (g with kg, ml with L, pcs alone),
 * counting in integer thousandths of the base unit so 0.1 + 0.2 stays exact.
 * A total uses the larger unit from 1 of it, when that needs at most 3
 * decimals (a whole number of base units); otherwise the base unit. Parts
 * without a quantity or unit add nothing. One sum per dimension present, in
 * the order mass, volume, count.
 */
export function sumQuantities(parts: QuantityPart[]): QuantitySum[] {
  const totals = new Map<Dimension, number>();
  for (const { quantity, unit } of parts) {
    if (quantity === null || unit === null) continue;
    const dimension = dimensionOf(unit);
    const thousandths = Math.round(quantity * 1000) * IN_BASE[unit];
    totals.set(dimension, (totals.get(dimension) ?? 0) + thousandths);
  }
  return DIMENSIONS.filter((dimension) => totals.has(dimension)).map(
    (dimension) => {
      const total = totals.get(dimension)!;
      const { base, large } = UNITS[dimension];
      if (large && total >= 1_000_000 && total % 1000 === 0) {
        return { quantity: total / 1_000_000, unit: large };
      }
      return { quantity: total / 1000, unit: base };
    }
  );
}
