-- Recipes (docs/superpowers/specs/2026-12-04-recipes-design.md, slice 1):
-- two tables, two nullable columns on ShoppingListItem, indexes, and a
-- backfill. Additive only, so the code on master keeps running until the
-- deploy.

-- AlterTable
ALTER TABLE "ShoppingListItem" ADD COLUMN     "purchaseLineId" TEXT,
ADD COLUMN     "recipeId" TEXT;

-- CreateTable
CREATE TABLE "Recipe" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "servings" INTEGER NOT NULL,
    "method" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Recipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeIngredient" (
    "id" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "kindId" TEXT NOT NULL,
    "quantity" DECIMAL(12,3),
    "unit" "QuantityUnit",
    "note" TEXT,
    "position" INTEGER NOT NULL,

    CONSTRAINT "RecipeIngredient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Recipe_householdId_idx" ON "Recipe"("householdId");

-- CreateIndex
CREATE INDEX "RecipeIngredient_kindId_idx" ON "RecipeIngredient"("kindId");

-- CreateIndex
CREATE UNIQUE INDEX "RecipeIngredient_recipeId_kindId_key" ON "RecipeIngredient"("recipeId", "kindId");

-- CreateIndex
CREATE INDEX "ShoppingListItem_recipeId_idx" ON "ShoppingListItem"("recipeId");

-- CreateIndex
CREATE INDEX "ShoppingListItem_purchaseLineId_idx" ON "ShoppingListItem"("purchaseLineId");

-- AddForeignKey
ALTER TABLE "ShoppingListItem" ADD CONSTRAINT "ShoppingListItem_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingListItem" ADD CONSTRAINT "ShoppingListItem_purchaseLineId_fkey" FOREIGN KEY ("purchaseLineId") REFERENCES "PurchaseLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeIngredient" ADD CONSTRAINT "RecipeIngredient_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeIngredient" ADD CONSTRAINT "RecipeIngredient_kindId_fkey" FOREIGN KEY ("kindId") REFERENCES "ProductKind"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Recipe names are unique per household whatever their case. Prisma cannot
-- express an expression index, so it lives only here.
CREATE UNIQUE INDEX "Recipe_householdId_name_ci_key" ON "Recipe" ("householdId", lower("name"));

-- Every existing receipt line keeps its row: the link now runs from the row
-- to the line, so several rows can share one line.
UPDATE "ShoppingListItem" li
SET "purchaseLineId" = pl."id"
FROM "PurchaseLine" pl
WHERE pl."listItemId" = li."id";
