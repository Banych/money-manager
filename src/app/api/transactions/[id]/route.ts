import { authorSelect } from '@/lib/author';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { toJsonMoney } from '@/lib/money';
import {
  lockAccountForBalanceWrite,
  lockTransactionForWrite,
  recomputeAccountBalance,
  roundToCents,
} from '@/lib/transactions/balance';
import { editTransactionValidator } from '@/lib/validators/transaction.validator';
import { NextRequest, NextResponse } from 'next/server';
import { z, ZodError } from 'zod';
import type { Prisma } from '@/generated/prisma';

/** The entry is one side of a transfer: edit or delete the transfer. */
class TransferSideError extends Error {
  constructor(readonly transferId: string) {
    super('TRANSFER_SIDE');
  }
}

/**
 * Refuse a transfer side, under the row lock the caller holds (a transfer
 * write locks its sides first too, so the answer cannot go stale).
 */
async function refuseTransferSide(
  prisma: Prisma.TransactionClient,
  id: string
) {
  const transfer = await prisma.transfer.findFirst({
    where: { OR: [{ outId: id }, { inId: id }] },
    select: { id: true },
  });
  if (transfer) throw new TransferSideError(transfer.id);
}

const transferSideResponse = (error: TransferSideError) =>
  NextResponse.json(
    { error: 'TransferSide', transferId: error.transferId },
    { status: 409 }
  );

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const transaction = await db.transaction.findFirst({
      where: { id, account: { householdId: session.user.householdId } },
      // What the details page shows, so a refetch keeps the account and author.
      include: {
        account: { select: { id: true, name: true, currency: true } },
        user: authorSelect,
      },
    });
    if (!transaction) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    return NextResponse.json(toJsonMoney(transaction));
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error fetching transaction:', error);
    return NextResponse.json(
      { error: 'Failed to fetch transaction' },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON in request body' },
        { status: 400 }
      );
    }
    // The path's id wins over any id in the body.
    const parsed = editTransactionValidator.parse({ ...body, id });
    const householdId = session.user.householdId;

    const result = await db.$transaction(async (prisma) => {
      const existing = await lockTransactionForWrite(prisma, id, householdId);
      if (!existing) {
        throw new Error('NOT_FOUND');
      }
      await refuseTransferSide(prisma, id);

      // An expense that pays for a shopping trip stays an expense: the
      // receipt and the price comparisons read it as what was paid. Checked
      // under the row lock, which a trip's attach takes too.
      if (parsed.type === 'INCOME') {
        const trip = await prisma.shoppingTrip.findFirst({
          where: { transactionId: id },
          select: { id: true },
        });
        if (trip) throw new Error('TRIP_EXPENSE');
      }

      const targetAccountId = parsed.accountId ?? existing.accountId;
      const isMove = targetAccountId !== existing.accountId;
      // Lock order: the transaction row (above), then accounts sorted by id,
      // as on every other path, so no two writes can deadlock.
      const accountIds = [existing.accountId, targetAccountId]
        .filter((accountId, i, all) => all.indexOf(accountId) === i)
        .sort();

      if (isMove) {
        for (const accountId of accountIds) {
          if (
            !(await lockAccountForBalanceWrite(prisma, accountId, householdId))
          ) {
            throw new Error('ACCOUNT_NOT_FOUND');
          }
        }
        const accounts = await prisma.financialAccount.findMany({
          where: { id: { in: accountIds }, householdId },
          select: { id: true, currency: true },
        });
        if (new Set(accounts.map((account) => account.currency)).size > 1) {
          throw new Error('CURRENCY_MISMATCH');
        }
      }

      // undefined leaves a column as it is; null (a cleared field) empties it.
      // The author (userId) never changes on an edit. The row is locked and
      // its household checked above, so the id alone identifies it.
      const updated = await prisma.transaction.update({
        where: { id },
        data: {
          amount:
            parsed.amount === undefined
              ? undefined
              : roundToCents(parsed.amount),
          description: parsed.description,
          type: parsed.type,
          category: parsed.category,
          date: parsed.date ? new Date(parsed.date) : undefined,
          accountId: isMove ? targetAccountId : undefined,
        },
        include: {
          account: { select: { id: true, name: true, currency: true } },
          user: authorSelect,
        },
      });

      for (const accountId of accountIds) {
        await recomputeAccountBalance(prisma, accountId, householdId);
      }
      return updated;
    });

    return NextResponse.json(toJsonMoney(result));
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: 'Invalid data', details: z.flattenError(error) },
        { status: 400 }
      );
    }
    if (error instanceof TransferSideError) return transferSideResponse(error);
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'ACCOUNT_NOT_FOUND') {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'TRIP_EXPENSE') {
      return NextResponse.json(
        {
          error:
            'This expense pays for a shopping trip, so it stays an expense',
        },
        { status: 400 }
      );
    }
    if (error instanceof Error && error.message === 'CURRENCY_MISMATCH') {
      return NextResponse.json(
        {
          error: 'Cannot move a transaction to an account in another currency',
        },
        { status: 400 }
      );
    }
    // eslint-disable-next-line no-console
    console.error('Error updating transaction:', error);
    return NextResponse.json(
      { error: 'Failed to update transaction' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const householdId = session.user.householdId;

    const result = await db.$transaction(async (prisma) => {
      const existing = await lockTransactionForWrite(prisma, id, householdId);
      if (!existing) {
        throw new Error('NOT_FOUND');
      }
      await refuseTransferSide(prisma, id);
      // Locked and checked above, so the id alone identifies the row.
      await prisma.transaction.delete({ where: { id } });
      await recomputeAccountBalance(prisma, existing.accountId, householdId);
      return { success: true };
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof TransferSideError) return transferSideResponse(error);
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    // eslint-disable-next-line no-console
    console.error('Error deleting transaction:', error);
    return NextResponse.json(
      { error: 'Failed to delete transaction' },
      { status: 500 }
    );
  }
}
