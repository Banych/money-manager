// Seeds nonprod with the rows in src/lib/seed/seed-data.ts, for checks:
//
//   yarn seed:nonprod
//
// Safe to run again: it resets or tops up its own rows only. It writes
// only to the database in .env, and only when that string's fingerprint is
// a known nonprod one (src/lib/seed/guard.ts); an exported DATABASE_URL or
// DIRECT_URL that differs from .env's is refused. Run from the repository
// root.
const fs = require('node:fs');
const path = require('node:path');
const { createJiti } = require('jiti');

const root = path.join(__dirname, '..');
// Everything through jiti, the Prisma client too: one copy of its error
// classes, so the helpers' `instanceof` checks hold.
const jiti = createJiti(__filename, { alias: { '@': path.join(root, 'src') } });

async function main() {
  const { nonprodUrl } = await jiti.import('@/lib/seed/guard');
  const envPath = path.join(root, '.env');
  const envText = fs.existsSync(envPath)
    ? fs.readFileSync(envPath, 'utf8')
    : undefined;
  const datasourceUrl = nonprodUrl({ envText, env: process.env });

  const { PrismaClient } = await jiti.import('@/generated/prisma');
  const { seedNonprod } = await jiti.import('@/lib/seed/nonprod-seed');
  const client = new PrismaClient({ datasourceUrl });
  try {
    const report = await seedNonprod(client, new Date());
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await client.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
