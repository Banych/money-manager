import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { internalError } from '@/lib/shopping/errors';
import { escapeLikePattern } from '@/lib/shopping/names';
import { kindSearchValidator } from '@/lib/validators/shopping.validator';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

/** Up to 10 of the household's kinds whose name starts with `q`, any case. */
export async function GET(request: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const parsed = kindSearchValidator.safeParse(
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

    const kinds = await db.productKind.findMany({
      where: {
        householdId: session.user.householdId,
        name: {
          startsWith: escapeLikePattern(parsed.data.q),
          mode: 'insensitive',
        },
      },
      select: { id: true, name: true, categoryId: true },
      orderBy: { name: 'asc' },
      take: 10,
    });
    return NextResponse.json(kinds, { status: 200 });
  } catch (error) {
    return internalError(error, 'suggesting product kinds');
  }
}
