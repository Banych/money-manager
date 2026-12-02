import { getAuthSession } from '@/lib/auth';
import { getTransactionTotals } from '@/lib/queries/transactions';
import { transactionTotalsQuerySchema } from '@/lib/validators/transaction.query.validator';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

/** GET /api/transactions/totals?from&to: income and expenses per currency. */
export async function GET(req: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const url = new URL(req.url);
    const parsed = transactionTotalsQuerySchema.safeParse(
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

    // householdId last, so nothing parsed from the query can override the owner
    const totals = await getTransactionTotals({
      ...parsed.data,
      householdId: session.user.householdId,
    });

    return NextResponse.json(totals);
  } catch (error) {
    console.error('Error fetching transaction totals:', error);
    return NextResponse.json(
      { error: 'Failed to fetch transaction totals' },
      { status: 500 }
    );
  }
}
