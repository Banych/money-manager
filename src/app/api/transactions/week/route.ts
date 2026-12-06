import { getAuthSession } from '@/lib/auth';
import { getWeekTotals } from '@/lib/queries/transactions';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { transactionWeekQuerySchema } from '@/lib/validators/transaction.query.validator';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

/** The Spending week strip: one week's totals per day, currency and category. */
export async function GET(req: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const parsed = transactionWeekQuerySchema.safeParse(
      Object.fromEntries(new URL(req.url).searchParams.entries())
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

    return NextResponse.json(
      await getWeekTotals({
        ...parsed.data,
        householdId: session.user.householdId,
        timeZone: await getRequestTimeZone(),
      })
    );
  } catch (error) {
    console.error('Error fetching week totals:', error);
    return NextResponse.json(
      { error: 'Failed to fetch week totals' },
      { status: 500 }
    );
  }
}
