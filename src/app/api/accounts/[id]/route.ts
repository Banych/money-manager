import { getAuthSession } from '@/lib/auth';
import { FinancialAccountType, Prisma } from '@/generated/prisma';
import { db } from '@/lib/db';
import { refusesCurrencyChange } from '@/lib/account-currency';
import { moneyToNumber, toJsonMoney } from '@/lib/money';
import {
  lockAccountForDelete,
  getAccountNetTransactions,
  lockAccountForBalanceWrite,
  openingBalanceFor,
  roundToCents,
} from '@/lib/transactions/balance';
import { updateAccountValidator } from '@/lib/validators/account.validator';
import { NextRequest, NextResponse } from 'next/server';

/** The account vanished between the first read and the lock. */
class AccountGoneError extends Error {}

/** A currency change on an account that already has entries. */
class CurrencyLockedError extends Error {}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  try {
    const session = await getAuthSession();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const account = await db.financialAccount.findUnique({
      where: {
        id,
        householdId: session.user.householdId,
      },
    });

    if (!account) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    return NextResponse.json(toJsonMoney(account), { status: 200 });
  } catch (error) {
    // Log error for debugging in development/staging
    if (process.env.NODE_ENV !== 'production') {
      // eslint-disable-next-line no-console
      console.error('Error fetching account:', error);
    }
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  try {
    const session = await getAuthSession();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const existingAccount = await db.financialAccount.findUnique({
      where: {
        id,
        householdId: session.user.householdId,
      },
    });

    if (!existingAccount) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON in request body' },
        { status: 400 }
      );
    }

    // Validate request body with proper error handling
    let validatedData;
    try {
      // Add the ID from URL params to the body for validation
      const bodyWithId = { ...body, id };
      validatedData = updateAccountValidator.parse(bodyWithId);
    } catch (validationError) {
      return NextResponse.json(
        {
          error: 'Invalid data provided',
          details:
            validationError instanceof Error
              ? validationError.message
              : 'Validation failed',
        },
        { status: 400 }
      );
    }

    const { balance, currency, name, type } = validatedData;

    // The validator checks a negative cash balance only when the type comes
    // with it; a balance alone is checked against the stored type.
    if (
      balance !== undefined &&
      balance < 0 &&
      type === undefined &&
      (existingAccount.type === FinancialAccountType.CASH ||
        existingAccount.type === FinancialAccountType.PREPAID)
    ) {
      return NextResponse.json(
        {
          error: 'Invalid data provided',
          details: 'Cash and prepaid accounts cannot have negative balances',
        },
        { status: 400 }
      );
    }

    // Build update data object with only provided fields
    const updateData: Prisma.FinancialAccountUpdateInput = {};
    if (name !== undefined) updateData.name = name;
    if (currency !== undefined) updateData.currency = currency;
    if (type !== undefined) updateData.type = type;

    const householdId = session.user.householdId;
    const account = await db.$transaction(async (prisma) => {
      if (balance !== undefined || currency !== undefined) {
        // One lock for both: entry creates take this lock before they insert
        // (balance.ts), so the entry check below cannot miss one in flight.
        const locked = await lockAccountForBalanceWrite(
          prisma,
          id,
          householdId
        );
        if (!locked) throw new AccountGoneError();
      }

      if (currency !== undefined) {
        // Compare with the row read under the lock, not the one read before
        // it: a currency change relabels every past entry, so it is refused
        // once the account has one (redesign finishing spec, PR A).
        const stored = await prisma.financialAccount.findUnique({
          where: { id, householdId },
          select: { currency: true },
        });
        if (!stored) throw new AccountGoneError();
        const entry = await prisma.transaction.findFirst({
          where: { accountId: id, account: { householdId } },
          select: { id: true },
        });
        if (refusesCurrencyChange(stored.currency, currency, entry !== null)) {
          throw new CurrencyLockedError();
        }
      }

      if (balance !== undefined) {
        // "Current Balance": the account holds this now, so the opening
        // balance is whatever makes openingBalance + net equal it.
        const net = await getAccountNetTransactions(prisma, id, householdId);
        const current = new Prisma.Decimal(roundToCents(balance));
        Object.assign(updateData, openingBalanceFor(current, net));
      }

      return prisma.financialAccount.update({
        where: { id, householdId },
        data: updateData,
      });
    });

    return NextResponse.json(toJsonMoney(account), { status: 200 });
  } catch (error) {
    // Log error for debugging in development/staging
    if (process.env.NODE_ENV !== 'production') {
      // eslint-disable-next-line no-console
      console.error('Error updating account:', error);
    }

    // Gone by the lock, or (a rename alone takes no lock) by the update.
    if (
      error instanceof AccountGoneError ||
      (error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025')
    ) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }
    if (error instanceof CurrencyLockedError) {
      return NextResponse.json(
        { error: "This account has entries, so its currency can't change" },
        { status: 409 }
      );
    }

    // Handle specific database errors
    if (error instanceof Error) {
      if (error.message.includes('Unique constraint')) {
        return NextResponse.json(
          { error: 'Account name already exists' },
          { status: 409 }
        );
      }

      if (error.message.includes('Foreign key constraint')) {
        return NextResponse.json(
          { error: 'Invalid data references' },
          { status: 400 }
        );
      }
    }

    return NextResponse.json(
      { error: 'Failed to update account' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const owned = await db.financialAccount.findUnique({
      where: { id, householdId: session.user.householdId },
      select: { id: true },
    });
    if (!owned) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    // The zero check and the delete under one lock: an entry created or
    // moved in meanwhile either shows in the balance read here (409) or
    // finds the account gone, never vanishes with it.
    const outcome = await db.$transaction(async (tx) => {
      const balance = await lockAccountForDelete(tx, id);
      if (!balance) return { status: 404 as const };
      if (!balance.isZero()) return { status: 409 as const, balance };
      // Cascade deletes transactions via onDelete: Cascade relation
      await tx.financialAccount.delete({ where: { id } });
      // Each transfer side among them set its key to null (SetNull); a
      // transfer whose other side was already gone has nothing left.
      await tx.transfer.deleteMany({
        where: {
          householdId: session.user.householdId,
          outId: null,
          inId: null,
        },
      });
      return { status: 204 as const };
    });

    if (outcome.status === 404) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }
    if (outcome.status === 409) {
      return NextResponse.json(
        {
          error: 'NonZeroBalance',
          message: 'Account balance must be zero before deletion.',
          balance: moneyToNumber(outcome.balance),
        },
        { status: 409 }
      );
    }
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      // eslint-disable-next-line no-console
      console.error('Error deleting account:', error);
    }
    return NextResponse.json(
      { error: 'Failed to delete account' },
      { status: 500 }
    );
  }
}
