import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** Pins the migration that drops the old receipt-line link. */
const sql = readFileSync(
  'prisma/migrations/20261206120000_drop_purchase_line_list_item/migration.sql',
  'utf8'
);

it('refills a missing receipt link before dropping the old one', () => {
  expect(sql).toMatch(
    /UPDATE "ShoppingListItem"[\s\S]*SET "purchaseLineId"[\s\S]*"listItemId"[\s\S]*"purchaseLineId" IS NULL/
  );
  expect(sql).toMatch(/pl\."listItemId" = li\."id"/);
  expect(sql).toMatch(/li\."householdId" = pl\."householdId"/);
  expect(sql).toMatch(/li\."tripId" = pl\."tripId"/);
  expect(sql.indexOf('UPDATE')).toBeLessThan(sql.indexOf('DROP'));
});

it("drops the old link's foreign key, index and column", () => {
  expect(sql).toMatch(/DROP CONSTRAINT "PurchaseLine_listItemId_fkey"/);
  expect(sql).toMatch(/DROP INDEX "PurchaseLine_listItemId_key"/);
  expect(sql).toMatch(/ALTER TABLE "PurchaseLine" DROP COLUMN\s+"listItemId"/);
});

it('drops nothing else', () => {
  expect(sql.match(/\bDROP\b/g)).toHaveLength(3);
  expect(sql).not.toMatch(/ALTER COLUMN|RENAME/i);
  expect(sql).not.toMatch(/^\s*CREATE/m);
  expect(sql).not.toMatch(/lower\(/);
});

it('holds only SQL', () => {
  expect(sql.trimStart()).toMatch(/^(--|UPDATE|ALTER)/);
  expect(sql).not.toMatch(/yarn run|Environment variables loaded|Warnings/);
});
