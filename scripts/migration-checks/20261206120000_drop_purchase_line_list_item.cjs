// Before and after checks for 20261206120000_drop_purchase_line_list_item, read-only, for the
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
     WHERE table_schema = current_schema()
       AND table_name = 'PurchaseLine' AND column_name = 'listItemId'`
  );
  const lines = await count(
    db,
    'SELECT count(*)::int AS n FROM "PurchaseLine"'
  );
  const linkedRows = await count(
    db,
    'SELECT count(*)::int AS n FROM "ShoppingListItem" WHERE "purchaseLineId" IS NOT NULL'
  );
  console.log('receipt lines:', lines);
  console.log('list rows linked to a line:', linkedRows);

  if (phase === 'before') {
    if (column !== 1) {
      console.error('PurchaseLine.listItemId is missing: already dropped?');
      return false;
    }
    const [link] = await db.$queryRawUnsafe(`SELECT
      count(*) FILTER (WHERE li."purchaseLineId" IS NULL
        AND li."householdId" = pl."householdId"
        AND li."tripId" = pl."tripId")::int AS unfilled,
      count(*) FILTER (WHERE li."purchaseLineId" IS NULL
        AND (li."householdId" <> pl."householdId"
          OR li."tripId" IS DISTINCT FROM pl."tripId"))::int AS skipped,
      count(*) FILTER (WHERE li."purchaseLineId" IS NOT NULL
        AND li."purchaseLineId" <> pl."id")::int AS conflicting
      FROM "PurchaseLine" pl JOIN "ShoppingListItem" li ON li."id" = pl."listItemId"`);
    console.log(
      'old links with no new link (the migration refills them):',
      link.unfilled
    );
    console.log(
      'old links whose row points at another line:',
      link.conflicting,
      '(expected 0)'
    );
    console.log(
      'old links the refill would skip (other household or trip; lost on drop):',
      link.skipped,
      '(expected 0)'
    );
    return link.conflicting === 0 && link.skipped === 0;
  }

  const index = await count(
    db,
    `SELECT count(*)::int AS n FROM pg_indexes
     WHERE schemaname = current_schema() AND indexname = 'PurchaseLine_listItemId_key'`
  );
  const oldKey = await count(
    db,
    `SELECT count(*)::int AS n FROM information_schema.table_constraints
     WHERE table_schema = current_schema()
       AND constraint_name = 'PurchaseLine_listItemId_fkey'`
  );
  const newKey = await count(
    db,
    `SELECT count(*)::int AS n FROM information_schema.table_constraints
     WHERE table_schema = current_schema()
       AND constraint_name = 'ShoppingListItem_purchaseLineId_fkey'`
  );
  console.log('old column:', column, '(expected 0)');
  console.log('old unique index:', index, '(expected 0)');
  console.log('old foreign key:', oldKey, '(expected 0)');
  console.log('row-to-line foreign key:', newKey, '(expected 1)');
  console.log('compare: lines unchanged; linked rows = before + refilled');
  return column === 0 && index === 0 && oldKey === 0 && newKey === 1;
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
