import { getAuthSession } from '@/lib/auth';
import { getProductCategories } from '@/lib/queries/shopping';
import { internalError } from '@/lib/shopping/errors';
import { NextResponse } from 'next/server';

/** The household's product categories, in list order. */
export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const categories = await getProductCategories(session.user.householdId);
    return NextResponse.json(categories, { status: 200 });
  } catch (error) {
    return internalError(error, 'fetching product categories');
  }
}
