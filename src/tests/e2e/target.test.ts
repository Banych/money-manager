import { describe, expect, it } from 'vitest';
import { fingerprint } from '@/lib/seed/guard';
import {
  e2eSetup,
  localDatabaseMode,
  parseEnvFile,
  SESSION_COOKIE,
  sessionCookie,
  sessionToken,
} from '../../../e2e/support/target';

const URL_A = 'postgres://user:secret@db.example.test:5432/test_a';
const URL_B = 'postgres://user:secret@db.example.test:5432/test_b';
const KNOWN = [fingerprint(URL_A)];

const envText = [
  '# a comment',
  '',
  'NEXTAUTH_URL=http://localhost:3000',
  'NEXTAUTH_SECRET="s3cret"',
  `DATABASE_URL=${URL_A}`,
  `export DIRECT_URL='${URL_A}'`,
  'ALLOWED_EMAILS= first@example.test , second@example.test',
  'GOOGLE_CLIENT_ID=abc=def\r',
].join('\n');

const base = 'http://localhost:3100';

describe('parseEnvFile', () => {
  it('reads NAME=value lines, skipping comments and blanks', () => {
    expect(parseEnvFile(envText)).toEqual({
      NEXTAUTH_URL: 'http://localhost:3000',
      NEXTAUTH_SECRET: 's3cret',
      DATABASE_URL: URL_A,
      DIRECT_URL: URL_A,
      ALLOWED_EMAILS: ' first@example.test , second@example.test',
      GOOGLE_CLIENT_ID: 'abc=def',
    });
  });
});

describe('e2eSetup', () => {
  const setup = (over: Partial<Parameters<typeof e2eSetup>[0]> = {}) =>
    e2eSetup({ envText, env: {}, baseURL: base, fingerprints: KNOWN, ...over });

  it('answers the database, secret, user and server environment', () => {
    const result = setup();
    expect(result.databaseUrl.startsWith(URL_A)).toBe(true);
    expect(result.secret).toBe('s3cret');
    expect(result.userEmail).toBe('first@example.test');
    expect(result.serverEnv.DATABASE_URL).toBe(result.databaseUrl);
    expect(result.serverEnv.NEXTAUTH_URL).toBe(base);
    expect(result.serverEnv.NEXTAUTH_SECRET).toBe('s3cret');
    expect(result.serverEnv.ALLOWED_EMAILS).toContain('second@example.test');
  });

  it('takes E2E_USER_EMAIL when it is allowlisted', () => {
    expect(
      setup({ env: { E2E_USER_EMAIL: 'Second@Example.test' } }).userEmail
    ).toBe('second@example.test');
  });

  it('refuses an E2E_USER_EMAIL the allowlist does not hold', () => {
    expect(() =>
      setup({ env: { E2E_USER_EMAIL: 'other@example.test' } })
    ).toThrow(/not in ALLOWED_EMAILS/);
  });

  it('refuses a database whose fingerprint is not a known test one', () => {
    expect(() => setup({ fingerprints: [fingerprint(URL_B)] })).toThrow(
      /not a known nonprod string/
    );
  });

  it('refuses when there is no env file', () => {
    expect(() => setup({ envText: undefined })).toThrow(
      /e2e suite refuses this target: No .env/
    );
  });

  it('refuses another database exported in the environment', () => {
    expect(() => setup({ env: { DATABASE_URL: URL_B } })).toThrow(
      /set in the environment/
    );
  });

  it.each([
    'https://localhost:3100',
    'http://example.test:3100',
    'http://money-manager-simple.vercel.app',
    'http://localhost.example.test:3100',
    'not a url',
  ])('refuses the server address %s', (baseURL) => {
    expect(() => setup({ baseURL })).toThrow(/local http address/);
  });

  it('accepts 127.0.0.1', () => {
    expect(
      setup({ baseURL: 'http://127.0.0.1:3100' }).serverEnv.NEXTAUTH_URL
    ).toBe('http://127.0.0.1:3100');
  });

  it('refuses an env file without NEXTAUTH_SECRET', () => {
    expect(() =>
      setup({ envText: envText.replace(/NEXTAUTH_SECRET=.*\n/, '') })
    ).toThrow(/NEXTAUTH_SECRET/);
  });

  it('refuses an empty allowlist', () => {
    expect(() =>
      setup({ envText: envText.replace(/ALLOWED_EMAILS=.*\n/, '') })
    ).toThrow(/ALLOWED_EMAILS/);
  });
});

describe('localDatabaseMode', () => {
  it('is off when E2E_LOCAL_DB is unset or empty, on for 1', () => {
    expect(localDatabaseMode({})).toBe(false);
    expect(localDatabaseMode({ E2E_LOCAL_DB: '' })).toBe(false);
    expect(localDatabaseMode({ E2E_LOCAL_DB: '1' })).toBe(true);
  });

  it.each(['true', '0', 'yes', ' 1'])('refuses E2E_LOCAL_DB=%s', (flag) => {
    expect(() => localDatabaseMode({ E2E_LOCAL_DB: flag })).toThrow(
      /must be 1 or unset/
    );
  });
});

describe('e2eSetup on a local database', () => {
  const LOCAL = 'postgresql://mm_e2e:pw@127.0.0.1:5432/money_manager_e2e';
  const localText = envText.replaceAll(URL_A, LOCAL);
  const ON = { E2E_LOCAL_DB: '1' };
  const setup = (over: Partial<Parameters<typeof e2eSetup>[0]> = {}) =>
    e2eSetup({
      envText: localText,
      env: ON,
      baseURL: base,
      fingerprints: KNOWN,
      ...over,
    });

  it('accepts a loopback database with the flag on', () => {
    const result = setup();
    expect(result.databaseUrl.startsWith(LOCAL)).toBe(true);
    expect(result.serverEnv.DATABASE_URL).toBe(result.databaseUrl);
    expect(result.userEmail).toBe('first@example.test');
  });

  it('refuses a remote database with the flag on, a known nonprod one too', () => {
    expect(() => setup({ envText })).toThrow(
      /e2e suite refuses this target: A local database must be on localhost/
    );
  });

  it('refuses a loopback database with the flag off', () => {
    expect(() => setup({ env: {} })).toThrow(/not a known nonprod string/);
  });

  it('ignores the flag when only the env file sets it', () => {
    expect(() =>
      setup({ envText: `${localText}\nE2E_LOCAL_DB=1\n`, env: {} })
    ).toThrow(/not a known nonprod string/);
  });

  it('refuses a flag other than 1', () => {
    expect(() => setup({ env: { E2E_LOCAL_DB: 'true' } })).toThrow(
      /must be 1 or unset/
    );
  });

  it.each([
    ['on', ON],
    ['off', {}],
  ])('refuses a production environment with the flag %s', (_, flag) => {
    for (const prod of [{ VERCEL: '1' }, { NODE_ENV: 'production' }]) {
      expect(() => setup({ env: { ...flag, ...prod } })).toThrow(
        /production environment/
      );
      expect(() => setup({ envText, env: { ...flag, ...prod } })).toThrow(
        /production environment/
      );
    }
  });

  it.each([
    ['empty', ''],
    ['unparsable', 'not a url'],
  ])('refuses an %s DATABASE_URL with the flag on', (_, url) => {
    expect(() => setup({ envText: envText.replaceAll(URL_A, url) })).toThrow(
      /e2e suite refuses this target/
    );
  });

  it('refuses a loopback database on another port with the flag on', () => {
    expect(() =>
      setup({ envText: localText.replaceAll(':5432/', ':6543/') })
    ).toThrow(
      /e2e suite refuses this target: .*must be on port 5432.*not 6543/
    );
  });

  it('refuses another database exported in the environment', () => {
    expect(() => setup({ env: { ...ON, DATABASE_URL: URL_A } })).toThrow(
      /set in the environment/
    );
  });

  it('still refuses a server address that is not local http', () => {
    expect(() => setup({ baseURL: 'http://example.test:3100' })).toThrow(
      /local http address/
    );
  });
});

describe('sessionToken', () => {
  const user = {
    id: 'cuser1',
    name: 'Test Person',
    email: 'first@example.test',
    image: null,
    role: 'OWNER' as const,
    householdId: 'chouse1',
  };

  it('carries the fields the jwt callback sets, household included', () => {
    expect(sessionToken(user)).toEqual({
      sub: 'cuser1',
      id: 'cuser1',
      name: 'Test Person',
      email: 'first@example.test',
      picture: null,
      image: null,
      role: 'OWNER',
      householdId: 'chouse1',
    });
  });

  it('refuses a user without a household', () => {
    expect(() => sessionToken({ ...user, householdId: null })).toThrow(
      /household/
    );
  });
});

describe('sessionCookie', () => {
  it('is the http session cookie for the server host only', () => {
    const cookie = sessionCookie('tok', base, 1_000);
    expect(cookie).toEqual({
      name: SESSION_COOKIE,
      value: 'tok',
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
      expires: 1_000,
    });
    expect(SESSION_COOKIE).toBe('next-auth.session-token');
  });
});
