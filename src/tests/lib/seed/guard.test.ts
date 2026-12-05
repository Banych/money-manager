import { fingerprint, nonprodUrl, readEnvValue } from '@/lib/seed/guard';
import { describe, expect, it } from 'vitest';

const URL_A = 'postgres://u:secret@db.example.io:5432/postgres?sslmode=require';
const FP_A = fingerprint(URL_A);
const envText = (url = URL_A, direct = url) =>
  `# comment\nDATABASE_URL="${url}"\nDIRECT_URL=${direct}\nOTHER=1\n`;
const run = (overrides: Partial<Parameters<typeof nonprodUrl>[0]> = {}) =>
  nonprodUrl({
    envText: envText(),
    env: {},
    fingerprints: [FP_A],
    ...overrides,
  });

describe('readEnvValue', () => {
  it('reads a line as scripts/migrate-prod.sh does', () => {
    expect(readEnvValue('DATABASE_URL=x', 'DATABASE_URL')).toBe('x');
    expect(readEnvValue('export DATABASE_URL="x"', 'DATABASE_URL')).toBe('x');
    expect(readEnvValue("DATABASE_URL='x'\r", 'DATABASE_URL')).toBe('x');
    expect(readEnvValue('# DATABASE_URL=x', 'DATABASE_URL')).toBeUndefined();
    expect(readEnvValue('OTHER=x', 'DATABASE_URL')).toBeUndefined();
    expect(readEnvValue('DATABASE_URL_2=x', 'DATABASE_URL')).toBeUndefined();
  });
});

describe('fingerprint', () => {
  it('is the first 12 hex characters of the sha256', () => {
    expect(fingerprint('abc')).toBe('ba7816bf8f01');
  });
});

describe('nonprodUrl', () => {
  it('refuses without a .env', () => {
    expect(() => run({ envText: undefined })).toThrow(
      'No .env here: the seed runs only against the database in .env'
    );
  });

  it('refuses in a production environment', () => {
    for (const env of [{ VERCEL: '1' }, { NODE_ENV: 'production' }]) {
      expect(() => run({ env })).toThrow(
        'Refusing to seed from a production environment'
      );
    }
  });

  it('refuses a .env without DATABASE_URL', () => {
    expect(() => run({ envText: 'OTHER=1' })).toThrow(
      '.env has no DATABASE_URL'
    );
  });

  it('refuses two different strings in .env', () => {
    expect(() => run({ envText: envText(URL_A, URL_A + 'x') })).toThrow(
      '.env holds two different database strings; the seed expects one'
    );
  });

  it('refuses another database set in the environment', () => {
    expect(() => run({ env: { DATABASE_URL: 'postgres://prod' } })).toThrow(
      'DATABASE_URL is set in the environment to another database; unset it'
    );
    expect(() => run({ env: { DIRECT_URL: 'postgres://prod' } })).toThrow(
      'DIRECT_URL is set in the environment to another database; unset it'
    );
    expect(() => run({ env: { DATABASE_URL: URL_A } })).not.toThrow();
  });

  it('refuses a string that is not a known nonprod one', () => {
    expect(() => run({ fingerprints: ['000000000000'] })).toThrow(
      `.env's database (fingerprint ${FP_A}) is not a known nonprod string. If it is a new nonprod string, add ${FP_A} to NONPROD_FINGERPRINTS in src/lib/seed/guard.ts`
    );
  });

  it('answers the string with the slow-network timeouts', () => {
    expect(run()).toBe(URL_A + '&connect_timeout=30&pool_timeout=60');
    const bare = 'postgres://u:p@h/db';
    expect(
      run({ envText: envText(bare), fingerprints: [fingerprint(bare)] })
    ).toBe(bare + '?connect_timeout=30&pool_timeout=60');
  });
});
