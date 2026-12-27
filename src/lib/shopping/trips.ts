import { Prisma, PrismaClient, TransactionType } from '@/generated/prisma';
import {
  isUniqueViolation,
  ShoppingConflictError,
  ShoppingInvalidError,
  ShoppingNotFoundError,
} from '@/lib/shopping/errors';
import { moneyToNumber } from '@/lib/money';
import { savedDespiteError } from '@/lib/saved-despite-error';
import type { StoredTripJson } from '@/lib/shopping/finish-trip';
import { ensureUnspecifiedProducts } from '@/lib/shopping/products';
import { findOrCreateShop } from '@/lib/shopping/shops';
import { lineKey, mergeTripRows } from '@/lib/shopping/trip-lines';
import {
  lockAccountForBalanceWrite,
  lockTransactionForWrite,
  recomputeAccountBalance,
  roundToCents,
} from '@/lib/transactions/balance';
import type { FinishTripData } from '@/lib/validators/shopping.validator';

/** The client the trip writes run on: `db` (they open their own transaction). */
export type TripClient = PrismaClient;

/** The category a logged trip expense gets (from `DEFAULT_CATEGORIES`). */
export const TRIP_EXPENSE_CATEGORY = 'Food & Groceries';

/**
 * Locks a trip row of the household for the rest of the transaction, or
 * answers null. Undo and every receipt-line write take it first, so a price
 * saved while the trip is being undone either lands before the undo checks
 * for prices, or waits and then finds no trip.
 */
export async function lockTripForWrite(
  tx: Prisma.TransactionClient,
  tripId: string,
  householdId: string
): Promise<{ id: string } | null> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "ShoppingTrip"
    WHERE "id" = ${tripId} AND "householdId" = ${householdId}
    FOR UPDATE`;
  return rows[0] ?? null;
}

/** A finished trip; one that was there already comes with what it holds. */
export type FinishedTrip =
  | { tripId: string; created: true }
  | { tripId: string; created: false; stored: StoredTripJson };

/** The household's trip with this `clientId`, as a resend is answered. */
async function findStoredTrip(
  db: TripClient,
  householdId: string,
  clientId: string
): Promise<FinishedTrip | null> {
  const trip = await db.shoppingTrip.findFirst({
    where: { householdId, clientId },
    select: {
      id: true,
      shop: { select: { name: true } },
      transaction: {
        select: {
          id: true,
          clientId: true,
          amount: true,
          account: { select: { id: true, name: true, currency: true } },
        },
      },
    },
  });
  if (!trip) return null;
  const { transaction } = trip;
  return {
    tripId: trip.id,
    created: false,
    stored: {
      shopName: trip.shop.name,
      payment: transaction && {
        transactionId: transaction.id,
        // A logged expense keeps its trip's id; an attached one has its own.
        logged: transaction.clientId === clientId,
        amount: moneyToNumber(transaction.amount),
        account: transaction.account,
      },
    },
  };
}

/**
 * Finishes a trip (shopping spec, flow 3): the shop is found or created, then
 * one transaction logs the expense (as `POST /api/transactions` does, with
 * the balance recompute) or locks and checks an expense already logged,
 * creates the trip, moves the finisher's own ticked items onto it and makes
 * unpriced purchase lines, one per kind and product (`mergeTripRows()`),
 * each row linked to its line through `purchaseLineId`. No ticked item: the whole write rolls
 * back with 409, so a double tap or a second phone logs nothing twice.
 *
 * A `clientId` the household already has answers that trip (`created:
 * false`, with what it holds: the phone may have sent other values), also when a concurrent resend wins the race or the commit went
 * through though it failed here (`savedDespiteError()`); that re-read runs
 * after the transaction. The logged expense keeps the same id, so "Log as
 * expense" on a trip the phone gave up on finds it.
 */
export async function finishTrip(
  db: TripClient,
  {
    householdId,
    userId,
    input,
  }: { householdId: string; userId: string; input: FinishTripData }
): Promise<FinishedTrip> {
  const findByClientId = async () =>
    input.clientId === undefined
      ? null
      : findStoredTrip(db, householdId, input.clientId);

  const stored = await findByClientId();
  if (stored) return stored;

  let shop: { id: string; name: string };
  if (input.shopId !== undefined) {
    const found = await db.shop.findFirst({
      where: { id: input.shopId, householdId },
      select: { id: true, name: true },
    });
    if (!found) throw new ShoppingNotFoundError('Shop not found');
    shop = found;
  } else {
    shop = await findOrCreateShop(db, householdId, input.shopName!);
  }

  const { payment } = input;
  try {
    const tripId = await db.$transaction(async (tx) => {
      let transactionId: string;
      if (payment.mode === 'log') {
        // Locked before the insert, as POST /api/transactions does, so a
        // currency change cannot miss this entry. The first lock this
        // transaction takes.
        const account = await lockAccountForBalanceWrite(
          tx,
          payment.accountId,
          householdId
        );
        if (!account) throw new ShoppingNotFoundError('Account not found');
        const expense = await tx.transaction.create({
          data: {
            amount: roundToCents(payment.amount),
            date: new Date(payment.date),
            type: TransactionType.EXPENSE,
            category: TRIP_EXPENSE_CATEGORY,
            description: shop.name,
            accountId: payment.accountId,
            userId,
            clientId: input.clientId,
          },
        });
        await recomputeAccountBalance(tx, payment.accountId, householdId);
        transactionId = expense.id;
      } else {
        const locked = await lockTransactionForWrite(
          tx,
          payment.transactionId,
          householdId
        );
        if (!locked) throw new ShoppingNotFoundError('Expense not found');
        const expense = await tx.transaction.findUnique({
          where: { id: payment.transactionId },
          select: {
            type: true,
            shoppingTrip: { select: { id: true } },
            // An expense side is a transfer's out side.
            transferOut: { select: { id: true } },
          },
        });
        if (!expense) throw new ShoppingNotFoundError('Expense not found');
        if (expense.transferOut) {
          throw new ShoppingConflictError('A transfer cannot pay for a trip');
        }
        if (expense.type !== TransactionType.EXPENSE) {
          throw new ShoppingInvalidError('Only an expense can pay for a trip');
        }
        if (expense.shoppingTrip) {
          throw new ShoppingConflictError('Already attached');
        }
        transactionId = payment.transactionId;
      }

      const trip = await tx.shoppingTrip.create({
        data: {
          householdId,
          shopId: shop.id,
          transactionId,
          createdById: userId,
          clientId: input.clientId,
        },
      });

      const moved = await tx.shoppingListItem.updateMany({
        where: {
          householdId,
          tripId: null,
          checkedById: userId,
          checkedAt: { not: null },
        },
        data: { tripId: trip.id },
      });
      if (moved.count === 0) throw new ShoppingConflictError('Nothing ticked');

      const items = await tx.shoppingListItem.findMany({
        where: { tripId: trip.id },
        select: {
          id: true,
          kindId: true,
          productId: true,
          quantity: true,
          unit: true,
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const unspecified = await ensureUnspecifiedProducts(
        tx,
        householdId,
        items.filter((item) => !item.productId).map((item) => item.kindId)
      );
      const merged = mergeTripRows(
        items.map((item) => ({
          ...item,
          quantity: item.quantity === null ? null : item.quantity.toNumber(),
        })),
        unspecified
      );
      const created = await tx.purchaseLine.createManyAndReturn({
        data: merged.map((line) => ({
          householdId,
          tripId: trip.id,
          productId: line.productId,
          quantity: line.quantity,
          unit: line.unit,
        })),
        select: { id: true, productId: true, unit: true },
      });
      const lineIds = new Map(created.map((line) => [lineKey(line), line.id]));
      const pairs = merged.flatMap((line) => {
        const lineId = lineIds.get(lineKey(line));
        // Cannot happen (one key per created line); a silent miss would
        // leave rows that no receipt line puts back.
        if (!lineId) throw new Error('Receipt line not created');
        return line.itemIds.map((itemId) => Prisma.sql`(${itemId}, ${lineId})`);
      });
      // Each row points at the line it went into (recipes spec, rows to
      // receipt line): several rows can share one line.
      await tx.$executeRaw`
        UPDATE "ShoppingListItem" AS li
        SET "purchaseLineId" = v."lineId"
        FROM (VALUES ${Prisma.join(pairs)}) AS v("itemId", "lineId")
        WHERE li."id" = v."itemId" AND li."tripId" = ${trip.id}
      `;
      return trip.id;
    });
    return { tripId, created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) {
      return await savedDespiteError(error, findByClientId);
    }
    // A concurrent resend of the same finish, another trip attaching the
    // same expense, or an expense this finish logged before its trip was
    // undone holds the unique index; the transaction is rolled back. A
    // failed re-read is thrown as it is: a 409 would end the resends.
    const resent = await findByClientId();
    if (resent) return resent;
    throw new ShoppingConflictError('Already attached');
  }
}

/**
 * Undoes a trip while none of its lines has a price: its items go back on
 * the list unticked, and the trip and its lines are deleted. The expense is
 * kept; the user deletes it from Transactions if it was wrong. (The plan
 * ruled so because nothing told a logged expense from an attached one; since
 * 2026-12-26 a logged one has its trip's `clientId`, older ones do not.)
 */
export async function undoTrip(
  db: TripClient,
  householdId: string,
  tripId: string
): Promise<void> {
  await db.$transaction(async (tx) => {
    const trip = await lockTripForWrite(tx, tripId, householdId);
    if (!trip) throw new ShoppingNotFoundError('Trip not found');
    const priced = await tx.purchaseLine.count({
      where: { tripId, price: { not: null } },
    });
    if (priced > 0) throw new ShoppingConflictError('Prices entered');
    await tx.shoppingListItem.updateMany({
      where: { tripId },
      data: {
        tripId: null,
        checkedAt: null,
        checkedById: null,
        purchaseLineId: null,
      },
    });
    await tx.shoppingTrip.delete({ where: { id: tripId } });
  });
}
