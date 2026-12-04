import { getAuthSession } from '@/lib/auth';
import { getAttachableExpenses } from '@/lib/queries/shopping-trips';
import { handleShoppingError, unauthorized } from '@/lib/shopping/errors';
import { NextResponse } from 'next/server';

/** Expenses of the last 2 days with no trip, for "Finish trip" to attach. */
export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    return NextResponse.json(
      await getAttachableExpenses(session.user.householdId, new Date())
    );
  } catch (error) {
    return handleShoppingError(error, 'fetching attachable expenses');
  }
}
