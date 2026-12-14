import { Prisma, type QuantityUnit } from '@/generated/prisma';
import { authorName, authorSelect } from '@/lib/author';
import { db } from '@/lib/db';
import type { ShoppingCardRow } from '@/lib/shopping/home-card';

/**
 * What every read of a list item loads: the list, a create, a tick. Pass it
 * as `include` wherever a row is turned into `ShoppingListItemJson`.
 */
export const shoppingListItemInclude = {
  kind: { include: { category: true } },
  product: true,
  recipe: { select: { id: true, name: true } },
  addedBy: authorSelect,
  checkedBy: authorSelect,
} as const satisfies Prisma.ShoppingListItemInclude;

export type ShoppingListItemRow = Prisma.ShoppingListItemGetPayload<{
  include: typeof shoppingListItemInclude;
}>;

/** A list item as the API sends it. */
export interface ShoppingListItemJson {
  id: string;
  clientId: string | null;
  kind: {
    id: string;
    name: string;
    category: { id: string; name: string; sortOrder: number } | null;
  };
  product: { id: string; brand: string | null; name: string | null } | null;
  quantity: number | null;
  unit: QuantityUnit | null;
  note: string | null;
  /** The dish it was added for (recipes spec, flow 3); null when added by hand. */
  recipe: { id: string; name: string } | null;
  /** Who added it, as `authorName()` shows them. */
  addedBy: string | null;
  /** Who added it, by id: the list names only the partner. */
  addedById: string;
  checkedAt: string | null;
  checkedBy: string | null;
  checkedById: string | null;
  createdAt: string;
}

/**
 * A row as JSON. A quantity is not money: it keeps its 3 decimals, so it
 * never goes through `toJsonMoney()`, which rounds to cents.
 */
export function toShoppingListItemJson(
  row: ShoppingListItemRow
): ShoppingListItemJson {
  const { category } = row.kind;
  return {
    id: row.id,
    clientId: row.clientId,
    kind: {
      id: row.kind.id,
      name: row.kind.name,
      category: category
        ? {
            id: category.id,
            name: category.name,
            sortOrder: category.sortOrder,
          }
        : null,
    },
    product: row.product
      ? { id: row.product.id, brand: row.product.brand, name: row.product.name }
      : null,
    quantity: row.quantity === null ? null : row.quantity.toNumber(),
    unit: row.unit,
    note: row.note,
    recipe: row.recipe ? { id: row.recipe.id, name: row.recipe.name } : null,
    addedBy: authorName(row.addedBy),
    addedById: row.addedById,
    checkedAt: row.checkedAt?.toISOString() ?? null,
    checkedBy: authorName(row.checkedBy),
    checkedById: row.checkedById,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Category order first, items without a category after every category. */
const categoryOrder = (item: ShoppingListItemJson) =>
  item.kind.category?.sortOrder ?? Number.POSITIVE_INFINITY;

/**
 * The household's list: the items no trip has taken, grouped by category
 * order (items without a category last), oldest first within a group.
 */
export async function getShoppingList(
  householdId: string
): Promise<ShoppingListItemJson[]> {
  const rows = await db.shoppingListItem.findMany({
    where: { householdId, tripId: null },
    include: shoppingListItemInclude,
    orderBy: [{ createdAt: 'asc' }],
  });
  return rows
    .map(toShoppingListItemJson)
    .sort(
      (a, b) =>
        categoryOrder(a) - categoryOrder(b) ||
        a.createdAt.localeCompare(b.createdAt)
    );
}

/**
 * The household's open rows (no trip has taken them), oldest first, with
 * just what Home's shopping card needs (`summarizeShoppingCard()`).
 */
export async function getShoppingCardRows(
  householdId: string
): Promise<ShoppingCardRow[]> {
  const rows = await db.shoppingListItem.findMany({
    where: { householdId, tripId: null },
    select: {
      kind: { select: { name: true } },
      checkedAt: true,
      createdAt: true,
      recipe: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'asc' },
  });
  return rows.map((row) => ({
    kindName: row.kind.name,
    checked: row.checkedAt !== null,
    createdAt: row.createdAt,
    recipe: row.recipe,
  }));
}

/** A product category as the API sends it. */
export interface ProductCategoryJson {
  id: string;
  name: string;
  sortOrder: number;
}

/** The household's product categories, in list order. */
export function getProductCategories(
  householdId: string
): Promise<ProductCategoryJson[]> {
  return db.productCategory.findMany({
    where: { householdId },
    select: { id: true, name: true, sortOrder: true },
    orderBy: { sortOrder: 'asc' },
  });
}
