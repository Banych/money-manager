import { Prisma } from '@/generated/prisma';
import { authorSelect } from '@/lib/author';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { toJsonMoney } from '@/lib/money';
import {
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

    const { page, limit, type, category, currency, search, from, to } =
      parsed.data;
    const currentPage = page && page > 0 ? page : 1;
    const currentLimit = limit && limit > 0 ? Math.min(limit, 100) : 20;
    const skip = (currentPage - 1) * currentLimit;

    const where: Prisma.TransactionWhereInput = {
      account: {
        householdId: session.user.householdId,
        ...(currency ? { currency } : {}),
      },
      ...(type ? { type } : {}),
      ...(category ? { category } : {}),
      ...(search
        ? {
            description: {
              contains: search,
              mode: 'insensitive',
            },
          }
        : {}),
      ...(from || to
        ? {
            date: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      db.transaction.findMany({
        where,
        include: {
          account: {
            select: {
              id: true,
              name: true,
              currency: true,
              type: true,
            },
          },
          user: authorSelect,
        },
        orderBy: { date: 'desc' },
        skip,
        take: currentLimit,
      }),
      db.transaction.count({ where }),
    ]);

    return NextResponse.json({
      data: toJsonMoney(data),
      total,
      page: currentPage,
      limit: currentLimit,
      pages: Math.ceil(total / currentLimit) || 1,
    });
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
      const account = await prisma.financialAccount.findFirst({
        where: {
          id: validatedTransaction.accountId,
          householdId: session.user.householdId,
        },
      });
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
