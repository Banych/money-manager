import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  handleShoppingError,
  invalidJson,
  readJsonBody,
  unauthorized,
} from '@/lib/shopping/errors';
import { kindCategoryValidator } from '@/lib/validators/shopping.validator';
import { NextRequest, NextResponse } from 'next/server';

/**
 * Sets the category of one of the household's kinds (`{ categoryId }`, null
 * for none): a kind made without one, on the list or the receipt, can get it
 * later. A category or kind outside the household is 404.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    const { householdId } = session.user;
    const body = await readJsonBody(request);
    if (body === undefined) return invalidJson();
    const { categoryId } = kindCategoryValidator.parse(body);
    if (categoryId !== null) {
      const category = await db.productCategory.findFirst({
        where: { id: categoryId, householdId },
        select: { id: true },
      });
      if (!category) {
        return NextResponse.json(
          { error: 'Category not found' },
          { status: 404 }
        );
      }
    }
    const { count } = await db.productKind.updateMany({
      where: { id, householdId },
      data: { categoryId },
    });
    if (count === 0) {
      return NextResponse.json({ error: 'Kind not found' }, { status: 404 });
    }
    return NextResponse.json({ categoryId });
  } catch (error) {
    return handleShoppingError(error, "saving a kind's category");
  }
}
