// Before and after checks for 20261208120000_transfers, read-only, for the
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
     WHERE table_schema = current_schema() AND table_name = 'Transfer'`
  );
  if (phase === 'before') {
    if (table !== 0) {
      console.error('Transfer already exists: already applied?');
      return false;
    }
    console.log('Transfer: not there yet, as expected');
    return true;
  }
  if (table !== 1) {
    console.error('Transfer is missing');
    return false;
  }
  const rows = await count(db, 'SELECT count(*)::int AS n FROM "Transfer"');
  const unique = await count(
    db,
    `SELECT count(*)::int AS n FROM pg_indexes
     WHERE schemaname = current_schema()
       AND indexname IN ('Transfer_outId_key', 'Transfer_inId_key')
       AND indexdef LIKE 'CREATE UNIQUE INDEX%'`
  );
  // Each foreign key with the delete rule the spec needs: a side's key goes
  // null when its entry is deleted, the transfer goes with its household
  // and its recorder.
  const keys = await db.$queryRawUnsafe(
    `SELECT tc.constraint_name AS name, rc.delete_rule AS rule
     FROM information_schema.table_constraints tc
     JOIN information_schema.referential_constraints rc
       ON rc.constraint_name = tc.constraint_name
      AND rc.constraint_schema = tc.constraint_schema
     WHERE tc.table_schema = current_schema() AND tc.table_name = 'Transfer'
       AND tc.constraint_type = 'FOREIGN KEY'`
  );
  const expected = {
    Transfer_outId_fkey: 'SET NULL',
    Transfer_inId_fkey: 'SET NULL',
    Transfer_householdId_fkey: 'CASCADE',
    Transfer_userId_fkey: 'CASCADE',
  };
  const rules = Object.fromEntries(keys.map((k) => [k.name, k.rule]));
  const keysOk =
    keys.length === 4 &&
    Object.entries(expected).every(([name, rule]) => rules[name] === rule);
  console.log(
    'transfers:',
    rows,
    'unique indexes:',
    unique,
    'foreign keys:',
    rules
  );
  // Rows may exist once the app has been used; right after the deploy the
  // old code cannot have written any.
  return unique === 2 && keysOk;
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
