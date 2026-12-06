import { Prisma, type QuantityUnit } from '@/generated/prisma';
import { db } from '@/lib/db';
import { moneyToNumber } from '@/lib/money';
import {
  rankLatestPrices,
  type PriceGroup,
  type PriceRow,
} from '@/lib/shopping/compare';
import { OTHER_ITEMS_LABEL } from '@/lib/shopping/list-view';
import { unitPrice, type UnitBase } from '@/lib/shopping/prices';

const lineSelect = {
  id: true,
  tripId: true,
  price: true,
  quantity: true,
  unit: true,
  product: {
    select: {
      id: true,
      brand: true,
      name: true,
      tags: true,
      kind: { select: { id: true, name: true } },
    },
  },
  trip: {
    select: {
      createdAt: true,
      shop: { select: { name: true } },
      transaction: {
        select: { date: true, account: { select: { currency: true } } },
      },
    },
  },
} as const satisfies Prisma.PurchaseLineSelect;

type LineRow = Prisma.PurchaseLineGetPayload<{ select: typeof lineSelect }>;

/** Lines that compare: priced, with an amount and a unit, still paid for. */
const comparable = (householdId: string) =>
  ({
    householdId,
    price: { not: null },
    quantity: { not: null },
    unit: { not: null },
    trip: { transaction: { isNot: null } },
  }) satisfies Prisma.PurchaseLineWhereInput;

/** A line as a comparison row, or null when it has no unit price. */
function toPriceRow(line: LineRow): PriceRow | null {
  const transaction = line.trip.transaction;
  if (!transaction || line.price === null || line.quantity === null) {
    return null;
  }
  const perUnit = unitPrice(
    moneyToNumber(line.price),
    line.quantity.toNumber(),
    line.unit
  );
  if (!perUnit) return null;
  return {
    productId: line.product.id,
    brand: line.product.brand,
    name: line.product.name,
    tags: line.product.tags,
    shopName: line.trip.shop.name,
    currency: transaction.account.currency,
    date: transaction.date.toISOString(),
    unitPrice: perUnit,
  };
}

const rowsOf = (lines: LineRow[]) =>
  lines.map(toPriceRow).filter((row): row is PriceRow => row !== null);

/** A kind on the prices index, with its cheapest current unit prices. */
export interface PriceKindJson {
  id: string;
  name: string;
  /** Empty for a kind never priced: it is listed for browsing. */
  best: { currency: string; per: UnitBase; value: number; shopName: string }[];
}

/** A category on the prices index; `id` null holds the kinds without one. */
export interface PriceCategoryJson {
  id: string | null;
  name: string;
  kinds: PriceKindJson[];
}

/**
 * Every kind of the household, by category (in list order, the kinds
 * without one last), each by name with its cheapest current unit prices:
 * the prices page is also where kinds are browsed (spec, "Category above
 * the kind").
 */
export async function getPriceIndex(
  householdId: string
): Promise<PriceCategoryJson[]> {
  const [kinds, lines] = await Promise.all([
    db.productKind.findMany({
      where: { householdId },
      select: {
        id: true,
        name: true,
        category: { select: { id: true, name: true, sortOrder: true } },
      },
      orderBy: { name: 'asc' },
    }),
    db.purchaseLine.findMany({
      where: comparable(householdId),
      select: lineSelect,
    }),
  ]);
  const linesByKind = new Map<string, LineRow[]>();
  for (const line of lines) {
    const kindId = line.product.kind.id;
    const kindLines = linesByKind.get(kindId);
    if (kindLines) kindLines.push(line);
    else linesByKind.set(kindId, [line]);
  }
  const groups = new Map<
    string | null,
    PriceCategoryJson & { sortOrder: number }
  >();
  for (const kind of [...kinds].sort((a, b) => a.name.localeCompare(b.name))) {
    const key = kind.category?.id ?? null;
    let group = groups.get(key);
    if (!group) {
      group = {
        id: key,
        name: kind.category?.name ?? OTHER_ITEMS_LABEL,
        sortOrder: kind.category?.sortOrder ?? Number.POSITIVE_INFINITY,
        kinds: [],
      };
      groups.set(key, group);
    }
    group.kinds.push({
      id: kind.id,
      name: kind.name,
      best: rankLatestPrices(rowsOf(linesByKind.get(kind.id) ?? [])).map(
        (priceGroup) => ({
          currency: priceGroup.currency,
          per: priceGroup.per,
          value: priceGroup.rows[0].unitPrice.value,
          shopName: priceGroup.rows[0].shopName,
        })
      ),
    });
  }
  return [...groups.values()]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ id, name, kinds: groupKinds }) => ({
      id,
      name,
      kinds: groupKinds,
    }));
}

/** One kind's comparison: its ranked groups and the tags to filter by. */
export interface KindComparisonJson {
  kind: { id: string; name: string; categoryId: string | null };
  groups: PriceGroup[];
  tags: string[];
  /** Every product of the kind, priced or not, each to its own page. */
  products: {
    id: string;
    brand: string | null;
    name: string | null;
    tags: string[];
  }[];
}

/**
 * The comparison for one of the household's kinds, or null; a kind with no
 * prices yet has empty groups but still its category and products.
 */
export async function getKindComparison(
  householdId: string,
  kindId: string
): Promise<KindComparisonJson | null> {
  const kind = await db.productKind.findFirst({
    where: { id: kindId, householdId },
    select: { id: true, name: true, categoryId: true },
  });
  if (!kind) return null;
  const [lines, products] = await Promise.all([
    db.purchaseLine.findMany({
      where: { ...comparable(householdId), product: { kindId } },
      select: lineSelect,
    }),
    db.product.findMany({
      where: { householdId, kindId },
      select: { id: true, brand: true, name: true, tags: true },
      orderBy: [{ brand: 'asc' }, { name: 'asc' }],
    }),
  ]);
  const rows = rowsOf(lines);
  // One chip per tag whatever its case (the filter ignores case too).
  const byKey = new Map<string, string>();
  for (const tag of rows.flatMap((row) => row.tags)) {
    if (!byKey.has(tag.toLowerCase())) byKey.set(tag.toLowerCase(), tag);
  }
  const tags = [...byKey.values()].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  );
  return {
    kind: { ...kind, categoryId: kind.categoryId ?? null },
    groups: rankLatestPrices(rows),
    tags,
    products,
  };
}

/** One priced purchase of a product. */
export interface ProductPriceRowJson {
  lineId: string;
  tripId: string;
  shopName: string;
  /** The expense's date, or the trip's when the payment was deleted. */
  date: string;
  currency: string | null;
  quantity: number | null;
  unit: QuantityUnit | null;
  price: number;
  unitPrice: { value: number; per: UnitBase } | null;
}

export interface ProductHistoryJson {
  product: {
    id: string;
    brand: string | null;
    name: string | null;
    tags: string[];
    kind: { id: string; name: string };
  };
  rows: ProductPriceRowJson[];
}

/** Every priced purchase of one of the household's products, newest first. */
export async function getProductHistory(
  householdId: string,
  productId: string
): Promise<ProductHistoryJson | null> {
  const product = await db.product.findFirst({
    where: { id: productId, householdId },
    select: {
      id: true,
      brand: true,
      name: true,
      tags: true,
      kind: { select: { id: true, name: true } },
    },
  });
  if (!product) return null;
  const lines = await db.purchaseLine.findMany({
    where: { householdId, productId, price: { not: null } },
    select: lineSelect,
  });
  const rows = lines
    .map((line): ProductPriceRowJson => {
      const price = moneyToNumber(line.price!);
      const quantity = line.quantity === null ? null : line.quantity.toNumber();
      return {
        lineId: line.id,
        tripId: line.tripId,
        shopName: line.trip.shop.name,
        date: (
          line.trip.transaction?.date ?? line.trip.createdAt
        ).toISOString(),
        currency: line.trip.transaction?.account.currency ?? null,
        quantity,
        unit: line.unit,
        price,
        unitPrice: unitPrice(price, quantity, line.unit),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  return { product, rows };
}
