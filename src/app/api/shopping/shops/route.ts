import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { handleShoppingError, unauthorized } from '@/lib/shopping/errors';
import { NextResponse } from 'next/server';

/**
 * The household's shops, the most recently used first (by their latest
 * trip), then the ones never used, by name: the finish dialog offers the
 * first few before anything is typed.
 */
export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    const shops = await db.shop.findMany({
      where: { householdId: session.user.householdId },
      select: {
        id: true,
        name: true,
        trips: {
          select: { createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { name: 'asc' },
    });
    const lastUsed = (shop: (typeof shops)[number]) =>
      shop.trips[0]?.createdAt.getTime() ?? Number.NEGATIVE_INFINITY;
    return NextResponse.json(
      [...shops]
        .sort((a, b) => lastUsed(b) - lastUsed(a))
        .map(({ id, name }) => ({ id, name }))
    );
  } catch (error) {
    return handleShoppingError(error, 'fetching shops');
  }
}
