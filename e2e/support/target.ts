/**
 * The rules the end-to-end suite runs under, kept free of Playwright so
 * Vitest can test them (`src/tests/e2e/target.test.ts`).
 *
 * The suite runs only against a local `next start` whose database is the
 * shared test database: the `.env` file's string, accepted only when its
 * fingerprint is a known test one (`nonprodUrl()`, the seed's guard). It
 * signs in by minting a session cookie with that file's `NEXTAUTH_SECRET`,
 * for a user the file's `ALLOWED_EMAILS` lists. That secret is the one
 * previews and local runs share, never the live site's, so a minted cookie
 * opens nothing the live site trusts.
 *
 * With `E2E_LOCAL_DB=1` in the process environment (never read from the
 * env file: a file must not opt itself in), the database must instead be
 * on this machine (`localDatabaseUrl()`), and a `nonprod` string is
 * refused; the env file is then `.env.e2e-local`, written by
 * `yarn e2e:local-db` with a secret of its own.
 */
import {
  localDatabaseUrl,
  nonprodUrl,
  readEnvValue,
} from '../../src/lib/seed/guard';

/** next-auth's session cookie name on plain http (no `__Secure-` prefix). */
export const SESSION_COOKIE = 'next-auth.session-token';

/** A minted session lasts two hours: one run, not a day of use. */
export const SESSION_MAX_AGE_SECONDS = 2 * 60 * 60;

/** Every `NAME=value` line of a `.env` file, read as `readEnvValue()` reads one. */
export function parseEnvFile(text: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const raw of text.split('\n')) {
    const match = raw
      .replace(/\r/g, '')
      .match(/^(?:export +)?([A-Za-z_][A-Za-z0-9_]*)=/);
    if (!match || match[1] in vars) continue;
    vars[match[1]] = readEnvValue(text, match[1]) ?? '';
  }
  return vars;
}

function allowedEmails(envText: string): string[] {
  return (readEnvValue(envText, 'ALLOWED_EMAILS') ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

function assertLocalHttp(baseURL: string): void {
  let url: URL;
  try {
    url = new URL(baseURL);
  } catch {
    throw new Error(
      `The e2e suite runs only against a local http address, not ${baseURL}`
    );
  }
  if (
    url.protocol !== 'http:' ||
    !['localhost', '127.0.0.1'].includes(url.hostname)
  ) {
    throw new Error(
      `The e2e suite runs only against a local http address, not ${baseURL}`
    );
  }
}

/**
 * Whether the suite runs on a local database: `E2E_LOCAL_DB` is `1`.
 * Unset or empty is the `nonprod` mode; any other value is refused, so
 * `true` or `0` never pick a mode by guess.
 */
export function localDatabaseMode(
  env: Record<string, string | undefined>
): boolean {
  const flag = env.E2E_LOCAL_DB;
  if (flag === undefined || flag === '') return false;
  if (flag === '1') return true;
  throw new Error(`E2E_LOCAL_DB must be 1 or unset, not "${flag}"`);
}

export interface E2eSetup {
  /** The shared test database, with the slow-network timeouts. */
  databaseUrl: string;
  secret: string;
  /** The allowlisted user the suite signs in as, lowercased. */
  userEmail: string;
  /** The environment `next start` gets: the file's variables, checked. */
  serverEnv: Record<string, string>;
}

/**
 * Checks the target before anything runs and answers what the suite needs.
 * Throws with the reason on: no env file, a database that is not a known
 * test one, or not on this machine with `E2E_LOCAL_DB=1` (or another one
 * exported), an `E2E_LOCAL_DB` other than `1` or unset, a server address
 * that is not local http, no `NEXTAUTH_SECRET`, an empty allowlist, or an
 * `E2E_USER_EMAIL` the allowlist does not hold.
 */
export function e2eSetup({
  envText,
  env,
  baseURL,
  fingerprints,
}: {
  envText: string | undefined;
  env: Record<string, string | undefined>;
  baseURL: string;
  fingerprints?: readonly string[];
}): E2eSetup {
  assertLocalHttp(baseURL);
  let databaseUrl: string;
  try {
    databaseUrl = localDatabaseMode(env)
      ? localDatabaseUrl({ envText, env })
      : nonprodUrl({ envText, env, fingerprints });
  } catch (error) {
    // The guard is the seed's; its messages speak of the seed.
    throw new Error(
      `The e2e suite refuses this target: ${(error as Error).message}`
    );
  }
  const text = envText as string;
  const secret = readEnvValue(text, 'NEXTAUTH_SECRET');
  if (!secret) throw new Error('The env file has no NEXTAUTH_SECRET');
  const allowed = allowedEmails(text);
  if (allowed.length === 0) {
    throw new Error(
      'The env file has an empty ALLOWED_EMAILS: nobody can sign in'
    );
  }
  const wanted = env.E2E_USER_EMAIL?.trim().toLowerCase();
  if (wanted && !allowed.includes(wanted)) {
    throw new Error(`E2E_USER_EMAIL ${wanted} is not in ALLOWED_EMAILS`);
  }
  return {
    databaseUrl,
    secret,
    userEmail: wanted || allowed[0],
    serverEnv: {
      ...parseEnvFile(text),
      DATABASE_URL: databaseUrl,
      NEXTAUTH_URL: baseURL,
    },
  };
}

export interface E2eUser {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  role: 'USER' | 'OWNER' | 'PARTNER';
  householdId: string | null;
}

/**
 * The token the `jwt` callback in `src/lib/auth.ts` would hold for this
 * user after a Google sign-in, household included (so no request has to
 * look it up). A user without a household would be signed out anyway.
 */
export function sessionToken(user: E2eUser) {
  if (!user.householdId) {
    throw new Error(
      `${user.email} has no household: sign in once with Google first`
    );
  }
  return {
    sub: user.id,
    id: user.id,
    name: user.name,
    email: user.email,
    picture: user.image,
    image: user.image,
    role: user.role,
    householdId: user.householdId,
  };
}

/** The cookie, in Playwright's storage-state shape, for the server's host only. */
export function sessionCookie(value: string, baseURL: string, expires: number) {
  return {
    name: SESSION_COOKIE,
    value,
    domain: new URL(baseURL).hostname,
    path: '/',
    httpOnly: true,
    secure: false,
    sameSite: 'Lax' as const,
    expires,
  };
}
