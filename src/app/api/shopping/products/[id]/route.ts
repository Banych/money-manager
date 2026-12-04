import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  handleShoppingError,
  invalidJson,
  readJsonBody,
  unauthorized,
} from '@/lib/shopping/errors';
import { productTagsValidator } from '@/lib/validators/shopping.validator';
import { NextRequest, NextResponse } from 'next/server';

/** Replaces the tags of one of the household's products; 200 `{ tags }`. */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    const body = await readJsonBody(request);
    if (body === undefined) return invalidJson();
    const { tags } = productTagsValidator.parse(body);
    const { count } = await db.product.updateMany({
      where: { id, householdId: session.user.householdId },
      data: { tags },
    });
    if (count === 0) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }
    return NextResponse.json({ tags });
  } catch (error) {
    return handleShoppingError(error, 'saving product tags');
  }
}
