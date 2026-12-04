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

/** How far back an expense can be attached to a trip (spec: "last 2 days"). */
export const ATTACH_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

const optionalMoney = (value: Prisma.Decimal | null) =>
  value === null ? null : moneyToNumber(value);
const optionalQuantity = (value: Prisma.Decimal | null) =>
  value === null ? null : value.toNumber();

/** One receipt line as the API sends it. */
export interface ReceiptLineJson {
  id: string;
  listItemId: string | null;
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
      listItemId: true,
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
      listItemId: line.listItemId,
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

/**
 * For each kind and unit base, the newest purchase (by its expense's date)
 * with a price and quantity at another shop, in this currency, as a unit
 * price. Lines whose payment was deleted have no currency and are left out.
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
  const rows = await db.purchaseLine.findMany({
    where: {
      householdId,
      price: { not: null },
      quantity: { not: null },
      product: { kindId: { in: kindIds } },
      trip: {
        shopId: { not: shopId },
        transaction: { is: { account: { is: { currency } } } },
      },
    },
    select: {
      price: true,
      quantity: true,
      unit: true,
      product: { select: { kindId: true } },
      trip: {
        select: {
          shop: { select: { name: true } },
          transaction: { select: { date: true } },
        },
      },
    },
    orderBy: { trip: { transaction: { date: 'desc' } } },
    take: 200,
  });
  for (const row of rows) {
    const perUnit = unitPrice(
      optionalMoney(row.price),
      optionalQuantity(row.quantity),
      row.unit
    );
    if (!perUnit || !row.trip.transaction) continue;
    const key = elsewhereKey(row.product.kindId, perUnit.per);
    if (result.has(key)) continue;
    result.set(key, {
      shopName: row.trip.shop.name,
      date: row.trip.transaction.date.toISOString(),
      unitPrice: perUnit,
    });
  }
  return result;
}

/** A trip still waiting for its receipt ("Receipts to enter"). */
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
    orderBy: { createdAt: 'desc' },
    take: 20,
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
