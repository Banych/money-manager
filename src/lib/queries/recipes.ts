import type { QuantityUnit } from '@/generated/prisma';
import { db } from '@/lib/db';

/** A recipe in the list of recipes. */
export interface RecipeSummaryJson {
  id: string;
  name: string;
  servings: number;
  ingredientCount: number;
}

/** One ingredient as the API sends it. */
export interface RecipeIngredientJson {
  id: string;
  kindId: string;
  kindName: string;
  categoryId: string | null;
  quantity: number | null;
  unit: QuantityUnit | null;
  note: string | null;
  position: number;
}

/** A whole recipe as the API sends it. */
export interface RecipeJson {
  id: string;
  name: string;
  servings: number;
  method: string | null;
  createdById: string;
  ingredients: RecipeIngredientJson[];
}

/** The household's recipes, by name. */
export async function getRecipes(
  householdId: string
): Promise<RecipeSummaryJson[]> {
  const rows = await db.recipe.findMany({
    where: { householdId },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      servings: true,
      _count: { select: { ingredients: true } },
    },
  });
  return rows.map(({ _count, ...row }) => ({
    ...row,
    ingredientCount: _count.ingredients,
  }));
}

/**
 * One of the household's recipes with its ingredients in order, or null.
 * A quantity is not money: it keeps its 3 decimals.
 */
export async function getRecipe(
  householdId: string,
  id: string
): Promise<RecipeJson | null> {
  const row = await db.recipe.findFirst({
    where: { id, householdId },
    include: {
      ingredients: {
        orderBy: { position: 'asc' },
        include: { kind: { select: { name: true, categoryId: true } } },
      },
    },
  });
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    servings: row.servings,
    method: row.method,
    createdById: row.createdById,
    ingredients: row.ingredients.map((item) => ({
      id: item.id,
      kindId: item.kindId,
      kindName: item.kind.name,
      categoryId: item.kind.categoryId,
      quantity: item.quantity === null ? null : item.quantity.toNumber(),
      unit: item.unit,
      note: item.note,
      position: item.position,
    })),
  };
}
