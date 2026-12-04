import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { internalError } from '@/lib/shopping/errors';
import { NextResponse } from 'next/server';

/** The household's product categories, in list order. */
export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const categories = await db.productCategory.findMany({
      where: { householdId: session.user.householdId },
      select: { id: true, name: true, sortOrder: true },
      orderBy: { sortOrder: 'asc' },
    });
    return NextResponse.json(categories, { status: 200 });
  } catch (error) {
    return internalError(error, 'fetching product categories');
  }
}
