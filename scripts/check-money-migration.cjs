// Checks the household and decimal money migration (household spec,
// "Checking the migration"). Read-only: SELECTs only. Run from the repository
// root against the database in DATABASE_URL, before and after the migration
// (locally, add --env-file=.env after `node`: the script does not load .env):
//
//   node scripts/check-money-migration.cjs before [--users=1] > before.txt
//   node scripts/check-money-migration.cjs after > after.txt
//   diff <(sed -n '/^== row counts/,/^== end compared/p' before.txt) \
//        <(sed -n '/^== row counts/,/^== end compared/p' after.txt)
//
// The diffed block (row counts, per-account lines, mismatches) must be
// identical; the checks that run in one phase only come after it.
//
// Pass: equal row counts, no amounts below the cent before, identical
// per-account lines, no balance mismatches, and after the migration one
// household with no user or account outside it. Any failed expectation prints
// a FAIL line and exits 1. --users=N (before, on prod: 1) also fails unless
// there are exactly N User rows.
//
// Every value is compared as ROUND(x::numeric, 2) text, which reads the same
// on double precision (before) and on DECIMAL(14,2) (after).
const path = require('node:path');
const { PrismaClient } = require(
  path.join(__dirname, '..', 'src', 'generated', 'prisma')
);

const phase = process.argv[2];
if (phase !== 'before' && phase !== 'after') {
  console.error(
    'Usage: node scripts/check-money-migration.cjs before|after [--users=N]'
  );
  process.exit(2);
}
const usersArg = process.argv.find((arg) => arg.startsWith('--users='));
const expectedUsers = usersArg
  ? Number(usersArg.slice('--users='.length))
  : null;

const failures = [];
const fail = (message) => {
  failures.push(message);
  console.log(`FAIL: ${message}`);
};
const num = (value) => (typeof value === 'bigint' ? Number(value) : value);

const COUNTS = `SELECT
  (SELECT count(*) FROM "User") AS "User",
  (SELECT count(*) FROM "Account") AS "Account",
  (SELECT count(*) FROM "FinancialAccount") AS "FinancialAccount",
  (SELECT count(*) FROM "Session") AS "Session",
  (SELECT count(*) FROM "Transaction") AS "Transaction"`;

// Check 2: values the migration would move (digits below the cent).
const SUB_CENT = `
  SELECT 'Transaction.amount' AS "column", "id", "amount"::text AS "value"
    FROM "Transaction" WHERE "amount"::numeric <> ROUND("amount"::numeric, 2)
  UNION ALL
  SELECT 'FinancialAccount.balance', "id", "balance"::text
    FROM "FinancialAccount" WHERE "balance"::numeric <> ROUND("balance"::numeric, 2)
  UNION ALL
  SELECT 'FinancialAccount.openingBalance', "id", "openingBalance"::text
    FROM "FinancialAccount"
    WHERE "openingBalance"::numeric <> ROUND("openingBalance"::numeric, 2)
  ORDER BY 1, 2`;

// Check 3: one line per account, each amount rounded before it is summed.
const PER_ACCOUNT = `
  SELECT a."id",
    ROUND(a."balance"::numeric, 2)::text AS "balance",
    ROUND(a."openingBalance"::numeric, 2)::text AS "openingBalance",
    COALESCE(SUM(ROUND(t."amount"::numeric, 2))
      FILTER (WHERE t."type" = 'INCOME'), 0)::numeric(16, 2)::text AS "income",
    COALESCE(SUM(ROUND(t."amount"::numeric, 2))
      FILTER (WHERE t."type" = 'EXPENSE'), 0)::numeric(16, 2)::text AS "expense"
  FROM "FinancialAccount" a
  LEFT JOIN "Transaction" t ON t."accountId" = a."id"
  GROUP BY a."id", a."balance", a."openingBalance"
  ORDER BY a."id"`;

// Check 5, after only.
const HOUSEHOLD = `SELECT
  (SELECT count(*) FROM "Household") AS "households",
  (SELECT count(*) FROM "User" WHERE "householdId" IS NULL) AS "usersWithout",
  (SELECT count(*) FROM "FinancialAccount" WHERE "householdId" IS NULL)
    AS "accountsWithout"`;

async function main(db) {
  console.log(`== phase: ${phase}`);

  console.log('== row counts');
  const [counts] = await db.$queryRawUnsafe(COUNTS);
  for (const [table, count] of Object.entries(counts)) {
    console.log(`${table.padEnd(18)} ${num(count)}`);
  }
  if (expectedUsers !== null && num(counts.User) !== expectedUsers) {
    fail(`expected ${expectedUsers} User rows, found ${num(counts.User)}`);
  }

  console.log('== per account: id balance openingBalance income expense');
  const accounts = await db.$queryRawUnsafe(PER_ACCOUNT);
  for (const a of accounts) {
    console.log(
      `${a.id} ${a.balance} ${a.openingBalance} ${a.income} ${a.expense}`
    );
  }
  console.log('== end per account');

  console.log('== balance mismatches (expected none; reported, not fixed)');
  let mismatches = 0;
  for (const a of accounts) {
    const cents = (text) => Math.round(Number(text) * 100);
    const expected =
      cents(a.openingBalance) + cents(a.income) - cents(a.expense);
    if (cents(a.balance) !== expected) {
      mismatches += 1;
      console.log(`${a.id} balance ${a.balance}, expected ${expected / 100}`);
    }
  }
  if (mismatches) fail(`${mismatches} accounts do not add up`);
  console.log('== end compared');

  if (phase === 'before') {
    console.log('== below the cent (expected none)');
    const rows = await db.$queryRawUnsafe(SUB_CENT);
    for (const row of rows) console.log(`${row.column} ${row.id} ${row.value}`);
    if (rows.length) fail(`${rows.length} values have digits below the cent`);
  }

  if (phase === 'after') {
    console.log('== household');
    const [h] = await db.$queryRawUnsafe(HOUSEHOLD);
    console.log(`households         ${num(h.households)}`);
    console.log(`users without      ${num(h.usersWithout)}`);
    console.log(`accounts without   ${num(h.accountsWithout)}`);
    if (num(h.households) !== 1) fail('expected exactly one household');
    if (num(h.usersWithout) || num(h.accountsWithout)) {
      fail('a user or account has no household');
    }
  }

  console.log(
    failures.length ? `== ${failures.length} FAILED` : '== all passed'
  );
  if (failures.length) process.exitCode = 1;
}

const db = new PrismaClient();
main(db)
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
