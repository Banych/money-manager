-- Shared household and decimal money (household spec,
-- docs/superpowers/specs/2026-12-01-household-and-decimal-money-design.md,
-- "Migration"). Generated with `prisma migrate diff` between the two schema
-- files, then reordered and completed by hand. Every step keeps the old code
-- working: the new columns are nullable, and the old code reads
-- openingBalance through Number() (rollout step 0).

-- 1. The household, first: the account column's default below names it, and
--    ADD COLUMN ... DEFAULT fills every existing row with that id at once, so
--    the row must exist before the foreign keys are added.
CREATE TABLE "Household" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Household_pkey" PRIMARY KEY ("id")
);

-- A literal id, so nonprod and prod get the same one.
INSERT INTO "Household" ("id", "name") VALUES ('cu2agxpbni9x778g1knpdjepm', 'Home');

-- 2. The new columns. Every existing user and account joins the household;
--    accounts the old code creates until the merge join through the default,
--    which a later PR drops (rollout step 7).
ALTER TABLE "User" ADD COLUMN "householdId" TEXT;
ALTER TABLE "FinancialAccount" ADD COLUMN "householdId" TEXT DEFAULT 'cu2agxpbni9x778g1knpdjepm';

UPDATE "User" SET "householdId" = 'cu2agxpbni9x778g1knpdjepm';
UPDATE "FinancialAccount" SET "householdId" = 'cu2agxpbni9x778g1knpdjepm';

CREATE INDEX "FinancialAccount_householdId_idx" ON "FinancialAccount"("householdId");

ALTER TABLE "User" ADD CONSTRAINT "User_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FinancialAccount" ADD CONSTRAINT "FinancialAccount_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 3. Money to DECIMAL(14,2), rounded explicitly: the type would round on
--    assignment anyway, but the checks script compares against this same
--    expression (scripts/check-money-migration.cjs).
ALTER TABLE "FinancialAccount"
  ALTER COLUMN "balance" SET DATA TYPE DECIMAL(14,2) USING ROUND("balance"::numeric, 2),
  ALTER COLUMN "openingBalance" SET DATA TYPE DECIMAL(14,2) USING ROUND("openingBalance"::numeric, 2);

ALTER TABLE "Transaction"
  ALTER COLUMN "amount" SET DATA TYPE DECIMAL(14,2) USING ROUND("amount"::numeric, 2);
