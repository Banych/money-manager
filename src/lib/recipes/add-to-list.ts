import { Prisma, type PrismaClient } from '@/generated/prisma';
import {
  shoppingListItemInclude,
  type ShoppingListItemRow,
} from '@/lib/queries/shopping';
import {
  isUniqueViolation,
  ShoppingNotFoundError,
} from '@/lib/shopping/errors';
import type { AddRecipeToListInput } from '@/lib/validators/recipe.validator';

const recipeNotFound = () => new ShoppingNotFoundError('Recipe not found');

/** A foreign key failed: here, the recipe was deleted before the insert. */
const isForeignKeyViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2003';

/**
 * Puts a recipe's ticked ingredients on the household's list (recipes spec,
 * flow 2): one row each, with the recipe, the kind and the amount as sent,
 * added by `userId`. Rows whose `clientId` the household already has are
 * not added again, so a repeat answers what is stored (`created: false`).
 *
 * The missing rows go in with one `createMany`, one statement and so all
 * or nothing, on the client itself rather than in `$transaction`: a
 * concurrent repeat makes it fail on the `clientId` index, and the re-read
 * that answers it needs a connection Postgres has not aborted.
 */
export async function addRecipeToList(
  client: PrismaClient,
  householdId: string,
  userId: string,
  recipeId: string,
  input: AddRecipeToListInput
): Promise<{ rows: ShoppingListItemRow[]; created: boolean }> {
  const recipe = await client.recipe.findFirst({
    where: { id: recipeId, householdId },
    select: { id: true },
  });
  if (!recipe) throw recipeNotFound();

  const kindIds = input.items.map((item) => item.kindId);
  const kinds = await client.productKind.findMany({
    where: { id: { in: kindIds }, householdId },
    select: { id: true },
  });
  if (kinds.length !== kindIds.length) {
    throw new ShoppingNotFoundError('Kind not found');
  }

  const clientIds = input.items.map((item) => item.clientId);
  const readStored = async () => {
    const rows = await client.shoppingListItem.findMany({
      where: { householdId, clientId: { in: clientIds } },
      include: shoppingListItemInclude,
    });
    const byClientId = new Map(rows.map((row) => [row.clientId, row]));
    return clientIds.flatMap((id) => byClientId.get(id) ?? []);
  };

  const stored = await readStored();
  if (stored.length === clientIds.length) {
    return { rows: stored, created: false };
  }
  const storedIds = new Set(stored.map((row) => row.clientId));

  try {
    await client.shoppingListItem.createMany({
      data: input.items
        .filter((item) => !storedIds.has(item.clientId))
        .map((item) => ({
          householdId,
          addedById: userId,
          recipeId,
          kindId: item.kindId,
          quantity: item.quantity ?? null,
          unit: item.unit ?? null,
          clientId: item.clientId,
        })),
    });
  } catch (error) {
    if (isForeignKeyViolation(error)) throw recipeNotFound();
    if (!isUniqueViolation(error)) throw error;
    // A concurrent repeat of the same request won the insert.
    const after = await readStored();
    if (after.length !== clientIds.length) throw error;
    return { rows: after, created: false };
  }
  return { rows: await readStored(), created: true };
}
