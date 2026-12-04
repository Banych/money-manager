-- Shopping list, receipts and price history (shopping spec,
-- docs/superpowers/specs/2026-12-04-shopping-list-and-prices-design.md,
-- "Data model"). Generated with `prisma migrate diff` between the schema
-- files before and after, then completed by hand below. Additive only: new
-- tables, an enum and indexes; no existing column changes, so the code on
-- master keeps working before and after.

-- CreateEnum
CREATE TYPE "QuantityUnit" AS ENUM ('G', 'KG', 'ML', 'L', 'PCS');

-- CreateTable
CREATE TABLE "ProductCategory" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProductCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductKind" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "categoryId" TEXT,

    CONSTRAINT "ProductKind_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "kindId" TEXT NOT NULL,
    "brand" TEXT,
    "name" TEXT,
    "tags" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Shop" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Shop_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShoppingListItem" (
    "id" TEXT NOT NULL,
    "clientId" TEXT,
    "householdId" TEXT NOT NULL,
    "kindId" TEXT NOT NULL,
    "productId" TEXT,
    "quantity" DECIMAL(12,3),
    "unit" "QuantityUnit",
    "note" TEXT,
    "addedById" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3),
    "checkedById" TEXT,
    "tripId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShoppingListItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShoppingTrip" (
    "id" TEXT NOT NULL,
    "clientId" TEXT,
    "householdId" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "transactionId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShoppingTrip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseLine" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "listItemId" TEXT,
    "quantity" DECIMAL(12,3),
    "unit" "QuantityUnit",
    "price" DECIMAL(14,2),

    CONSTRAINT "PurchaseLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductCategory_householdId_idx" ON "ProductCategory"("householdId");

-- CreateIndex
CREATE INDEX "ProductKind_householdId_idx" ON "ProductKind"("householdId");

-- CreateIndex
CREATE INDEX "Product_householdId_idx" ON "Product"("householdId");

-- CreateIndex
CREATE INDEX "Product_kindId_idx" ON "Product"("kindId");

-- CreateIndex
CREATE INDEX "Shop_householdId_idx" ON "Shop"("householdId");

-- CreateIndex
CREATE INDEX "ShoppingListItem_householdId_tripId_idx" ON "ShoppingListItem"("householdId", "tripId");

-- CreateIndex
CREATE UNIQUE INDEX "ShoppingListItem_householdId_clientId_key" ON "ShoppingListItem"("householdId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ShoppingTrip_transactionId_key" ON "ShoppingTrip"("transactionId");

-- CreateIndex
CREATE INDEX "ShoppingTrip_householdId_idx" ON "ShoppingTrip"("householdId");

-- CreateIndex
CREATE UNIQUE INDEX "ShoppingTrip_householdId_clientId_key" ON "ShoppingTrip"("householdId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseLine_listItemId_key" ON "PurchaseLine"("listItemId");

-- CreateIndex
CREATE INDEX "PurchaseLine_productId_idx" ON "PurchaseLine"("productId");

-- CreateIndex
CREATE INDEX "PurchaseLine_tripId_idx" ON "PurchaseLine"("tripId");

-- AddForeignKey
ALTER TABLE "ProductCategory" ADD CONSTRAINT "ProductCategory_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductKind" ADD CONSTRAINT "ProductKind_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductKind" ADD CONSTRAINT "ProductKind_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ProductCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_kindId_fkey" FOREIGN KEY ("kindId") REFERENCES "ProductKind"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shop" ADD CONSTRAINT "Shop_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingListItem" ADD CONSTRAINT "ShoppingListItem_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingListItem" ADD CONSTRAINT "ShoppingListItem_kindId_fkey" FOREIGN KEY ("kindId") REFERENCES "ProductKind"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingListItem" ADD CONSTRAINT "ShoppingListItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingListItem" ADD CONSTRAINT "ShoppingListItem_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingListItem" ADD CONSTRAINT "ShoppingListItem_checkedById_fkey" FOREIGN KEY ("checkedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingListItem" ADD CONSTRAINT "ShoppingListItem_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "ShoppingTrip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingTrip" ADD CONSTRAINT "ShoppingTrip_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingTrip" ADD CONSTRAINT "ShoppingTrip_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingTrip" ADD CONSTRAINT "ShoppingTrip_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingTrip" ADD CONSTRAINT "ShoppingTrip_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseLine" ADD CONSTRAINT "PurchaseLine_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseLine" ADD CONSTRAINT "PurchaseLine_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "ShoppingTrip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseLine" ADD CONSTRAINT "PurchaseLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseLine" ADD CONSTRAINT "PurchaseLine_listItemId_fkey" FOREIGN KEY ("listItemId") REFERENCES "ShoppingListItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written: case-insensitive name uniqueness, which Prisma's schema
-- cannot express (an index on lower(name)). The app trims names and
-- collapses their whitespace before a write; these indexes catch the case.
-- A product's brand and name may both be null (the kind's "unspecified"
-- product), so coalesce makes that one row unique per kind too.
CREATE UNIQUE INDEX "ProductCategory_householdId_name_ci_key" ON "ProductCategory" ("householdId", lower("name"));
CREATE UNIQUE INDEX "ProductKind_householdId_name_ci_key" ON "ProductKind" ("householdId", lower("name"));
CREATE UNIQUE INDEX "Shop_householdId_name_ci_key" ON "Shop" ("householdId", lower("name"));
CREATE UNIQUE INDEX "Product_kind_brand_name_ci_key" ON "Product" ("kindId", lower(coalesce("brand", '')), lower(coalesce("name", '')));

-- Hand-written: the starter categories, in list order, for every household.
INSERT INTO "ProductCategory" ("id", "householdId", "name", "sortOrder")
SELECT gen_random_uuid()::text, h."id", c.name, c.ord
FROM "Household" h
CROSS JOIN (VALUES ('Fruit & veg', 0), ('Meat & fish', 1), ('Dairy & eggs', 2), ('Bakery', 3),
  ('Pantry', 4), ('Frozen', 5), ('Drinks', 6), ('Household', 7), ('Other', 8)) AS c(name, ord);
