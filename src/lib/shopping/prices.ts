import type { QuantityUnit } from '@/generated/prisma';
import { formatMoney } from '@/lib/format-money';

/** What a unit price is per: kilograms, litres or pieces. */
export type UnitBase = 'kg' | 'L' | 'pcs';

const BASE: Record<QuantityUnit, { per: UnitBase; factor: number }> = {
  G: { per: 'kg', factor: 1000 },
  KG: { per: 'kg', factor: 1 },
  ML: { per: 'L', factor: 1000 },
  L: { per: 'L', factor: 1 },
  PCS: { per: 'pcs', factor: 1 },
};

/** What a price in this unit is compared per; null without a unit. */
export function unitBase(unit: QuantityUnit | null): UnitBase | null {
  return unit === null ? null : BASE[unit].per;
}

const toCents = (amount: number) => Math.round(amount * 100);
const fromCents = (cents: number) => cents / 100;

/**
 * The price per kg, per litre or per piece, rounded to cents, so packs of
 * different sizes compare (shopping spec, "Rules the model carries"). Null
 * without a price, a quantity or a unit, or with a quantity of zero.
 */
export function unitPrice(
  price: number | null,
  quantity: number | null,
  unit: QuantityUnit | null
): { value: number; per: UnitBase } | null {
  if (price === null || quantity === null || unit === null || quantity <= 0) {
    return null;
  }
  const { per, factor } = BASE[unit];
  return {
    value: fromCents(Math.round((price * 100 * factor) / quantity)),
    per,
  };
}

/**
 * The receipt's footer: the sum of the priced lines, the difference to what
 * was paid, and how many lines still have no price. Summed in whole cents,
 * so 0.1 + 0.2 is 0.3.
 */
export function receiptTotals(
  paid: number,
  prices: (number | null)[]
): { itemsTotal: number; difference: number; unpriced: number } {
  let itemsCents = 0;
  let unpriced = 0;
  for (const price of prices) {
    if (price === null) unpriced += 1;
    else itemsCents += toCents(price);
  }
  return {
    itemsTotal: fromCents(itemsCents),
    difference: fromCents(toCents(paid) - itemsCents),
    unpriced,
  };
}

/** "€9.00/kg". */
export function formatUnitPrice(
  price: { value: number; per: UnitBase },
  currency: string
): string {
  return `${formatMoney(price.value, currency)}/${price.per}`;
}
