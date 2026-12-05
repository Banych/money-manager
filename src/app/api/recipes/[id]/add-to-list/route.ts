import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { toShoppingListItemJson } from '@/lib/queries/shopping';
import { addRecipeToList } from '@/lib/recipes/add-to-list';
import {
  handleShoppingError,
  invalidJson,
  readJsonBody,
  unauthorized,
} from '@/lib/shopping/errors';
import { addRecipeToListValidator } from '@/lib/validators/recipe.validator';
import { NextRequest, NextResponse } from 'next/server';

type Context = { params: Promise<{ id: string }> };

/**
 * Puts a recipe's ticked ingredients on the shopping list (recipes spec,
 * flow 2) and answers them as list items: 201 when anything was added, 200
 * for a repeat of rows already added (same `clientId`s).
 */
export async function POST(request: NextRequest, context: Context) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    const { householdId, id: userId } = session.user;
    const body = await readJsonBody(request);
    if (body === undefined) return invalidJson();
    const input = addRecipeToListValidator.parse(body);
    const { rows, created } = await addRecipeToList(
      db,
      householdId,
      userId,
      id,
      input
    );
    return NextResponse.json(
      { items: rows.map(toShoppingListItemJson) },
      { status: created ? 201 : 200 }
    );
  } catch (error) {
    return handleShoppingError(error, 'adding a recipe to the list');
  }
}
