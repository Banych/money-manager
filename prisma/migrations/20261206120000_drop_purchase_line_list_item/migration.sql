-- Refill
UPDATE "ShoppingListItem" li SET "purchaseLineId" = pl."id" FROM "PurchaseLine" pl WHERE pl."listItemId" = li."id" AND li."purchaseLineId" IS NULL AND li."householdId" = pl."householdId" AND li."tripId" = pl."tripId";

-- DropForeignKey
ALTER TABLE "PurchaseLine" DROP CONSTRAINT "PurchaseLine_listItemId_fkey";

-- DropIndex
DROP INDEX "PurchaseLine_listItemId_key";

-- AlterTable
ALTER TABLE "PurchaseLine" DROP COLUMN "listItemId";
