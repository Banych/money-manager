import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** The balance check's migration only adds: old code keeps running on it. */
const sql = readFileSync(
  'prisma/migrations/20261207120000_account_checks/migration.sql',
  'utf8'
);

it('creates the check table with its index', () => {
  expect(sql).toMatch(/CREATE TABLE "AccountCheck"/);
  expect(sql).toMatch(/CREATE INDEX "AccountCheck_accountId_checkedAt_idx"/);
});

it("removes an account's checks with the account", () => {
  expect(sql).toMatch(
    /"AccountCheck_accountId_fkey" FOREIGN KEY \("accountId"\) REFERENCES "FinancialAccount"\("id"\) ON DELETE CASCADE/
  );
});

it('changes no existing table and drops nothing', () => {
  expect(sql).not.toMatch(
    /ALTER TABLE "(FinancialAccount|Transaction|User|Household)"/
  );
  expect(sql).not.toMatch(/\bDROP\b|ALTER COLUMN|RENAME/i);
});
