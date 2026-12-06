// The trial's success test (docs/family-plan.md), read-only, for the
// database in DATABASE_URL:
//
//   node scripts/success-test.cjs --start 2026-12-09 --tz Europe/Berlin [--weeks 4]
//
// Against prod, run scripts/success-test.sh instead: it asks for the
// connection string without echoing it. For a dry run on nonprod:
// node --env-file=.env scripts/success-test.cjs … (a plain node run does not
// read .env). Prints entries per member per trial week and each account's
// balance next to the one its transactions give; writes nothing.
const path = require('node:path');
const { parseArgs } = require('node:util');
const { createJiti } = require('jiti');

const root = path.join(__dirname, '..');
const jiti = createJiti(__filename, { alias: { '@': path.join(root, 'src') } });

const usage =
  'Usage: node scripts/success-test.cjs --start YYYY-MM-DD --tz <IANA zone> [--weeks 4]';

async function main() {
  const { values } = parseArgs({
    options: {
      start: { type: 'string' },
      tz: { type: 'string' },
      weeks: { type: 'string', default: '4' },
    },
  });
  if (!values.start || !values.tz) throw new Error(usage);
  try {
    new Intl.DateTimeFormat('en', { timeZone: values.tz });
  } catch {
    throw new Error(`Unknown time zone: ${values.tz}`);
  }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');

  const { trialWeeks, readSuccessTest, formatSuccessTest } = await jiti.import(
    '@/lib/trial/success-test'
  );
  const weeks = trialWeeks(values.start, values.tz, Number(values.weeks));

  const { PrismaClient } = await jiti.import('@/generated/prisma');
  const db = new PrismaClient();
  try {
    // One read-only transaction: the report can never write, and under
    // REPEATABLE READ its reads share one snapshot, so a balance and the sums
    // it is checked against agree. Long limits for a slow link.
    const households = await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`;
        return readSuccessTest(tx, weeks);
      },
      { maxWait: 30_000, timeout: 120_000 }
    );
    console.log(formatSuccessTest(households, weeks, values.tz, new Date()));
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
