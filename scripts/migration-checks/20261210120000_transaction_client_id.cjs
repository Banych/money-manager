// Before and after checks for 20261210120000_transaction_client_id, read-only, for the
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
  const column = await count(
    db,
    `SELECT count(*)::int AS n FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = 'Transaction'
       AND column_name = 'clientId'`
  );
  if (phase === 'before') {
    if (column !== 0) {
      console.error('Transaction.clientId already exists: already applied?');
      return false;
    }
    console.log('Transaction.clientId: not there yet, as expected');
    return true;
  }
  if (column !== 1) {
    console.error('Transaction.clientId is missing');
    return false;
  }
  const [index] = await db.$queryRawUnsafe(
    `SELECT indexdef FROM pg_indexes
     WHERE schemaname = current_schema()
       AND indexname = 'Transaction_userId_clientId_key'`
  );
  console.log('index:', index ? index.indexdef : 'missing');
  // A unique index on the author and the id, in that order: the route's
  // resend lookup and its race guard both rest on it. Rows with an id may
  // exist once the new code runs, so they are not counted.
  return (
    index !== undefined &&
    /^CREATE UNIQUE INDEX /.test(index.indexdef) &&
    /\("userId", "clientId"\)/.test(index.indexdef)
  );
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
