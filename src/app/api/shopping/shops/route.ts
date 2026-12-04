import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { handleShoppingError, unauthorized } from '@/lib/shopping/errors';
import { NextResponse } from 'next/server';

/** The household's shops, by name. */
export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    const shops = await db.shop.findMany({
      where: { householdId: session.user.householdId },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    return NextResponse.json(shops);
  } catch (error) {
    return handleShoppingError(error, 'fetching shops');
  }
}
