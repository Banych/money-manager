import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  getShoppingList,
  shoppingListItemInclude,
  toShoppingListItemJson,
} from '@/lib/queries/shopping';
import {
  isUniqueViolation,
  ShoppingNotFoundError,
  internalError,
} from '@/lib/shopping/errors';
import { findOrCreateKind } from '@/lib/shopping/kinds';
import { findOrCreateProduct } from '@/lib/shopping/products';
import { createListItemValidator } from '@/lib/validators/shopping.validator';
import { NextResponse } from 'next/server';
import { z, ZodError } from 'zod';

/** The household's shopping list: the items no trip has taken. */
export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const list = await getShoppingList(session.user.householdId);
    return NextResponse.json(list, { status: 200 });
  } catch (error) {
    return internalError(error, 'fetching the shopping list');
  }
}

/**
 * Adds an item. A kind given by name is found or created; one given by id,
 * and a product, must be the household's. A typed brand or variant picks
 * the kind's product with that name, created when it is new. An item carrying a `clientId`
 * the household already has is answered with that item (200), so a phone
 * resending an offline add creates nothing twice.
 *
 * No interactive transaction here: a unique violation is recovered by
 * reading again, which an aborted transaction would refuse (see
 * `isUniqueViolation`). A kind created for an item whose create then fails
 * stays, which is harmless.
 */
export async function POST(request: Request) {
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
    const item = createListItemValidator.parse(body);

    const findByClientId = (clientId: string) =>
      db.shoppingListItem.findFirst({
        where: { householdId, clientId },
        include: shoppingListItemInclude,
      });

    if (item.clientId !== undefined) {
      const stored = await findByClientId(item.clientId);
      if (stored) {
        return NextResponse.json(toShoppingListItemJson(stored), {
          status: 200,
        });
      }
    }

    let kindId: string;
    if (item.kindName !== undefined) {
      kindId = (
        await findOrCreateKind(db, householdId, item.kindName, item.categoryId)
      ).id;
    } else {
      const kind = await db.productKind.findFirst({
        where: { id: item.kindId, householdId },
        select: { id: true },
      });
      if (!kind) {
        return NextResponse.json({ error: 'Kind not found' }, { status: 404 });
      }
      kindId = kind.id;
    }

    let productId = item.productId;
    if (item.brand || item.name) {
      productId = (
        await findOrCreateProduct(db, householdId, kindId, {
          brand: item.brand ?? null,
          name: item.name ?? null,
        })
      ).id;
    } else if (item.productId !== undefined) {
      const product = await db.product.findFirst({
        where: { id: item.productId, householdId },
        select: { kindId: true },
      });
      if (!product) {
        return NextResponse.json(
          { error: 'Product not found' },
          { status: 404 }
        );
      }
      if (product.kindId !== kindId) {
        return NextResponse.json(
          { error: 'Product is not of this kind' },
          { status: 400 }
        );
      }
    }

    try {
      const created = await db.shoppingListItem.create({
        data: {
          householdId,
          addedById: userId,
          kindId,
          productId,
          quantity: item.quantity,
          unit: item.unit,
          note: item.note,
          clientId: item.clientId,
        },
        include: shoppingListItemInclude,
      });
      return NextResponse.json(toShoppingListItemJson(created), {
        status: 201,
      });
    } catch (error) {
      // A concurrent resend of the same offline add won the create.
      if (!isUniqueViolation(error) || item.clientId === undefined) throw error;
      const stored = await findByClientId(item.clientId);
      if (!stored) throw error;
      return NextResponse.json(toShoppingListItemJson(stored), { status: 200 });
    }
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: 'Invalid data provided', details: z.flattenError(error) },
        { status: 400 }
      );
    }
    if (error instanceof ShoppingNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    return internalError(error, 'adding a shopping item');
  }
}
