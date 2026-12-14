// Builds the e2e suite's local database and seeds it:
//
//   yarn e2e:local-db            # create what is missing, migrate, seed
//   yarn e2e:local-db --reset    # drop the database first
//
// Then `yarn build` and `yarn test:e2e:local`. Spec:
// docs/superpowers/specs/2026-12-14-e2e-local-database-design.md.
//
// It writes .env.e2e-local (git-ignored) on first run, with a random
// password and NEXTAUTH_SECRET, and never overwrites it. It refuses any
// string in that file that is not on this machine (localDatabaseUrl() in
// src/lib/seed/guard.ts), before anything is created or written. As root
// (a Claude Code cloud session) it runs `service postgresql start`, waits until the
// server answers a query, and
// creates the role and database through the local socket as the postgres
// user; elsewhere it expects them to exist and prints the SQL if they do
// not. It never calls sudo. Run from the repository root.
const { spawnSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { createJiti } = require('jiti');

const root = path.join(__dirname, '..');
const jiti = createJiti(__filename, { alias: { '@': path.join(root, 'src') } });

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  return result.status;
}

/**
 * Waits up to 30 s for the cluster to answer a query on `port`, as the
 * postgres user over the local socket; throws if it never does.
 */
function waitForServer(port) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const probe = spawnSync(
      'runuser',
      [
        '-u',
        'postgres',
        '--',
        'psql',
        '-p',
        port,
        '-d',
        'postgres',
        '-Atqc',
        'SELECT 1',
      ],
      { encoding: 'utf8' }
    );
    if (probe.status === 0 && probe.stdout.trim() === '1') return;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
  }
  throw new Error(`PostgreSQL did not answer on port ${port} within 30 s`);
}

async function main() {
  const reset = process.argv.includes('--reset');
  const { localDatabaseUrl, readEnvValue } =
    await jiti.import('@/lib/seed/guard');
  const local = await jiti.import('@/lib/seed/local-db');

  const envPath = path.join(root, local.LOCAL_ENV_FILE);
  if (!fs.existsSync(envPath)) {
    fs.writeFileSync(
      envPath,
      local.localEnvFileText({
        password: randomBytes(24).toString('hex'),
        secret: randomBytes(32).toString('base64url'),
      }),
      { mode: 0o600, flag: 'wx' }
    );
    console.log(`Wrote ${local.LOCAL_ENV_FILE} (random password and secret)`);
  }
  if (!local.isPrivateTo(fs.statSync(envPath), process.getuid())) {
    throw new Error(
      `${local.LOCAL_ENV_FILE} is readable by others or owned by another user: chmod 600 it as its owner, or delete it to have a new one written`
    );
  }
  const envText = fs.readFileSync(envPath, 'utf8');
  // The guard first: nothing below runs for a string not on this machine.
  const datasourceUrl = localDatabaseUrl({ envText, env: process.env });
  const url = readEnvValue(envText, 'DATABASE_URL');
  const target = local.localDbTarget(url);

  const isRoot = process.getuid && process.getuid() === 0;
  if (isRoot) {
    // Always: it answers at once when the cluster is already up.
    if (run('service', ['postgresql', 'start']) !== 0) {
      throw new Error('service postgresql start failed');
    }
    waitForServer(target.port);
    const status = run(
      'runuser',
      [
        '-u',
        'postgres',
        '--',
        'psql',
        '-q',
        '-p',
        target.port,
        '-d',
        'postgres',
      ],
      {
        // stdin, not argv: the password stays out of the process list.
        input: local.localSetupSql(target, { reset }),
        stdio: ['pipe', 'inherit', 'inherit'],
      }
    );
    if (status !== 0) throw new Error('Creating the role or database failed');
  } else if (reset) {
    throw new Error('--reset needs root (it drops the database)');
  }

  const { PrismaClient } = await jiti.import('@/generated/prisma');
  const probe = new PrismaClient({ datasourceUrl });
  try {
    await local.assertLocalServer(probe);
  } catch (error) {
    // Without root nothing created the role or database: say how.
    if (!isRoot) console.error(local.manualSetupText(target));
    throw error;
  } finally {
    await probe.$disconnect();
  }

  // Set variables win over any .env Prisma finds (checked 2026-11-14).
  const migrate = run(
    path.join(root, 'node_modules', '.bin', 'prisma'),
    ['migrate', 'deploy'],
    { cwd: root, env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url } }
  );
  if (migrate !== 0) {
    if (!isRoot) console.error(local.manualSetupText(target));
    throw new Error('prisma migrate deploy failed');
  }

  const { seedNonprod } = await jiti.import('@/lib/seed/nonprod-seed');
  const client = new PrismaClient({ datasourceUrl });
  try {
    const households = await client.household.findMany({ take: 2 });
    if (households.length !== 1) {
      throw new Error('Expected the one household the migrations create');
    }
    const householdId = households[0].id;
    // One second apart: the seed takes the earliest user as the author
    // and the next as the partner.
    const start = Date.now() - local.LOCAL_USERS.length * 1000;
    for (const [index, email] of local.LOCAL_USERS.entries()) {
      await client.user.upsert({
        where: { email },
        create: {
          email,
          name: email.split('@')[0].replace(/^./, (c) => c.toUpperCase()),
          householdId,
          createdAt: new Date(start + index * 1000),
        },
        update: { householdId },
      });
    }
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
