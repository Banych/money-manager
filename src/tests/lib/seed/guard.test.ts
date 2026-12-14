import {
  fingerprint,
  localDatabaseUrl,
  nonprodUrl,
  readEnvValue,
} from '@/lib/seed/guard';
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

describe('localDatabaseUrl', () => {
  const LOCAL = 'postgresql://mm_e2e:pw@127.0.0.1:5432/money_manager_e2e';
  const local = (
    url: string = LOCAL,
    env: Record<string, string | undefined> = {}
  ) => localDatabaseUrl({ envText: envText(url), env });

  it.each([
    LOCAL,
    'postgres://u:p@localhost:5432/db',
    'postgresql://u:p@[::1]:5432/db',
    'postgresql://u:p@localhost/db?sslmode=disable',
  ])('accepts the loopback string %s, with the timeouts', (url) => {
    expect(local(url)).toBe(
      `${url}${url.includes('?') ? '&' : '?'}connect_timeout=30&pool_timeout=60`
    );
  });

  it.each([
    ['a remote host', URL_A],
    ['another loopback address', 'postgresql://u:p@127.0.0.2/db'],
    [
      'a name that merely starts with localhost',
      'postgresql://u:p@localhost.evil.test/db',
    ],
    ['a capitalised localhost', 'postgresql://u:p@LOCALHOST/db'],
    ['a host list', 'postgresql://u:p@localhost,db.example.io/db'],
    ['an empty host', 'postgresql:///db'],
  ])('refuses %s', (_, url) => {
    expect(() => local(url)).toThrow(
      /must be on localhost, 127\.0\.0\.1 or \[::1\]/
    );
  });

  it.each([
    'postgresql://u:p@127.0.0.1/db?host=db.example.io',
    'postgresql://u:p@127.0.0.1/db?hostaddr=10.0.0.1',
    'postgresql://u:p@localhost/db?sslmode=disable&HOST=/tmp',
  ])('refuses a host parameter that would override the host: %s', (url) => {
    expect(() => local(url)).toThrow(/may not carry a "(host|hostaddr|HOST)"/);
  });

  it('refuses a port other than 5432 when the file names none', () => {
    expect(() =>
      local('postgresql://u:p@127.0.0.1:6543/money_manager_e2e')
    ).toThrow(
      'A local database must be on port 5432 (E2E_LOCAL_DB_PORT in the env file), not 6543'
    );
  });

  it('takes the port the file names in E2E_LOCAL_DB_PORT, and only it', () => {
    const at = (url: string, port: string) =>
      localDatabaseUrl({
        envText: `${envText(url)}E2E_LOCAL_DB_PORT=${port}\n`,
        env: {},
      });
    const on5433 = 'postgresql://u:p@127.0.0.1:5433/db';
    expect(at(on5433, '5433')).toContain('@127.0.0.1:5433/db?');
    expect(() => at(LOCAL, '5433')).toThrow(/must be on port 5433.*not 5432/);
    expect(() => at('postgresql://u:p@127.0.0.1/db', '5433')).toThrow(
      /not 5432/
    );
  });

  it.each(['abc', '0', '70000', '54 32', '-1'])(
    'refuses an E2E_LOCAL_DB_PORT that is not a port: %s',
    (port) => {
      expect(() =>
        localDatabaseUrl({
          envText: `${envText(LOCAL)}E2E_LOCAL_DB_PORT=${port}\n`,
          env: {},
        })
      ).toThrow(/E2E_LOCAL_DB_PORT must be a port number/);
    }
  );

  it('refuses a string that does not parse', () => {
    expect(() => local('not a url')).toThrow(/does not parse/);
  });

  it('refuses a string that is not postgres://', () => {
    expect(() => local('mysql://u:p@localhost/db')).toThrow(
      /not a postgres:\/\/ string/
    );
  });

  it('refuses an empty or missing DATABASE_URL', () => {
    expect(() => local('')).toThrow('The env file has no DATABASE_URL');
    expect(() => localDatabaseUrl({ envText: 'OTHER=1', env: {} })).toThrow(
      'The env file has no DATABASE_URL'
    );
  });

  it('refuses without an env file', () => {
    expect(() => localDatabaseUrl({ envText: undefined, env: {} })).toThrow(
      /No env file/
    );
  });

  it('refuses in a production environment, loopback or not', () => {
    for (const env of [{ VERCEL: '1' }, { NODE_ENV: 'production' }]) {
      expect(() => local(LOCAL, env)).toThrow(
        'Refusing a local database from a production environment'
      );
    }
  });

  it('refuses two different strings in the file', () => {
    expect(() =>
      localDatabaseUrl({ envText: envText(LOCAL, URL_A), env: {} })
    ).toThrow('The env file holds two different database strings');
  });

  it('refuses another database exported in the environment', () => {
    expect(() => local(LOCAL, { DATABASE_URL: URL_A })).toThrow(
      'DATABASE_URL is set in the environment to another database; unset it'
    );
    expect(() => local(LOCAL, { DIRECT_URL: URL_A })).toThrow(
      'DIRECT_URL is set in the environment to another database; unset it'
    );
    expect(() => local(LOCAL, { DATABASE_URL: LOCAL })).not.toThrow();
  });

  it('does not open nonprodUrl to a loopback string', () => {
    expect(() =>
      nonprodUrl({ envText: envText(LOCAL), env: {}, fingerprints: [FP_A] })
    ).toThrow(/not a known nonprod string/);
  });
});
