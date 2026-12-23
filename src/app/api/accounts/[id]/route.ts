import { getAuthSession } from '@/lib/auth';
import { FinancialAccountType, Prisma } from '@/generated/prisma';
import { db } from '@/lib/db';
import { refusesCurrencyChange } from '@/lib/account-currency';
import { parseShownEntries } from '@/lib/account-delete';
import { moneyToNumber, toJsonMoney } from '@/lib/money';
import { getAccountEntryCount } from '@/lib/queries/accounts';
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

/** The edit would leave a cash or prepaid account below zero. */
class NegativeCashError extends Error {}

const keepsAtOrAboveZero = (type: FinancialAccountType) =>
  type === FinancialAccountType.CASH || type === FinancialAccountType.PREPAID;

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
    // eslint-disable-next-line no-console
    console.error('Error fetching account:', error);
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

    // Build update data object with only provided fields
    const updateData: Prisma.FinancialAccountUpdateInput = {};
    if (name !== undefined) updateData.name = name;
    if (currency !== undefined) updateData.currency = currency;
    if (type !== undefined) updateData.type = type;

    const householdId = session.user.householdId;
    // A cash or prepaid account never goes below zero by an edit: a balance,
    // or a type change onto a negative balance. Checked against the row read
    // under the lock, since an entry in flight moves the balance.
    const checksNegative =
      balance !== undefined || (type !== undefined && keepsAtOrAboveZero(type));
    const account = await db.$transaction(async (prisma) => {
      if (balance !== undefined || currency !== undefined || checksNegative) {
        // One lock for all: entry creates take this lock before they insert
        // (balance.ts), so the entry check below cannot miss one in flight.
        const locked = await lockAccountForBalanceWrite(
          prisma,
          id,
          householdId
        );
        if (!locked) throw new AccountGoneError();
      }

      const stored =
        currency !== undefined || checksNegative
          ? await prisma.financialAccount.findUnique({
              where: { id, householdId },
              select: { currency: true, type: true, balance: true },
            })
          : null;

      if (checksNegative) {
        if (!stored) throw new AccountGoneError();
        const finalType = type ?? stored.type;
        const negative =
          balance !== undefined ? balance < 0 : stored.balance.isNegative();
        // An unchanged type and no balance (a rename that sends the form's
        // type back) leaves an account that entries took below zero alone.
        const changed = balance !== undefined || finalType !== stored.type;
        if (changed && negative && keepsAtOrAboveZero(finalType)) {
          throw new NegativeCashError();
        }
      }

      if (currency !== undefined) {
        // Compare with the row read under the lock, not the one read before
        // it: a currency change relabels every past entry, so it is refused
        // once the account has one (redesign finishing spec, PR A).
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
    // Gone by the lock, or (a rename alone takes no lock) by the update.
    if (
      error instanceof AccountGoneError ||
      (error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025')
    ) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }
    if (error instanceof NegativeCashError) {
      return NextResponse.json(
        {
          error: 'Invalid data provided',
          details: 'Cash and prepaid accounts cannot have negative balances',
        },
        { status: 400 }
      );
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

    // Only what no branch above expected is logged, in production too.
    // eslint-disable-next-line no-console
    console.error('Error updating account:', error);
    return NextResponse.json(
      { error: 'Failed to update account' },
      { status: 500 }
    );
  }
}

/**
 * `?entries=<n>` is required: the number of entries the person was told would
 * go with the account. Another number under the lock is a 409.
 */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { householdId } = session.user;

    const shownEntries = parseShownEntries(
      new URL(request.url).searchParams.get('entries')
    );
    if (shownEntries === null) {
      return NextResponse.json(
        { error: 'This page is out of date. Reload it and try again.' },
        { status: 400 }
      );
    }

    const owned = await db.financialAccount.findUnique({
      where: { id, householdId },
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
      // Entries that net to zero pass the balance check, so the number the
      // person confirmed is compared too. No entry can arrive after this
      // count: an insert or a move in waits for the account row's lock.
      const entryCount = await getAccountEntryCount(householdId, id, tx);
      if (entryCount !== shownEntries) {
        return { status: 409 as const, entryCount };
      }
      // Cascade deletes transactions via onDelete: Cascade relation
      await tx.financialAccount.delete({ where: { id } });
      // Each transfer side among them set its key to null (SetNull); a
      // transfer whose other side was already gone has nothing left.
      await tx.transfer.deleteMany({
        where: {
          householdId,
          outId: null,
          inId: null,
        },
      });
      return { status: 204 as const };
    });

    if (outcome.status === 404) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }
    if ('entryCount' in outcome) {
      return NextResponse.json(
        {
          error: 'EntriesChanged',
          message: 'The account holds another number of entries now.',
          entryCount: outcome.entryCount,
        },
        { status: 409 }
      );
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
    // eslint-disable-next-line no-console
    console.error('Error deleting account:', error);
    return NextResponse.json(
      { error: 'Failed to delete account' },
      { status: 500 }
    );
  }
}
