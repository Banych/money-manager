import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  handleShoppingError,
  invalidJson,
  readJsonBody,
  unauthorized,
} from '@/lib/shopping/errors';
import { deleteLine, updateLine } from '@/lib/shopping/lines';
import { updateLineValidator } from '@/lib/validators/shopping.validator';
import { NextRequest, NextResponse } from 'next/server';

/** Saves one receipt line: product, quantity and unit, price; 204. */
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
    await updateLine(
      db,
      session.user.householdId,
      id,
      updateLineValidator.parse(body)
    );
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleShoppingError(error, 'saving a receipt line');
  }
}

/** Removes a receipt line; 204. */
export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    await deleteLine(db, session.user.householdId, id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleShoppingError(error, 'deleting a receipt line');
  }
}
