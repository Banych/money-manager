import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { handleShoppingError, unauthorized } from '@/lib/shopping/errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

const query = z.object({ kindId: z.string().min(1) });

/** The products of one of the household's kinds, by brand then name. */
export async function GET(request: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    const parsed = query.safeParse(
      Object.fromEntries(request.nextUrl.searchParams.entries())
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
    const products = await db.product.findMany({
      where: {
        householdId: session.user.householdId,
        kindId: parsed.data.kindId,
      },
      select: { id: true, brand: true, name: true, tags: true },
      orderBy: [{ brand: 'asc' }, { name: 'asc' }],
    });
    return NextResponse.json(products);
  } catch (error) {
    return handleShoppingError(error, 'fetching products');
  }
}
