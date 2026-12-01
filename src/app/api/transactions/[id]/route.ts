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
      where: { id, userId: session.user.id },
    });
    if (!transaction) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    return NextResponse.json(toJsonMoney(transaction));
  } catch {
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
    const userId = session.user.id;

    const result = await db.$transaction(async (prisma) => {
      const existing = await lockTransactionForWrite(prisma, id, userId);
      if (!existing) {
        throw new Error('NOT_FOUND');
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
          if (!(await lockAccountForBalanceWrite(prisma, accountId, userId))) {
            throw new Error('ACCOUNT_NOT_FOUND');
          }
        }
        const accounts = await prisma.financialAccount.findMany({
          where: { id: { in: accountIds }, userId },
          select: { id: true, currency: true },
        });
        if (new Set(accounts.map((account) => account.currency)).size > 1) {
          throw new Error('CURRENCY_MISMATCH');
        }
      }

      // undefined leaves a column as it is; null (a cleared field) empties it.
      const updated = await prisma.transaction.update({
        where: { id, userId },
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
        },
      });

      for (const accountId of accountIds) {
        await recomputeAccountBalance(prisma, accountId, userId);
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
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'ACCOUNT_NOT_FOUND') {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'CURRENCY_MISMATCH') {
      return NextResponse.json(
        {
          error: 'Cannot move a transaction to an account in another currency',
        },
        { status: 400 }
      );
    }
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

    const userId = session.user.id;

    const result = await db.$transaction(async (prisma) => {
      const existing = await lockTransactionForWrite(prisma, id, userId);
      if (!existing) {
        throw new Error('NOT_FOUND');
      }
      await prisma.transaction.delete({ where: { id, userId } });
      await recomputeAccountBalance(prisma, existing.accountId, userId);
      return { success: true };
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    return NextResponse.json(
      { error: 'Failed to delete transaction' },
      { status: 500 }
    );
  }
}
