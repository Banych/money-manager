import type { PrismaClient } from '@/generated/prisma';
import {
  isUniqueViolation,
  ShoppingConflictError,
  ShoppingInvalidError,
  ShoppingNotFoundError,
} from '@/lib/shopping/errors';
import { findOrCreateKind } from '@/lib/shopping/kinds';
import { escapeLikePattern } from '@/lib/shopping/names';
import type {
  RecipeIngredientInput,
  RecipeInput,
} from '@/lib/validators/recipe.validator';

/** The client the recipe writes run on: `db`, or a test's fake. */
export type RecipeClient = PrismaClient;

const nameTaken = () =>
  new ShoppingConflictError('A recipe with this name already exists');
const recipeNotFound = () => new ShoppingNotFoundError('Recipe not found');

/**
 * Refuses a name another of the household's recipes has, compared as the
 * `lower(name)` index does. A race past this check still fails on the index,
 * which `writeInTransaction` turns into the same conflict.
 */
async function assertNameFree(
  client: RecipeClient,
  householdId: string,
  name: string,
  exceptId?: string
) {
  const clash = await client.recipe.findFirst({
    where: {
      householdId,
      name: { equals: escapeLikePattern(name), mode: 'insensitive' },
      ...(exceptId === undefined ? {} : { id: { not: exceptId } }),
    },
    select: { id: true },
  });
  if (clash) throw nameTaken();
}

/**
 * The kind id of each ingredient, in order: ids are checked against the
 * household (404 for any other), names found or created. Runs on the client
 * itself, never in a transaction: `findOrCreateKind` re-reads after a unique
 * violation, which an aborted transaction would refuse.
 */
async function resolveKindIds(
  client: RecipeClient,
  householdId: string,
  ingredients: RecipeIngredientInput[]
): Promise<string[]> {
  const ids = [...new Set(ingredients.flatMap((item) => item.kindId ?? []))];
  if (ids.length > 0) {
    const found = await client.productKind.findMany({
      where: { id: { in: ids }, householdId },
      select: { id: true },
    });
    if (found.length !== ids.length) {
      throw new ShoppingNotFoundError('Kind not found');
    }
  }
  const resolved: string[] = [];
  for (const item of ingredients) {
    resolved.push(
      item.kindId ??
        (
          await findOrCreateKind(
            client,
            householdId,
            item.kindName as string,
            item.categoryId
          )
        ).id
    );
  }
  if (new Set(resolved).size !== resolved.length) {
    throw new ShoppingInvalidError('Each kind can appear once in a recipe');
  }
  return resolved;
}

const ingredientRows = (
  recipeId: string,
  ingredients: RecipeIngredientInput[],
  kindIds: string[]
) =>
  ingredients.map((item, position) => ({
    recipeId,
    kindId: kindIds[position],
    quantity: item.quantity ?? null,
    unit: item.unit ?? null,
    note: item.note ?? null,
    position,
  }));

/**
 * Runs the writes in one transaction. A unique violation ends it (Postgres
 * refuses everything after one), so it is answered only once the
 * transaction has failed: the name index's race is a 409.
 */
async function writeInTransaction<T>(
  client: RecipeClient,
  write: (
    tx: Parameters<Parameters<RecipeClient['$transaction']>[0]>[0]
  ) => Promise<T>
): Promise<T> {
  try {
    return await client.$transaction(write);
  } catch (error) {
    if (isUniqueViolation(error)) throw nameTaken();
    throw error;
  }
}

/** Saves a new recipe for the household; returns its id. */
export async function createRecipe(
  client: RecipeClient,
  householdId: string,
  userId: string,
  input: RecipeInput
): Promise<string> {
  await assertNameFree(client, householdId, input.name);
  const kindIds = await resolveKindIds(client, householdId, input.ingredients);
  return writeInTransaction(client, async (tx) => {
    const { id } = await tx.recipe.create({
      data: {
        householdId,
        createdById: userId,
        name: input.name,
        servings: input.servings,
        method: input.method,
      },
      select: { id: true },
    });
    await tx.recipeIngredient.createMany({
      data: ingredientRows(id, input.ingredients, kindIds),
    });
    return id;
  });
}

/**
 * Replaces one of the household's recipes with `input`, ingredients and all
 * (the form sends the whole recipe). 404 for any other recipe, with its
 * ingredients untouched.
 */
export async function replaceRecipe(
  client: RecipeClient,
  householdId: string,
  id: string,
  input: RecipeInput
): Promise<void> {
  await assertNameFree(client, householdId, input.name, id);
  const kindIds = await resolveKindIds(client, householdId, input.ingredients);
  await writeInTransaction(client, async (tx) => {
    const { count } = await tx.recipe.updateMany({
      where: { id, householdId },
      data: {
        name: input.name,
        servings: input.servings,
        method: input.method,
      },
    });
    if (count === 0) throw recipeNotFound();
    await tx.recipeIngredient.deleteMany({ where: { recipeId: id } });
    await tx.recipeIngredient.createMany({
      data: ingredientRows(id, input.ingredients, kindIds),
    });
  });
}

/**
 * Deletes one of the household's recipes. Its ingredients go with it; list
 * rows added for it stay, their link cleared by the foreign key.
 */
export async function deleteRecipe(
  client: RecipeClient,
  householdId: string,
  id: string
): Promise<void> {
  const { count } = await client.recipe.deleteMany({
    where: { id, householdId },
  });
  if (count === 0) throw recipeNotFound();
}
