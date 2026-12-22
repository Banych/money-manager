import type { QuantityUnit } from '@/generated/prisma';
import { aisleColor } from '@/lib/colors';
import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import { normalizeName } from '@/lib/shopping/names';
import { sumQuantities, type QuantityPart } from '@/lib/shopping/quantities';

/** The largest quantity the server takes (`createListItemValidator`). */
export const MAX_QUANTITY = 100_000;

/**
 * One line of the list (recipes spec, flow 3): the unticked rows of one kind,
 * or one person's ticked rows of one kind. A line of one row is that row.
 */
export interface ShoppingListLine {
  /** `<kind name>:open`, or `<kind name>:<checkedById>` for ticked rows. */
  key: string;
  kind: ShoppingListItemJson['kind'];
  /** The rows, in the order the API sends them. */
  items: ShoppingListItemJson[];
  checked: boolean;
  checkedById: string | null;
  checkedBy: string | null;
  /** "1.4 kg", "1 kg + 2 pcs"; null when no row has a quantity. */
  total: string | null;
  /** "Chicken curry", "Curry, Dal", "3 dishes"; null without a dish. */
  dishes: string | null;
  /** The one brand named, or "2 brands"; null when none is named. */
  brand: string | null;
}

/** A section of the list: one category, or the items without one. */
export interface ShoppingListGroup {
  key: string;
  label: string;
  lines: ShoppingListLine[];
}

const NO_CATEGORY_KEY = 'none';
/** The section of kinds without a category, on the list and on Prices. */
export const OTHER_ITEMS_LABEL = 'Other items';
/** Two dish names show when, joined with ", ", they fit in this. */
const MAX_DISH_NAMES_LENGTH = 32;

/** Whether a row exists only on this phone, waiting to be sent. */
const isLocal = (item: ShoppingListItemJson) =>
  item.clientId !== null && item.id === `local:${item.clientId}`;

/** The product's brand and name, when the item names one. */
export function productLabel(product: ShoppingListItemJson['product']): string {
  return product ? [product.brand, product.name].filter(Boolean).join(' ') : '';
}

/** The totals of some amounts, one per dimension: "1 kg + 2 pcs", or null. */
export function formatTotal(parts: QuantityPart[]): string | null {
  const sums = sumQuantities(parts);
  if (sums.length === 0) return null;
  return sums.map((sum) => formatQuantity(sum.quantity, sum.unit)).join(' + ');
}

function dishesLabel(items: ShoppingListItemJson[]): string | null {
  const names = [
    ...new Set(
      items.flatMap((item) => (item.recipe ? [item.recipe.name] : []))
    ),
  ];
  if (names.length === 0) return null;
  if (names.length === 1) return names[0];
  const joined = names.join(', ');
  return names.length === 2 && joined.length <= MAX_DISH_NAMES_LENGTH
    ? joined
    : `${names.length} dishes`;
}

function brandLabel(items: ShoppingListItemJson[]): string | null {
  const brands = [
    ...new Set(items.map((item) => productLabel(item.product)).filter(Boolean)),
  ];
  if (brands.length === 0) return null;
  return brands.length === 1 ? brands[0] : `${brands.length} brands`;
}

function toLine(key: string, items: ShoppingListItemJson[]): ShoppingListLine {
  const [first] = items;
  // A queued add carries a local kind id; show the server's kind when the
  // line has one.
  const kind = (items.find((item) => !isLocal(item)) ?? first).kind;
  return {
    key,
    kind,
    items,
    checked: first.checkedAt !== null,
    checkedById: first.checkedAt !== null ? first.checkedById : null,
    checkedBy: first.checkedAt !== null ? first.checkedBy : null,
    total: formatTotal(items),
    dishes: dishesLabel(items),
    brand: brandLabel(items),
  };
}

/**
 * The list in sections, by category order, items without a category in the
 * last section, "Other items". Within a section, rows of one kind make one
 * line: the unticked ones together, ticked ones per person who ticked them,
 * so a partner's basket never merges with rows added later (recipes spec,
 * goal 4). Kinds are matched by name, any case (names are unique per
 * household), so a row waiting to be sent joins its kind's line. Lines are
 * ordered by their first row, in the order the API sends (oldest first).
 */
export function groupShoppingList(
  items: ShoppingListItemJson[]
): ShoppingListGroup[] {
  const groups = new Map<
    string,
    {
      key: string;
      label: string;
      sortOrder: number;
      lines: Map<string, ShoppingListItemJson[]>;
    }
  >();
  for (const item of items) {
    const category = item.kind.category;
    const key = category?.id ?? NO_CATEGORY_KEY;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        label: category?.name ?? OTHER_ITEMS_LABEL,
        sortOrder: category?.sortOrder ?? Number.POSITIVE_INFINITY,
        lines: new Map(),
      };
      groups.set(key, group);
    }
    const kindKey = item.kind.name.toLowerCase();
    const lineKey =
      item.checkedAt === null
        ? `${kindKey}:open`
        : `${kindKey}:${item.checkedById}`;
    const line = group.lines.get(lineKey);
    if (line) line.push(item);
    else group.lines.set(lineKey, [item]);
  }
  // By category order, not arrival: an item added offline is appended after
  // the server's items and must still land in its category's place.
  return [...groups.values()]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((group) => ({
      key: group.key,
      label: group.label,
      lines: [...group.lines].map(([key, rows]) => toLine(key, rows)),
    }));
}

/**
 * The small text under an unticked line: how many times its kind was
 * added, that its one row waits to send, or who added it when that is the
 * partner. Null on a ticked line (its chip names who ticked it) and on a
 * row of your own.
 */
export function lineMeta(
  line: ShoppingListLine,
  userId: string
): string | null {
  if (line.checked) return null;
  if (line.items.length > 1) return `added ${line.items.length} times`;
  const [only] = line.items;
  if (isLocal(only)) return 'waiting to send';
  return only.addedBy && only.addedById !== userId
    ? `added by ${only.addedBy}`
    : null;
}

/**
 * A kind's aisle for its dot: its category's name and colour, or "Other
 * items" when it has none or the id is not among the household's categories.
 */
export function kindAisle(
  categoryId: string | null,
  categories: { id: string; name: string }[]
): { label: string; color: string } {
  const label =
    categories.find((category) => category.id === categoryId)?.name ??
    OTHER_ITEMS_LABEL;
  return { label, color: aisleColor(label) };
}

/** One entry of a line's breakdown (the ▾): where each row comes from. */
export interface LineEntry {
  id: string;
  /** The dish, "Added by <name>", or "Waiting to send". */
  source: string;
  amount: string | null;
  product: string | null;
  note: string | null;
}

export function lineEntries(line: ShoppingListLine): LineEntry[] {
  return line.items.map((item) => ({
    id: item.id,
    source: isLocal(item)
      ? 'Waiting to send'
      : (item.recipe?.name ??
        (item.addedBy ? `Added by ${item.addedBy}` : 'Added by hand')),
    amount: formatQuantity(item.quantity, item.unit),
    product: productLabel(item.product) || null,
    note: item.note,
  }));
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
