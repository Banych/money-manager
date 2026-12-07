-- CreateTable
CREATE TABLE "AccountCheck" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bankBalance" DECIMAL(14,2) NOT NULL,
    "appBalance" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL,

    CONSTRAINT "AccountCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccountCheck_accountId_checkedAt_idx" ON "AccountCheck"("accountId", "checkedAt");

-- AddForeignKey
ALTER TABLE "AccountCheck" ADD CONSTRAINT "AccountCheck_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountCheck" ADD CONSTRAINT "AccountCheck_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FinancialAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountCheck" ADD CONSTRAINT "AccountCheck_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
