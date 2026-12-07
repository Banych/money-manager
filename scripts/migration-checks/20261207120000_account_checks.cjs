// Before and after checks for 20261207120000_account_checks, read-only, for the
// database in DATABASE_URL. scripts/migrate-prod.sh runs it by its name with
// "before" and "after"; exits 1 when a check fails.
const path = require('node:path');
const { PrismaClient } = require(
  path.join(__dirname, '..', '..', 'src', 'generated', 'prisma')
);

const phase = process.argv[2];
if (phase !== 'before' && phase !== 'after') {
  console.error(
    `Usage: node ${path.relative(process.cwd(), __filename)} before|after`
  );
  process.exit(2);
}

const db = new PrismaClient();

async function main() {
  // Every query below runs in one read-only transaction: a check can never
  // write, whatever it is given.
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    return checks(tx);
  });
}

async function count(db, sql) {
  const [row] = await db.$queryRawUnsafe(sql);
  return row.n;
}

async function checks(db) {
  const table = await count(
    db,
    `SELECT count(*)::int AS n FROM information_schema.tables
     WHERE table_schema = current_schema() AND table_name = 'AccountCheck'`
  );
  if (phase === 'before') {
    if (table !== 0) {
      console.error('AccountCheck already exists: already applied?');
      return false;
    }
    console.log('AccountCheck: not there yet, as expected');
    return true;
  }
  if (table !== 1) {
    console.error('AccountCheck is missing');
    return false;
  }
  const rows = await count(db, 'SELECT count(*)::int AS n FROM "AccountCheck"');
  const keys = await count(
    db,
    `SELECT count(*)::int AS n FROM information_schema.table_constraints
     WHERE table_schema = current_schema() AND table_name = 'AccountCheck'
       AND constraint_type = 'FOREIGN KEY'`
  );
  const index = await count(
    db,
    `SELECT count(*)::int AS n FROM pg_indexes
     WHERE schemaname = current_schema()
       AND indexname = 'AccountCheck_accountId_checkedAt_idx'`
  );
  console.log('checks:', rows, 'foreign keys:', keys, 'index:', index);
  // Rows may exist once the app has been used; right after the deploy the
  // old code cannot have written any.
  return keys === 3 && index === 1;
}

main()
  .then((ok) => {
    if (!ok) {
      console.error('Check failed.');
      process.exitCode = 1;
    }
  })
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
