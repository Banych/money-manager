import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { getRecipe } from '@/lib/queries/recipes';
import { deleteRecipe, replaceRecipe } from '@/lib/recipes/recipes';
import {
  handleShoppingError,
  invalidJson,
  readJsonBody,
  unauthorized,
} from '@/lib/shopping/errors';
import { recipeValidator } from '@/lib/validators/recipe.validator';
import { NextRequest, NextResponse } from 'next/server';

type Context = { params: Promise<{ id: string }> };

const notFound = () =>
  NextResponse.json({ error: 'Recipe not found' }, { status: 404 });

/** One of the household's recipes with its ingredients; 404 for any other. */
export async function GET(_request: NextRequest, context: Context) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    const recipe = await getRecipe(session.user.householdId, id);
    return recipe ? NextResponse.json(recipe) : notFound();
  } catch (error) {
    return handleShoppingError(error, 'reading a recipe');
  }
}

/**
 * Replaces one of the household's recipes, ingredients and all (the form
 * sends the whole recipe), and answers it.
 */
export async function PUT(request: NextRequest, context: Context) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    const { householdId } = session.user;
    const body = await readJsonBody(request);
    if (body === undefined) return invalidJson();
    const input = recipeValidator.parse(body);
    await replaceRecipe(db, householdId, id, input);
    const recipe = await getRecipe(householdId, id);
    return recipe ? NextResponse.json(recipe) : notFound();
  } catch (error) {
    return handleShoppingError(error, 'saving a recipe');
  }
}

/**
 * Deletes one of the household's recipes. List rows added for it stay on
 * the list (recipes spec, data model).
 */
export async function DELETE(_request: NextRequest, context: Context) {
  const { id } = await context.params;
  try {
    const session = await getAuthSession();
    if (!session?.user) return unauthorized();
    await deleteRecipe(db, session.user.householdId, id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleShoppingError(error, 'deleting a recipe');
  }
}
