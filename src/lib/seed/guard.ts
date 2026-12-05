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
  return `${url}${url.includes('?') ? '&' : '?'}${TIMEOUTS}`;
}
