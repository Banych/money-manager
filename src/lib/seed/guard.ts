import { createHash } from 'node:crypto';

/**
 * sha256 prefixes (`fingerprint()`) of the known `nonprod` connection
 * strings: CachyOS's (2026-11-14) and the phone's (2026-12-02). Both
 * databases report the same host, so nothing visible in a string tells
 * `prod` from `nonprod`; a prefix leaks nothing of the key and stops
 * matching when a string is rotated, so the seed then refuses until the new
 * one is listed here.
 */
export const NONPROD_FINGERPRINTS: readonly string[] = [
  'e29cb7b0d413',
  '9f9904a0f009',
];

const TIMEOUTS = 'connect_timeout=30&pool_timeout=60';

/** The first 12 hex characters of the string's sha256. */
export function fingerprint(url: string): string {
  return createHash('sha256').update(url).digest('hex').slice(0, 12);
}

/**
 * One variable's value from a `.env` file's text, read as
 * `env_value` in `scripts/migrate-prod.sh` reads it: the first
 * `NAME=` or `export NAME=` line, CR and surrounding quotes stripped.
 */
export function readEnvValue(
  envText: string,
  name: string
): string | undefined {
  const pattern = new RegExp(`^(export +)?${name}=(.*)$`);
  for (const line of envText.split('\n')) {
    // Before matching: `.` does not match a CR, so `(.*)$` would miss it.
    const match = line.replace(/\r/g, '').match(pattern);
    if (match) {
      return match[2].replace(/^"|"$/g, '').replace(/^'|'$/g, '');
    }
  }
  return undefined;
}

/**
 * The database the seed may write to: `.env`'s `DATABASE_URL`, and only
 * when it is a known `nonprod` string. Throws with the reason otherwise:
 * no `.env`, a production environment, no or two different strings in
 * `.env`, another string set in the environment (which Prisma would
 * prefer), or an unlisted fingerprint. Answers the string with the
 * slow-network timeouts the phone needs.
 */
export function nonprodUrl({
  envText,
  env,
  fingerprints = NONPROD_FINGERPRINTS,
}: {
  envText: string | undefined;
  env: Record<string, string | undefined>;
  fingerprints?: readonly string[];
}): string {
  if (envText === undefined) {
    throw new Error(
      'No .env here: the seed runs only against the database in .env'
    );
  }
  if (env.VERCEL || env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed from a production environment');
  }
  const url = readEnvValue(envText, 'DATABASE_URL');
  if (!url) throw new Error('.env has no DATABASE_URL');
  const direct = readEnvValue(envText, 'DIRECT_URL');
  if (direct !== undefined && direct !== url) {
    throw new Error(
      '.env holds two different database strings; the seed expects one'
    );
  }
  for (const name of ['DATABASE_URL', 'DIRECT_URL']) {
    const value = env[name];
    if (value !== undefined && value !== url) {
      throw new Error(
        `${name} is set in the environment to another database; unset it`
      );
    }
  }
  const print = fingerprint(url);
  if (!fingerprints.includes(print)) {
    throw new Error(
      `.env's database (fingerprint ${print}) is not a known nonprod string. If it is a new nonprod string, add ${print} to NONPROD_FINGERPRINTS in src/lib/seed/guard.ts`
    );
  }
  return withTimeouts(url);
}

function withTimeouts(url: string): string {
  return `${url}${url.includes('?') ? '&' : '?'}${TIMEOUTS}`;
}

/**
 * Hosts a local database may name, exactly as `new URL()` spells them
 * (`::1` in brackets). Nothing else counts as this machine: not
 * `127.0.0.2`, not `LOCALHOST`, not a name that resolves here.
 */
export const LOOPBACK_HOSTS: readonly string[] = [
  'localhost',
  '127.0.0.1',
  '[::1]',
];

/** The port a local database must use when the env file names none. */
export const DEFAULT_LOCAL_DB_PORT = 5432;

/**
 * The port the env file allows (`E2E_LOCAL_DB_PORT`, else 5432). A
 * loopback string on another port is refused: a local port is how a
 * tunnel (`ssh -L 6543:remote:5432`) brings a remote database here.
 */
function allowedLocalPort(envText: string): number {
  const raw = readEnvValue(envText, 'E2E_LOCAL_DB_PORT');
  if (raw === undefined || raw === '') return DEFAULT_LOCAL_DB_PORT;
  const port = /^\d{1,5}$/.test(raw) ? Number(raw) : NaN;
  if (!(port >= 1 && port <= 65535)) {
    throw new Error(`E2E_LOCAL_DB_PORT must be a port number, not "${raw}"`);
  }
  return port;
}

/**
 * Query parameters that name another host or a socket path to libpq or
 * Prisma, and would override the host the check reads.
 */
const HOST_PARAMS = ['host', 'hostaddr'];

/**
 * The end-to-end suite's local database (`E2E_LOCAL_DB=1`,
 * `docs/superpowers/specs/2026-12-14-e2e-local-database-design.md`): the
 * env file's `DATABASE_URL`, accepted only when it names a database on this
 * machine. Throws with the reason on: no env file, a production
 * environment, no or two different strings in the file, another string
 * set in the environment, a string that does not parse or is not
 * `postgres://`, a host outside `LOOPBACK_HOSTS`, a `host`/`hostaddr`
 * parameter, or a port other than the file's `E2E_LOCAL_DB_PORT` (5432
 * when unset; a string without a port means 5432). Answers the string with the timeouts `nonprodUrl()` adds.
 */
export function localDatabaseUrl({
  envText,
  env,
}: {
  envText: string | undefined;
  env: Record<string, string | undefined>;
}): string {
  if (envText === undefined) {
    throw new Error('No env file: the local database is read from it');
  }
  if (env.VERCEL || env.NODE_ENV === 'production') {
    throw new Error('Refusing a local database from a production environment');
  }
  const url = readEnvValue(envText, 'DATABASE_URL');
  if (!url) throw new Error('The env file has no DATABASE_URL');
  const direct = readEnvValue(envText, 'DIRECT_URL');
  if (direct !== undefined && direct !== url) {
    throw new Error('The env file holds two different database strings');
  }
  for (const name of ['DATABASE_URL', 'DIRECT_URL']) {
    const value = env[name];
    if (value !== undefined && value !== url) {
      throw new Error(
        `${name} is set in the environment to another database; unset it`
      );
    }
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("The env file's DATABASE_URL does not parse as a URL");
  }
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new Error("The env file's DATABASE_URL is not a postgres:// string");
  }
  if (!LOOPBACK_HOSTS.includes(parsed.hostname)) {
    throw new Error(
      `A local database must be on localhost, 127.0.0.1 or [::1], not "${parsed.hostname}"`
    );
  }
  for (const key of parsed.searchParams.keys()) {
    if (HOST_PARAMS.includes(key.toLowerCase())) {
      throw new Error(
        `A local database string may not carry a "${key}" parameter`
      );
    }
  }
  const allowed = allowedLocalPort(envText);
  const port = parsed.port === '' ? DEFAULT_LOCAL_DB_PORT : Number(parsed.port);
  if (port !== allowed) {
    throw new Error(
      `A local database must be on port ${allowed} (E2E_LOCAL_DB_PORT in the env file), not ${port}`
    );
  }
  return withTimeouts(url);
}
