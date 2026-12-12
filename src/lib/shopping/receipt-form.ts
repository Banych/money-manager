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

/** What leaving the receipt has to do first. */
export interface ReceiptExitPlan {
  /** Lines with a change to save, in order. */
  save: [string, UpdateLineInput][];
  /** Lines whose price or quantity cannot be read: fix them first. */
  blocked: number;
  /**
   * Whether to ask before leaving with items that do not add up: only when
   * nothing is left to save and every line has a price (a receipt left
   * half-entered stays under "Receipts to enter" instead).
   */
  confirmDifference: boolean;
}

/**
 * The plan for "Done" (or the back link): typed changes are saved, never
 * dropped; the difference is asked about once the receipt is complete.
 */
export function planReceiptExit(
  changes: Map<string, UpdateLineInput | null | 'invalid'>,
  totals: { itemsTotal: number; difference: number; unpriced: number } | null
): ReceiptExitPlan {
  const save: [string, UpdateLineInput][] = [];
  let blocked = 0;
  for (const [lineId, change] of changes) {
    if (change === 'invalid') blocked += 1;
    else if (change !== null) save.push([lineId, change]);
  }
  const confirmDifference =
    save.length === 0 &&
    blocked === 0 &&
    totals !== null &&
    totals.unpriced === 0 &&
    totals.difference !== 0;
  return { save, blocked, confirmDifference };
}

/**
 * The receipt line delete's confirm and toast (UI pass, batch 1 item 6).
 * True for every line: `deleteLine()` puts back only the list rows linked
 * to it, and a "Not on the list" line has none.
 */
export const removeLineQuestion = (kindName: string) => ({
  title: `Remove ${kindName} from the receipt?`,
  description:
    'Its price is dropped, and anything from your list in it goes back on the list.',
});

export const lineRemovedMessage = (kindName: string) => ({
  message: `Removed ${kindName} from the receipt.`,
  description: 'Anything from your list in it is back on the list.',
});

/**
 * Lets one confirm through until reset. A dialog's action button stays
 * clickable while the dialog closes, and the row's "being sent" flag only
 * arrives with the next render, so a quick second tap would send a second
 * delete (issue 214). Reset it each time the question opens.
 */
export function confirmOnce() {
  let fired = false;
  return {
    run(action: () => void) {
      if (fired) return;
      fired = true;
      action();
    },
    reset() {
      fired = false;
    },
    done: () => fired,
  };
}
