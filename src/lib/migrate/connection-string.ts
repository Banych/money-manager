import { fingerprint } from '@/lib/seed/guard';

export type ConnectionStringCheck =
  | { ok: true; url: string }
  | { ok: false; error: string };

/**
 * The live database's connection string as `scripts/migrate-prod.sh` reads
 * it at its hidden prompt, cleaned of what copying it adds and refused when
 * it cannot be the right one. The Prisma console shows the string as an env
 * line (`DATABASE_URL="postgres://…"`), and on 2026-12-10 a pasted line got
 * as far as Prisma's own "must start with postgres://" error; the pooled
 * string went through the pooler the same day. Refusals never repeat the
 * string: it holds the password.
 */
export function checkConnectionString(
  input: string,
  testFingerprints: readonly string[]
): ConnectionStringCheck {
  let url = input.trim().replace(/^(export +)?(DATABASE_URL|DIRECT_URL)=/, '');
  const quoted = url.match(/^(["'])([\s\S]*)\1$/);
  if (quoted) url = quoted[2];
  url = url.trim();

  if (url === '') return { ok: false, error: 'Nothing entered.' };
  if (!/^postgres(ql)?:\/\//.test(url)) {
    return {
      ok: false,
      error:
        'That is not a postgres:// string. Paste the direct connection string from the Prisma console, from postgres:// to its end.',
    };
  }
  let host: string;
  try {
    // A postgres: URL keeps the host's case as written; DNS ignores it.
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return { ok: false, error: 'That postgres:// string does not parse.' };
  }
  if (host.startsWith('pooled.')) {
    return {
      ok: false,
      error: `That is the pooled string (host ${host}). Paste the direct one (host ${host.slice('pooled.'.length)}): a migration should not run through the pooler.`,
    };
  }
  const print = fingerprint(url);
  if (testFingerprints.includes(print)) {
    return {
      ok: false,
      error: `That is a known test database string (fingerprint ${print}), not the live one.`,
    };
  }
  return { ok: true, url };
}
