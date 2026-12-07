import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { getRecipe, getRecipes } from '@/lib/queries/recipes';
import { createRecipe } from '@/lib/recipes/recipes';
import {
  handleShoppingError,
  invalidJson,
  readJsonBody,
  unauthorized,
} from '@/lib/shopping/errors';
import { recipeValidator } from '@/lib/validators/recipe.validator';
import { NextRequest, NextResponse } from 'next/server';

/** The household's recipes, by name. */
export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    return NextResponse.json(await getRecipes(session.user.householdId));
  } catch (error) {
    return handleShoppingError(error, 'listing recipes');
  }
}

/**
 * Saves a new recipe (recipes spec, flow 1) and answers it whole. The
 * household and author come from the session, never the body.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    const { id: userId, householdId } = session.user;
    const body = await readJsonBody(request);
    if (body === undefined) return invalidJson();
    const input = recipeValidator.parse(body);
    const id = await createRecipe(db, householdId, userId, input);
    const recipe = await getRecipe(householdId, id);
    // Deleted by the partner between the write and this read.
    if (!recipe) {
      return NextResponse.json({ error: 'Recipe not found' }, { status: 404 });
    }
    return NextResponse.json(recipe, { status: 201 });
  } catch (error) {
    return handleShoppingError(error, 'creating a recipe');
  }
}
