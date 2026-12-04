import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { getTripReceipt } from '@/lib/queries/shopping-trips';
import { handleShoppingError, unauthorized } from '@/lib/shopping/errors';
import { undoTrip } from '@/lib/shopping/trips';
import { NextRequest, NextResponse } from 'next/server';

/** A trip's receipt: shop, payment, lines with unit prices, totals. */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    const receipt = await getTripReceipt(session.user.householdId, id);
    if (!receipt) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }
    return NextResponse.json(receipt);
  } catch (error) {
    return handleShoppingError(error, 'fetching a receipt');
  }
}

/** Undoes a trip without prices (409 once a price is entered); 204. */
export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    await undoTrip(db, session.user.householdId, id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleShoppingError(error, 'undoing a trip');
  }
}
