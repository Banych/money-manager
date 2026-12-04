import { Prisma } from '@/generated/prisma';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { internalError } from '@/lib/shopping/errors';
import {
  shoppingListItemInclude,
  toShoppingListItemJson,
} from '@/lib/queries/shopping';
import { tickListItemValidator } from '@/lib/validators/shopping.validator';
import { NextRequest, NextResponse } from 'next/server';
import { z, ZodError } from 'zod';

const alreadyBought = () =>
  NextResponse.json({ error: 'Already bought' }, { status: 409 });
const notFound = () =>
  NextResponse.json({ error: 'Item not found' }, { status: 404 });

/**
 * Ticks (`{ checked: true }`) or unticks an item on the list. A tick never
 * replaces the other partner's: ticking an item they ticked leaves theirs
 * and answers the item as it is. Unticking clears only your own tick. An
 * item a trip has taken is off the list: 409, also when the trip took it
 * between the check and the write, so a phone sending a late tick drops it
 * (shopping spec, "Working without signal"); one deleted meanwhile is 404.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { householdId, id: userId } = session.user;

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON in request body' },
        { status: 400 }
      );
    }
    const { checked } = tickListItemValidator.parse(body);

    const existing = await db.shoppingListItem.findFirst({
      where: { id, householdId },
      select: { tripId: true },
    });
    if (!existing) return notFound();
    if (existing.tripId) return alreadyBought();

    const write: Prisma.ShoppingListItemUpdateManyArgs = checked
      ? {
          where: { id, householdId, tripId: null, checkedAt: null },
          data: { checkedAt: new Date(), checkedById: userId },
        }
      : {
          where: { id, householdId, tripId: null, checkedById: userId },
          data: { checkedAt: null, checkedById: null },
        };
    await db.shoppingListItem.updateMany(write);

    const item = await db.shoppingListItem.findFirst({
      where: { id, householdId },
      include: shoppingListItemInclude,
    });
    if (!item) return notFound();
    if (item.tripId) return alreadyBought();

    return NextResponse.json(toShoppingListItemJson(item), { status: 200 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: 'Invalid data provided', details: z.flattenError(error) },
        { status: 400 }
      );
    }
    return internalError(error, 'ticking a shopping item');
  }
}

/** Removes an item from the list; an item a trip has taken stays (409). */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { householdId } = session.user;

    const existing = await db.shoppingListItem.findFirst({
      where: { id, householdId },
      select: { tripId: true },
    });
    if (!existing) return notFound();
    if (existing.tripId) return alreadyBought();

    const { count } = await db.shoppingListItem.deleteMany({
      where: { id, householdId, tripId: null },
    });
    if (count === 0) {
      // Between the check and the delete, a trip took it or it was deleted.
      const after = await db.shoppingListItem.findFirst({
        where: { id, householdId },
        select: { tripId: true },
      });
      return after ? alreadyBought() : notFound();
    }

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return internalError(error, 'deleting a shopping item');
  }
}
