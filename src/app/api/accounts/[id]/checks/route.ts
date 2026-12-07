import { Prisma } from '@/generated/prisma';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  getAccountChecks,
  recordAccountCheck,
} from '@/lib/queries/account-checks';
import { roundToCents } from '@/lib/transactions/balance';
import { accountCheckValidator } from '@/lib/validators/account-check.validator';
import { NextResponse } from 'next/server';

type Context = { params: Promise<{ id: string }> };

const notFound = () =>
  NextResponse.json({ error: 'Account not found' }, { status: 404 });

/** The account's recent balance checks, newest first. */
export async function GET(_request: Request, context: Context) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const checks = await getAccountChecks(session.user.householdId, id);
    if (!checks) return notFound();
    return NextResponse.json(checks, { status: 200 });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error reading balance checks:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}

/**
 * Record a balance check: `{ bankBalance }`, or `{ bankBalance, setBalance:
 * true }` to set the account to the bank's figure and record the match, in
 * one database transaction.
 */
export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON in request body' },
        { status: 400 }
      );
    }
    const parsed = accountCheckValidator.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid data provided', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { householdId, id: userId } = session.user;
    const check = await db.$transaction((tx) =>
      recordAccountCheck(tx, {
        householdId,
        accountId: id,
        userId,
        bankBalance: new Prisma.Decimal(roundToCents(parsed.data.bankBalance)),
        setBalance: parsed.data.setBalance === true,
        now: new Date(),
      })
    );
    if (!check) return notFound();
    return NextResponse.json(check, { status: 201 });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error recording a balance check:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
