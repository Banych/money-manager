import { Prisma, PrismaClient, TransactionType } from '@/generated/prisma';
import {
  isUniqueViolation,
  ShoppingConflictError,
  ShoppingInvalidError,
  ShoppingNotFoundError,
} from '@/lib/shopping/errors';
import { ensureUnspecifiedProducts } from '@/lib/shopping/products';
import { findOrCreateShop } from '@/lib/shopping/shops';
import {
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

/**
 * Finishes a trip (shopping spec, flow 3): the shop is found or created, then
 * one transaction logs the expense (as `POST /api/transactions` does, with
 * the balance recompute) or locks and checks an expense already logged,
 * creates the trip, moves the finisher's own ticked items onto it and makes
 * an unpriced purchase line for each. No ticked item: the whole write rolls
 * back with 409, so a double tap or a second phone logs nothing twice.
 *
 * A `clientId` the household already has answers that trip (`created:
 * false`), also when a concurrent resend wins the race; that re-read runs
 * after the transaction, which a unique violation aborts.
 */
export async function finishTrip(
  db: TripClient,
  {
    householdId,
    userId,
    input,
  }: { householdId: string; userId: string; input: FinishTripData }
): Promise<{ tripId: string; created: boolean }> {
  const findByClientId = async () =>
    input.clientId === undefined
      ? null
      : db.shoppingTrip.findFirst({
          where: { householdId, clientId: input.clientId },
          select: { id: true },
        });

  const stored = await findByClientId();
  if (stored) return { tripId: stored.id, created: false };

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
        const account = await tx.financialAccount.findFirst({
          where: { id: payment.accountId, householdId },
          select: { id: true },
        });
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
          select: { type: true, shoppingTrip: { select: { id: true } } },
        });
        if (!expense) throw new ShoppingNotFoundError('Expense not found');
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
      });
      const unspecified = await ensureUnspecifiedProducts(
        tx,
        householdId,
        items.filter((item) => !item.productId).map((item) => item.kindId)
      );
      await tx.purchaseLine.createMany({
        data: items.map((item) => ({
          householdId,
          tripId: trip.id,
          productId: item.productId ?? unspecified.get(item.kindId)!,
          listItemId: item.id,
          quantity: item.quantity,
          unit: item.unit,
        })),
      });
      // The row-to-line link the recipes migration backfilled for older
      // trips (recipes spec, data model); set for every new one until the
      // merged-line slice writes it directly.
      await tx.$executeRaw`
        UPDATE "ShoppingListItem" li
        SET "purchaseLineId" = pl."id"
        FROM "PurchaseLine" pl
        WHERE pl."tripId" = ${trip.id} AND pl."listItemId" = li."id"
      `;
      return trip.id;
    });
    return { tripId, created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // A concurrent resend of the same finish, or another trip attaching the
    // same expense, won the unique index; the transaction is rolled back.
    const resent = await findByClientId();
    if (resent) return { tripId: resent.id, created: false };
    throw new ShoppingConflictError('Already attached');
  }
}

/**
 * Undoes a trip while none of its lines has a price: its items go back on
 * the list unticked, and the trip and its lines are deleted. The expense is
 * kept (plan ruling: telling a logged expense from an attached one needs a
 * column the migration does not have); the user deletes it from
 * Transactions if it was wrong.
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
      data: { tripId: null, checkedAt: null, checkedById: null },
    });
    await tx.shoppingTrip.delete({ where: { id: tripId } });
  });
}
