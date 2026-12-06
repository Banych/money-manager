import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { toJsonMoney } from '@/lib/money';
import { getAllTransactions } from '@/lib/queries/transactions';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import {
  lockAccountForBalanceWrite,
  recomputeAccountBalance,
  roundToCents,
} from '@/lib/transactions/balance';
import { transactionQuerySchema } from '@/lib/validators/transaction.query.validator';
import { createTransactionValidator } from '@/lib/validators/transaction.validator';
import { NextRequest, NextResponse } from 'next/server';
import { z, ZodError } from 'zod';

export async function GET(req: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const url = new URL(req.url);
    const parsed = transactionQuerySchema.safeParse(
      Object.fromEntries(url.searchParams.entries())
    );
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid query params',
          details: z.flattenError(parsed.error),
        },
        { status: 400 }
      );
    }

    // The phone's zone (the `tz` cookie, checked) splits the days whose
    // totals the Spending list shows.
    const result = await getAllTransactions({
      ...parsed.data,
      householdId: session.user.householdId,
      timeZone: await getRequestTimeZone(),
    });

    return NextResponse.json(result);
  } catch (error) {
    // Log the error for debugging purposes
    console.error('Error fetching transactions:', error);
    return NextResponse.json(
      { error: 'Failed to fetch transactions' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getAuthSession();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();

    const validatedTransaction = createTransactionValidator.parse(body);

    // Convert date string to Date object
    const transactionData = {
      ...validatedTransaction,
      amount: roundToCents(validatedTransaction.amount),
      date: new Date(validatedTransaction.date),
      // The author; the household is the account's.
      userId: session.user.id,
    };

    const transaction = await db.$transaction(async (prisma) => {
      // Lock the account before the insert, not only in the recompute: a
      // currency change (PUT /api/accounts/[id]) checks for entries under
      // this lock, and would miss an uncommitted one. Nothing is locked
      // before it here, so the lock order stays safe.
      const account = await lockAccountForBalanceWrite(
        prisma,
        validatedTransaction.accountId,
        session.user.householdId
      );
      if (!account) throw new Error('Account not found');

      const created = await prisma.transaction.create({
        data: transactionData,
      });
      await recomputeAccountBalance(
        prisma,
        transactionData.accountId,
        session.user.householdId
      );
      return created;
    });

    return NextResponse.json(toJsonMoney(transaction), { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: 'Invalid transaction data', details: error.issues },
        { status: 400 }
      );
    }

    // Handle known errors, including account not found
    if (error instanceof Error && error.message === 'Account not found') {
      return NextResponse.json(
        {
          error: 'Account not found',
          details: { name: error.name, message: error.message },
        },
        { status: 404 }
      );
    }

    // Handle Prisma errors and other known error types
    const errorDetails =
      error instanceof Error
        ? { name: error.name, message: error.message }
        : { name: 'Unknown', message: 'An unexpected error occurred' };

    return NextResponse.json(
      { error: 'Failed to create transaction', details: errorDetails },
      { status: 500 }
    );
  }
}
