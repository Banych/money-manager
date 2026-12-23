import { Prisma, TransactionType, type QuantityUnit } from '@/generated/prisma';
import { authorName, authorSelect } from '@/lib/author';
import { db } from '@/lib/db';
import { moneyToNumber } from '@/lib/money';
import {
  receiptTotals,
  unitBase,
  unitPrice,
  type UnitBase,
} from '@/lib/shopping/prices';
import { notTransferSide } from '@/lib/transactions/transfer-side';

/** How far back an expense can be attached to a trip (spec: "last 2 days"). */
export const ATTACH_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

const optionalMoney = (value: Prisma.Decimal | null) =>
  value === null ? null : moneyToNumber(value);
const optionalQuantity = (value: Prisma.Decimal | null) =>
  value === null ? null : value.toNumber();

/** One receipt line as the API sends it. */
export interface ReceiptLineJson {
  id: string;
  kind: { id: string; name: string };
  product: {
    id: string;
    brand: string | null;
    name: string | null;
    tags: string[];
  };
  quantity: number | null;
  unit: QuantityUnit | null;
  price: number | null;
  unitPrice: { value: number; per: UnitBase } | null;
  /** The kind's latest unit price at another shop, in the trip's currency. */
  lastElsewhere: {
    shopName: string;
    date: string;
    unitPrice: { value: number; per: UnitBase };
  } | null;
}

/** A trip with its lines, for the receipt step. */
export interface TripReceiptJson {
  id: string;
  createdAt: string;
  createdBy: string | null;
  shop: { id: string; name: string };
  /** Null once the expense was deleted ("payment deleted"). */
  payment: {
    transactionId: string;
    amount: number;
    date: string;
    account: { id: string; name: string; currency: string };
  } | null;
  /** Null without a payment: there is nothing to compare with. */
  totals: { itemsTotal: number; difference: number; unpriced: number } | null;
  lines: ReceiptLineJson[];
}

const receiptInclude = {
  shop: { select: { id: true, name: true } },
  createdBy: authorSelect,
  transaction: {
    select: {
      id: true,
      amount: true,
      date: true,
      account: { select: { id: true, name: true, currency: true } },
    },
  },
  lines: {
    orderBy: { id: 'asc' },
    select: {
      id: true,
      quantity: true,
      unit: true,
      price: true,
      product: {
        select: {
          id: true,
          brand: true,
          name: true,
          tags: true,
          kind: { select: { id: true, name: true } },
        },
      },
    },
  },
} as const satisfies Prisma.ShoppingTripInclude;

/**
 * The receipt of one of the household's trips, or null. Each line carries its
 * unit price and the kind's last unit price at another shop, compared only
 * within the trip's currency (spec flows 4 and 5).
 */
export async function getTripReceipt(
  householdId: string,
  tripId: string
): Promise<TripReceiptJson | null> {
  const trip = await db.shoppingTrip.findFirst({
    where: { id: tripId, householdId },
    include: receiptInclude,
  });
  if (!trip) return null;

  const payment = trip.transaction
    ? {
        transactionId: trip.transaction.id,
        amount: moneyToNumber(trip.transaction.amount),
        date: trip.transaction.date.toISOString(),
        account: trip.transaction.account,
      }
    : null;

  const lastElsewhere = payment
    ? await lastUnitPricesElsewhere(
        householdId,
        [...new Set(trip.lines.map((line) => line.product.kind.id))],
        trip.shop.id,
        payment.account.currency
      )
    : new Map<string, ReceiptLineJson['lastElsewhere']>();

  const lines: ReceiptLineJson[] = trip.lines.map((line) => {
    const price = optionalMoney(line.price);
    const quantity = optionalQuantity(line.quantity);
    return {
      id: line.id,
      kind: line.product.kind,
      product: {
        id: line.product.id,
        brand: line.product.brand,
        name: line.product.name,
        tags: line.product.tags,
      },
      quantity,
      unit: line.unit,
      price,
      unitPrice: unitPrice(price, quantity, line.unit),
      // Only a price per the same base compares (kg with kg, never pieces).
      lastElsewhere:
        lastElsewhere.get(
          elsewhereKey(line.product.kind.id, unitBase(line.unit))
        ) ?? null,
    };
  });

  return {
    id: trip.id,
    createdAt: trip.createdAt.toISOString(),
    createdBy: authorName(trip.createdBy),
    shop: trip.shop,
    payment,
    totals: payment
      ? receiptTotals(
          payment.amount,
          lines.map((line) => line.price)
        )
      : null,
    lines,
  };
}

const elsewhereKey = (kindId: string, base: UnitBase | null) =>
  `${kindId}:${base ?? 'none'}`;

/** A row of the last-price query: the newest line per kind and unit base. */
interface ElsewhereRow {
  kindId: string;
  price: Prisma.Decimal | string;
  quantity: Prisma.Decimal | string;
  unit: QuantityUnit;
  shopName: string;
  date: Date;
}

/**
 * For each kind and unit base, the newest purchase (by its expense's date)
 * with a price and quantity at another shop, in this currency, as a unit
 * price. One row per kind and base comes back however many lines there are
 * (`DISTINCT ON`), so a kind bought rarely is never crowded out. Lines whose
 * payment was deleted have no currency and are left out (the inner join).
 */
async function lastUnitPricesElsewhere(
  householdId: string,
  kindIds: string[],
  shopId: string,
  currency: string
): Promise<Map<string, NonNullable<ReceiptLineJson['lastElsewhere']>>> {
  const result = new Map<
    string,
    NonNullable<ReceiptLineJson['lastElsewhere']>
  >();
  if (kindIds.length === 0) return result;
  const rows = await db.$queryRaw<ElsewhereRow[]>(Prisma.sql`
    SELECT DISTINCT ON (p."kindId", base.per)
      p."kindId" AS "kindId", pl."price", pl."quantity", pl."unit",
      s."name" AS "shopName", t."date"
    FROM "PurchaseLine" pl
    JOIN "Product" p ON p."id" = pl."productId"
    JOIN "ShoppingTrip" st ON st."id" = pl."tripId"
    JOIN "Shop" s ON s."id" = st."shopId"
    JOIN "Transaction" t ON t."id" = st."transactionId"
    JOIN "FinancialAccount" a ON a."id" = t."accountId"
    CROSS JOIN LATERAL (
      SELECT CASE
        WHEN pl."unit" IN ('G', 'KG') THEN 'kg'
        WHEN pl."unit" IN ('ML', 'L') THEN 'L'
        ELSE 'pcs'
      END AS per
    ) base
    WHERE pl."householdId" = ${householdId}
      AND pl."price" IS NOT NULL
      AND pl."quantity" > 0
      AND pl."unit" IS NOT NULL
      AND p."kindId" IN (${Prisma.join(kindIds)})
      AND st."shopId" <> ${shopId}
      AND a."currency" = ${currency}
    ORDER BY p."kindId", base.per, t."date" DESC, pl."id"
  `);
  for (const row of rows) {
    // A raw query's money column is wrapped as Prisma reads it
    // (docs/code-map/data.md).
    const perUnit = unitPrice(
      optionalMoney(new Prisma.Decimal(row.price)),
      optionalQuantity(new Prisma.Decimal(row.quantity)),
      row.unit
    );
    if (!perUnit) continue;
    result.set(elsewhereKey(row.kindId, perUnit.per), {
      shopName: row.shopName,
      date: row.date.toISOString(),
      unitPrice: perUnit,
    });
  }
  return result;
}

/** A trip still waiting for its receipt ("Prices to add"). */
export interface PendingTripJson {
  id: string;
  createdAt: string;
  shopName: string;
  amount: number | null;
  currency: string | null;
  lineCount: number;
}

/**
 * The household's trips still waiting for their receipt, newest first: with
 * an unpriced line, or with no lines left.
 */
export async function getPendingTrips(
  householdId: string
): Promise<PendingTripJson[]> {
  const trips = await db.shoppingTrip.findMany({
    // An unpriced line, or no lines left at all (it can still be undone).
    where: {
      householdId,
      OR: [{ lines: { some: { price: null } } }, { lines: { none: {} } }],
    },
    select: {
      id: true,
      createdAt: true,
      shop: { select: { name: true } },
      transaction: {
        select: { amount: true, account: { select: { currency: true } } },
      },
      _count: { select: { lines: true } },
    },
    // All of them: prices are optional, so trips can wait for a long time;
    // the page shows the newest few and the rest on request.
    orderBy: { createdAt: 'desc' },
  });
  return trips.map((trip) => ({
    id: trip.id,
    createdAt: trip.createdAt.toISOString(),
    shopName: trip.shop.name,
    amount: trip.transaction ? moneyToNumber(trip.transaction.amount) : null,
    currency: trip.transaction?.account.currency ?? null,
    lineCount: trip._count.lines,
  }));
}

/** An expense that "Finish trip" can attach. */
export interface AttachableExpenseJson {
  id: string;
  amount: number;
  date: string;
  description: string | null;
  accountName: string;
  currency: string;
  author: string | null;
}

/**
 * The household's expenses of the last 2 days that pay for no trip yet,
 * newest first (spec flow 3, "Attach an expense already logged").
 */
export async function getAttachableExpenses(
  householdId: string,
  now: Date
): Promise<AttachableExpenseJson[]> {
  const rows = await db.transaction.findMany({
    where: {
      account: { householdId },
      type: TransactionType.EXPENSE,
      shoppingTrip: { is: null },
      date: { gte: new Date(now.getTime() - ATTACH_WINDOW_MS) },
      // A transfer's out side pays for no trip.
      ...notTransferSide,
    },
    select: {
      id: true,
      amount: true,
      date: true,
      description: true,
      account: { select: { name: true, currency: true } },
      user: authorSelect,
    },
    orderBy: { date: 'desc' },
    take: 20,
  });
  return rows.map((row) => ({
    id: row.id,
    amount: moneyToNumber(row.amount),
    date: row.date.toISOString(),
    description: row.description,
    accountName: row.account.name,
    currency: row.account.currency,
    author: authorName(row.user),
  }));
}
