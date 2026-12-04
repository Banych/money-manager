import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  handleShoppingError,
  invalidJson,
  readJsonBody,
  unauthorized,
} from '@/lib/shopping/errors';
import { addLine } from '@/lib/shopping/lines';
import { addLineValidator } from '@/lib/validators/shopping.validator';
import { NextRequest, NextResponse } from 'next/server';

/** Adds a receipt line for something that was not on the list: 201 `{ id }`. */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    const body = await readJsonBody(request);
    if (body === undefined) return invalidJson();
    const lineId = await addLine(
      db,
      session.user.householdId,
      id,
      addLineValidator.parse(body)
    );
    return NextResponse.json({ id: lineId }, { status: 201 });
  } catch (error) {
    return handleShoppingError(error, 'adding a receipt line');
  }
}
