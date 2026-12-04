import type { QuantityUnit } from '@/generated/prisma';
import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import { normalizeName } from '@/lib/shopping/names';

/** The largest quantity the server takes (`createListItemValidator`). */
export const MAX_QUANTITY = 100_000;

/** A section of the list: one category, or the items without one. */
export interface ShoppingListGroup {
  key: string;
  label: string;
  items: ShoppingListItemJson[];
}

const NO_CATEGORY_KEY = 'none';
const NO_CATEGORY_LABEL = 'Other items';

/**
 * The list in sections, by category order, items in the order the API sends
 * them (oldest first); items without a category form the last section,
 * "Other items".
 */
export function groupShoppingList(
  items: ShoppingListItemJson[]
): ShoppingListGroup[] {
  const groups = new Map<string, ShoppingListGroup>();
  for (const item of items) {
    const category = item.kind.category;
    const key = category?.id ?? NO_CATEGORY_KEY;
    let group = groups.get(key);
    if (!group) {
      group = { key, label: category?.name ?? NO_CATEGORY_LABEL, items: [] };
      groups.set(key, group);
    }
    group.items.push(item);
  }
  // By category order, not arrival: an item added offline is appended after
  // the server's items and must still land in its category's place.
  const order = (group: ShoppingListGroup) =>
    group.items[0].kind.category?.sortOrder ?? Number.POSITIVE_INFINITY;
  return [...groups.values()].sort((a, b) => order(a) - order(b));
}

/**
 * The category of a kind already on the list with this name (any case), or
 * null: without signal the kind suggestions cannot load, so an add of a kind
 * the list shows still lands in its section while it waits.
 */
export function listCategoryOf(
  name: string,
  items: ShoppingListItemJson[]
): ShoppingListItemJson['kind']['category'] {
  const key = normalizeName(name).toLowerCase();
  return (
    items.find((item) => item.kind.name.toLowerCase() === key)?.kind.category ??
    null
  );
}

/**
 * The category an add shows under while it waits to be sent: a known kind's
 * own (`kindCategoryId`, null when it has none), else the one picked for a
 * new kind, else a same-named kind's on the list (`listCategoryOf`).
 */
export function previewCategory({
  kindCategoryId,
  chosenCategoryId,
  name,
  items,
  categories,
}: {
  /** Undefined when no known kind was recognised. */
  kindCategoryId?: string | null;
  chosenCategoryId?: string | null;
  name: string;
  items: ShoppingListItemJson[];
  categories: NonNullable<ShoppingListItemJson['kind']['category']>[];
}): ShoppingListItemJson['kind']['category'] {
  const byId = (id: string | null | undefined) =>
    categories.find((category) => category.id === id) ?? null;
  if (kindCategoryId !== undefined) return byId(kindCategoryId);
  return byId(chosenCategoryId) ?? listCategoryOf(name, items);
}

/**
 * A quantity as typed: undefined while empty, NaN unless it is a positive
 * number of at most 100,000 (the server's limit) with at most 3 decimals. A decimal comma counts as a point (a
 * phone's decimal keypad shows a comma in many locales).
 */
export function parseQuantityInput(text: string): number | undefined {
  const normalized = text.replace(/\s/g, '').replace(',', '.');
  if (normalized === '') return undefined;
  if (!/^(\d+(\.\d{0,3})?|\.\d{1,3})$/.test(normalized)) return Number.NaN;
  const value = Number(normalized);
  return value > 0 && value <= MAX_QUANTITY ? value : Number.NaN;
}

const UNIT_LABELS: Record<QuantityUnit, string> = {
  KG: 'kg',
  G: 'g',
  L: 'L',
  ML: 'ml',
  PCS: 'pcs',
};

/** The units the add form offers, in that order. */
export const UNIT_OPTIONS: { value: QuantityUnit; label: string }[] = (
  ['KG', 'G', 'L', 'ML', 'PCS'] as const
).map((value) => ({ value, label: UNIT_LABELS[value] }));

/** "1.5 kg", "3 pcs"; null when the item has no quantity. */
export function formatQuantity(
  quantity: number | null,
  unit: QuantityUnit | null
): string | null {
  if (quantity === null || unit === null) return null;
  // At most 3 decimals, as stored; Number() drops trailing zeros.
  return `${Number(quantity.toFixed(3))} ${UNIT_LABELS[unit]}`;
}

/**
 * Whether this user may untick the item: only their own tick (the partner's
 * means it is in their basket, perhaps in another shop).
 */
export function canUntick(
  item: Pick<ShoppingListItemJson, 'checkedAt' | 'checkedById'>,
  userId: string
): boolean {
  return item.checkedAt !== null && item.checkedById === userId;
}

/**
 * The add form's text fields after an add succeeds: each one that still holds
 * what was sent is cleared, and anything typed while the request was on its
 * way (the next item, on a slow shop connection) is kept.
 */
export function clearSubmitted<T extends Record<string, string>>(
  current: T,
  sent: T
): T {
  return Object.fromEntries(
    Object.entries(current).map(([key, value]) => [
      key,
      value === sent[key] ? '' : value,
    ])
  ) as T;
}
