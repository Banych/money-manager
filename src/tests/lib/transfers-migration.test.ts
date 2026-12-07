import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** The transfers migration only adds: old code keeps running on it. */
const file = 'prisma/migrations/20261208120000_transfers/migration.sql';
const sql = existsSync(file) ? readFileSync(file, 'utf8') : '';

it('creates the transfer table with one transfer per side', () => {
  expect(sql).toMatch(/CREATE TABLE "Transfer"/);
  expect(sql).toMatch(/CREATE UNIQUE INDEX "Transfer_outId_key"/);
  expect(sql).toMatch(/CREATE UNIQUE INDEX "Transfer_inId_key"/);
});

it('keeps a side a side when the other one is deleted', () => {
  expect(sql).toMatch(
    /"Transfer_outId_fkey" FOREIGN KEY \("outId"\) REFERENCES "Transaction"\("id"\) ON DELETE SET NULL/
  );
  expect(sql).toMatch(
    /"Transfer_inId_fkey" FOREIGN KEY \("inId"\) REFERENCES "Transaction"\("id"\) ON DELETE SET NULL/
  );
});

it('goes with its household and its recorder', () => {
  expect(sql).toMatch(
    /"Transfer_householdId_fkey" FOREIGN KEY \("householdId"\) REFERENCES "Household"\("id"\) ON DELETE CASCADE/
  );
  expect(sql).toMatch(
    /"Transfer_userId_fkey" FOREIGN KEY \("userId"\) REFERENCES "User"\("id"\) ON DELETE CASCADE/
  );
});

it('changes no existing table and drops nothing', () => {
  expect(sql).not.toBe('');
  for (const statement of sql.match(/ALTER TABLE "\w+"/g) ?? []) {
    expect(statement).toBe('ALTER TABLE "Transfer"');
  }
  expect(sql).not.toMatch(/\bDROP\b|ALTER COLUMN|RENAME/i);
});
