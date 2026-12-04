-- Receipt lines are read by household (the price pages, the purchases
-- export, the receipt's last-price query); the shopping spec's model asks
-- every household table to index householdId. Additive only.
CREATE INDEX "PurchaseLine_householdId_idx" ON "PurchaseLine"("householdId");
