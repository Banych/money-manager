import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** Pins the parts of the shopping migration Prisma's schema cannot express. */
const sql = readFileSync(
  'prisma/migrations/20261204120000_shopping_list/migration.sql',
  'utf8'
);

it('makes names unique case-insensitively', () => {
  expect(sql).toMatch(
    /UNIQUE INDEX "ProductCategory_householdId_name_ci_key" ON "ProductCategory"\s*\("householdId", lower\("name"\)\)/
  );
  expect(sql).toMatch(/UNIQUE INDEX "ProductKind_householdId_name_ci_key"/);
  expect(sql).toMatch(/UNIQUE INDEX "Shop_householdId_name_ci_key"/);
  expect(sql).toMatch(
    /UNIQUE INDEX "Product_kind_brand_name_ci_key" ON "Product"\s*\("kindId", lower\(coalesce\("brand", ''\)\), lower\(coalesce\("name", ''\)\)\)/
  );
});

it('seeds the nine categories for every household', () => {
  for (const name of [
    'Fruit & veg',
    'Meat & fish',
    'Dairy & eggs',
    'Bakery',
    'Pantry',
    'Frozen',
    'Drinks',
    'Household',
    'Other',
  ]) {
    expect(sql).toContain(`'${name}'`);
  }
  expect(sql).toMatch(/INSERT INTO "ProductCategory"[\s\S]*FROM "Household"/);
});

it('only adds', () => {
  expect(sql).not.toMatch(/\bDROP\b|ALTER COLUMN|RENAME/i);
});

it("indexes receipt lines by household, as the spec's model asks", () => {
  const index = readFileSync(
    'prisma/migrations/20261204130000_purchase_line_household_index/migration.sql',
    'utf8'
  );
  expect(index).toMatch(
    /CREATE INDEX "PurchaseLine_householdId_idx" ON "PurchaseLine"\("householdId"\)/
  );
  expect(index).not.toMatch(/\bDROP\b|ALTER COLUMN|RENAME/i);
});

it('holds only SQL', () => {
  expect(sql.trimStart()).toMatch(/^(--|CREATE)/);
  expect(sql).not.toMatch(/yarn run|Environment variables loaded/);
});
