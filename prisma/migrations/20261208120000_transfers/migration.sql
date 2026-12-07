-- CreateTable
CREATE TABLE "Transfer" (
    "id" TEXT NOT NULL,
    "householdId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "outId" TEXT,
    "inId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Transfer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Transfer_outId_key" ON "Transfer"("outId");

-- CreateIndex
CREATE UNIQUE INDEX "Transfer_inId_key" ON "Transfer"("inId");

-- CreateIndex
CREATE INDEX "Transfer_householdId_idx" ON "Transfer"("householdId");

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_outId_fkey" FOREIGN KEY ("outId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_inId_fkey" FOREIGN KEY ("inId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
