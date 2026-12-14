/**
 * The end-to-end suite's local database (`yarn e2e:local-db`,
 * `scripts/e2e-local-db.cjs`; spec
 * `docs/superpowers/specs/2026-12-14-e2e-local-database-design.md`): the
 * rules the script applies, kept free of I/O so Vitest can test them.
 * Every string reaching these has already passed `localDatabaseUrl()`.
 */

/** The env file the script writes and the suite reads in local mode. */
export const LOCAL_ENV_FILE = '.env.e2e-local';

/** The users the suite signs in as: the first, then the partner. */
export const LOCAL_USERS: readonly string[] = [
  'smoke@example.invalid',
  'partner@example.invalid',
];

const IDENTIFIER = /^[a-z_][a-z0-9_]{0,62}$/;
const PASSWORD = /^[A-Za-z0-9]{16,128}$/;

/** What the script creates, read from the env file's string. */
export interface LocalDbTarget {
  role: string;
  password: string;
  database: string;
  port: string;
}

/**
 * The role, password, database and port of a local string. The role and
 * database go into SQL as identifiers and the password as a literal, so
 * all three are held to plain characters: an edited file cannot smuggle
 * SQL in.
 */
export function localDbTarget(url: string): LocalDbTarget {
  const parsed = new URL(url);
  const role = decodeURIComponent(parsed.username);
  const password = decodeURIComponent(parsed.password);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!IDENTIFIER.test(role)) {
    throw new Error(
      'The local database role must be lowercase letters, digits and _'
    );
  }
  if (!IDENTIFIER.test(database)) {
    throw new Error(
      'The local database name must be lowercase letters, digits and _'
    );
  }
  if (!PASSWORD.test(password)) {
    throw new Error(
      'The local database password must be 16 or more letters and digits'
    );
  }
  if (role === 'postgres' || database === 'postgres') {
    throw new Error('The local database may not be the postgres role or db');
  }
  return { role, password, database, port: parsed.port || '5432' };
}

/**
 * The env file's text: a loopback string, a fresh secret, the two users
 * and Google placeholders (no Google sign-in happens; CI's build uses the
 * same kind).
 */
export function localEnvFileText({
  password,
  secret,
}: {
  password: string;
  secret: string;
}): string {
  const url = `postgresql://mm_e2e:${password}@127.0.0.1:5432/money_manager_e2e`;
  return [
    '# Written by yarn e2e:local-db for the e2e suite on a local database.',
    '# Never point this file anywhere but this machine.',
    `DATABASE_URL=${url}`,
    `DIRECT_URL=${url}`,
    `NEXTAUTH_SECRET=${secret}`,
    'E2E_LOCAL_DB_PORT=5432',
    'NEXTAUTH_URL=http://localhost:3100',
    `ALLOWED_EMAILS=${LOCAL_USERS.join(',')}`,
    'GOOGLE_CLIENT_ID=e2e-local-placeholder',
    'GOOGLE_CLIENT_SECRET=e2e-local-placeholder',
    'NEXT_TELEMETRY_DISABLED=1',
    '',
  ].join('\n');
}

/**
 * The SQL `psql` runs as the cluster's superuser, over the local socket:
 * the role (created, or its password reset to the file's), then, with
 * `reset`, the database dropped, then created if missing, owned by the
 * role. `\gexec` because `CREATE DATABASE` cannot run inside `DO`.
 */
export function localSetupSql(
  target: LocalDbTarget,
  { reset }: { reset: boolean }
): string {
  const { role, password, database } = target;
  return [
    '\\set ON_ERROR_STOP on',
    `SELECT format('CREATE ROLE %I LOGIN', '${role}') WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${role}') \\gexec`,
    `ALTER ROLE "${role}" WITH LOGIN NOSUPERUSER NOCREATEROLE PASSWORD '${password}';`,
    ...(reset ? [`DROP DATABASE IF EXISTS "${database}" WITH (FORCE);`] : []),
    `SELECT format('CREATE DATABASE %I OWNER %I', '${database}', '${role}') WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = '${database}') \\gexec`,
    '',
  ].join('\n');
}

/**
 * What to run by hand where the script cannot (not root): the same SQL
 * with the password left out, so nothing secret is printed.
 */
export function manualSetupText(target: LocalDbTarget): string {
  const sql = localSetupSql(
    { ...target, password: '<the password in .env.e2e-local>' },
    { reset: false }
  );
  return [
    'yarn e2e:local-db creates the database as the postgres user and needs root.',
    'Run this as the cluster superuser (psql), then run yarn e2e:local-db again:',
    '',
    sql,
  ].join('\n');
}

/** Server addresses that mean the database answered from this machine. */
const LOOPBACK_SERVER_ADDRESSES = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

/**
 * Whether the server's own address (`host(inet_server_addr())`) is this
 * machine. A loopback string can still reach another machine through a
 * tunnel (`ssh -L 5432:remote:5432`); the server then reports the far
 * end's address. `null` (a socket connection) is refused too: a local
 * string always connects over TCP, so `null` means something else.
 */
export function isLoopbackServerAddress(address: string | null): boolean {
  return address !== null && LOOPBACK_SERVER_ADDRESSES.includes(address);
}

/**
 * Asks the connected server for its own address and throws unless it is
 * this machine. Run before anything writes, by `yarn e2e:local-db` and by
 * the suite's sign-in in local mode.
 */
export async function assertLocalServer(client: {
  $queryRaw: <T>(query: TemplateStringsArray) => Promise<T>;
}): Promise<void> {
  const rows = await client.$queryRaw<{ address: string | null }[]>`
    SELECT host(inet_server_addr()) AS address`;
  const address = rows[0]?.address ?? null;
  if (!isLoopbackServerAddress(address)) {
    throw new Error(
      `The local database answered from ${address ?? 'no address'}, not this machine: a tunnel or proxy? Refusing.`
    );
  }
}

/**
 * Whether a file's mode keeps it to its owner (no group or other bits):
 * `.env.e2e-local` holds a secret, and one that someone else wrote or
 * loosened is not used.
 */
export function isOwnerOnlyMode(mode: number): boolean {
  return (mode & 0o077) === 0;
}

/**
 * Whether the file is this user's alone: owner-only mode and owned by the
 * user running the script. Root reads any file, so the mode alone would
 * accept a `600` file another user wrote.
 */
export function isPrivateTo(
  stat: { mode: number; uid: number },
  uid: number
): boolean {
  return isOwnerOnlyMode(stat.mode) && stat.uid === uid;
}
