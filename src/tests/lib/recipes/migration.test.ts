import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** Pins the parts of the recipes migration Prisma's schema cannot express. */
const sql = readFileSync(
  'prisma/migrations/20261205120000_recipes/migration.sql',
  'utf8'
);

it('makes recipe names unique case-insensitively', () => {
  expect(sql).toMatch(
    /UNIQUE INDEX "Recipe_householdId_name_ci_key" ON "Recipe"\s*\("householdId", lower\("name"\)\)/
  );
});

it('keeps one line per kind in a recipe', () => {
  expect(sql).toMatch(/UNIQUE INDEX "RecipeIngredient_recipeId_kindId_key"/);
});

it('links list rows to recipes and receipt lines, both SET NULL', () => {
  expect(sql).toMatch(
    /"ShoppingListItem_recipeId_fkey"[^;]*ON DELETE SET NULL/
  );
  expect(sql).toMatch(
    /"ShoppingListItem_purchaseLineId_fkey"[^;]*ON DELETE SET NULL/
  );
  expect(sql).toMatch(/"RecipeIngredient_recipeId_fkey"[^;]*ON DELETE CASCADE/);
});

it('backfills the receipt link from PurchaseLine.listItemId', () => {
  expect(sql).toMatch(
    /UPDATE "ShoppingListItem"[\s\S]*SET "purchaseLineId"[\s\S]*FROM "PurchaseLine"[\s\S]*"listItemId"/
  );
});

it('only adds', () => {
  expect(sql).not.toMatch(/\bDROP\b|ALTER COLUMN|RENAME/i);
});

it('holds only SQL', () => {
  expect(sql.trimStart()).toMatch(/^(--|CREATE)/);
  expect(sql).not.toMatch(/yarn run|Environment variables loaded/);
});
