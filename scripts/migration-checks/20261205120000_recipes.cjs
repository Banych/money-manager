// Before and after checks for the recipes migration (20261205120000_recipes),
// read-only, for the database in DATABASE_URL. scripts/migrate-prod.sh runs it
// by its name with "before" and "after"; exits 1 when an "after" check fails.
// Valid only before 20261206120000_drop_purchase_line_list_item, which drops the
// PurchaseLine.listItemId column these checks read.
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

async function checks(db) {
  const [lines] = await db.$queryRawUnsafe(
    'SELECT count(*)::int AS n FROM "PurchaseLine" WHERE "listItemId" IS NOT NULL'
  );
  console.log('receipt lines with a list item:', lines.n);
  if (phase === 'before') return true;

  const [link] = await db.$queryRawUnsafe(`SELECT
    count(*) FILTER (WHERE li."purchaseLineId" = pl."id")::int AS linked,
    count(*) FILTER (WHERE li."purchaseLineId" IS DISTINCT FROM pl."id")::int AS mismatched
    FROM "PurchaseLine" pl JOIN "ShoppingListItem" li ON li."id" = pl."listItemId"`);
  const [index] = await db.$queryRawUnsafe(
    `SELECT count(*)::int AS n FROM pg_indexes WHERE indexname = 'Recipe_householdId_name_ci_key'`
  );
  const [recipes] = await db.$queryRawUnsafe(
    'SELECT count(*)::int AS n FROM "Recipe"'
  );
  console.log('linked to their line:', link.linked);
  console.log('not linked:', link.mismatched, '(expected 0)');
  console.log('case-insensitive name index:', index.n, '(expected 1)');
  console.log('recipes:', recipes.n);
  return link.mismatched === 0 && index.n === 1;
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
