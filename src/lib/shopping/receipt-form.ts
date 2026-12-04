import type { QuantityUnit } from '@/generated/prisma';
import type { ReceiptLineJson } from '@/lib/queries/shopping-trips';
import { parseQuantityInput } from '@/lib/shopping/list-view';
import { normalizeName } from '@/lib/shopping/names';
import type { UpdateLineInput } from '@/lib/validators/shopping.validator';

/** A receipt line's form as typed. */
export interface LineDraft {
  brand: string;
  name: string;
  quantityText: string;
  unit: QuantityUnit;
  priceText: string;
}

/** The form of a saved line: prices with two decimals, pieces by default. */
export function lineDraft(line: ReceiptLineJson): LineDraft {
  return {
    brand: line.product.brand ?? '',
    name: line.product.name ?? '',
    quantityText: line.quantity === null ? '' : String(line.quantity),
    unit: line.unit ?? 'PCS',
    priceText: line.price === null ? '' : line.price.toFixed(2),
  };
}

/**
 * A price as typed: undefined while empty, NaN unless it is a number of at
 * least 0 with at most 2 decimals (comma as the decimal point).
 */
export function parsePriceInput(text: string): number | undefined {
  const normalized = text.replace(/\s/g, '').replace(',', '.');
  if (normalized === '') return undefined;
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(normalized)) return Number.NaN;
  return Number(normalized);
}

const sameName = (a: string | null, b: string) =>
  (a ?? '').toLowerCase() === normalizeName(b).toLowerCase();

const orNull = (text: string) => {
  const normalized = normalizeName(text);
  return normalized === '' ? null : normalized;
};

/**
 * What saving the form sends: only what changed (brand and name together,
 * quantity and unit together), null when nothing changed, 'invalid' when a
 * price or quantity cannot be read.
 */
export function lineChanges(
  line: ReceiptLineJson,
  draft: LineDraft
): UpdateLineInput | null | 'invalid' {
  const price = parsePriceInput(draft.priceText);
  const quantity = parseQuantityInput(draft.quantityText);
  if (Number.isNaN(price) || Number.isNaN(quantity)) return 'invalid';

  const changes: UpdateLineInput = {};
  if (
    !sameName(line.product.brand, draft.brand) ||
    !sameName(line.product.name, draft.name)
  ) {
    changes.brand = orNull(draft.brand);
    changes.name = orNull(draft.name);
  }
  const newQuantity = quantity ?? null;
  const newUnit = newQuantity === null ? null : draft.unit;
  if (newQuantity !== line.quantity || newUnit !== line.unit) {
    changes.quantity = newQuantity;
    changes.unit = newUnit;
  }
  const newPrice = price ?? null;
  if (newPrice !== line.price) changes.price = newPrice;

  return Object.keys(changes).length === 0 ? null : changes;
}
