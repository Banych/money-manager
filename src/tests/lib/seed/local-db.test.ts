import { localDatabaseUrl, readEnvValue } from '@/lib/seed/guard';
import {
  assertLocalServer,
  isLoopbackServerAddress,
  isOwnerOnlyMode,
  isPrivateTo,
  LOCAL_USERS,
  localDbTarget,
  localEnvFileText,
  localSetupSql,
  manualSetupText,
} from '@/lib/seed/local-db';
import { describe, expect, it, vi } from 'vitest';

const PASSWORD = 'a1b2c3d4e5f6a7b8c9d0e1f2';
const SECRET = 'not-the-real-secret';
const URL_LOCAL = `postgresql://mm_e2e:${PASSWORD}@127.0.0.1:5432/money_manager_e2e`;

describe('localEnvFileText', () => {
  const text = localEnvFileText({ password: PASSWORD, secret: SECRET });

  it('holds one loopback string the guard accepts', () => {
    expect(readEnvValue(text, 'DATABASE_URL')).toBe(URL_LOCAL);
    expect(readEnvValue(text, 'DIRECT_URL')).toBe(URL_LOCAL);
    expect(localDatabaseUrl({ envText: text, env: {} })).toContain(URL_LOCAL);
  });

  it('holds the given secret, the two users and the suite address', () => {
    expect(readEnvValue(text, 'NEXTAUTH_SECRET')).toBe(SECRET);
    expect(readEnvValue(text, 'ALLOWED_EMAILS')).toBe(
      'smoke@example.invalid,partner@example.invalid'
    );
    expect(LOCAL_USERS[0]).toBe('smoke@example.invalid');
    expect(readEnvValue(text, 'NEXTAUTH_URL')).toBe('http://localhost:3100');
    expect(readEnvValue(text, 'E2E_LOCAL_DB_PORT')).toBe('5432');
  });
});

describe('localDbTarget', () => {
  it('reads the role, password, database and port', () => {
    expect(localDbTarget(URL_LOCAL)).toEqual({
      role: 'mm_e2e',
      password: PASSWORD,
      database: 'money_manager_e2e',
      port: '5432',
    });
    expect(
      localDbTarget(`postgresql://mm_e2e:${PASSWORD}@localhost/db_x`).port
    ).toBe('5432');
  });

  it.each([
    ['a quoted role', `postgresql://a%22b:${PASSWORD}@localhost/db`, /role/],
    [
      'an uppercase role',
      `postgresql://Admin:${PASSWORD}@localhost/db`,
      /role/,
    ],
    ['no role', `postgresql://:${PASSWORD}@localhost/db`, /role/],
    [
      'a database name with SQL',
      `postgresql://mm:${PASSWORD}@localhost/x%27%3B%20DROP`,
      /database name/,
    ],
    ['no database', `postgresql://mm:${PASSWORD}@localhost/`, /database name/],
    [
      'a password with a quote',
      "postgresql://mm:abcdefghijklmnop'q@localhost/db",
      /password/,
    ],
    ['a short password', 'postgresql://mm:short@localhost/db', /password/],
    [
      'the postgres role',
      `postgresql://postgres:${PASSWORD}@localhost/db`,
      /postgres role/,
    ],
    [
      'the postgres database',
      `postgresql://mm:${PASSWORD}@localhost/postgres`,
      /postgres role or db/,
    ],
  ])('refuses %s', (_, url, message) => {
    expect(() => localDbTarget(url)).toThrow(message);
  });
});

describe('localSetupSql', () => {
  const target = localDbTarget(URL_LOCAL);

  it('creates the role and database when missing, and sets the password', () => {
    const sql = localSetupSql(target, { reset: false });
    expect(sql).toContain('ON_ERROR_STOP on');
    expect(sql).toContain("CREATE ROLE %I LOGIN', 'mm_e2e'");
    expect(sql).toContain(
      `ALTER ROLE "mm_e2e" WITH LOGIN NOSUPERUSER NOCREATEROLE PASSWORD '${PASSWORD}';`
    );
    expect(sql).toContain(
      "CREATE DATABASE %I OWNER %I', 'money_manager_e2e', 'mm_e2e'"
    );
    expect(sql).not.toContain('DROP DATABASE');
  });

  it('drops the database first only on reset', () => {
    const sql = localSetupSql(target, { reset: true });
    expect(
      sql.indexOf('DROP DATABASE IF EXISTS "money_manager_e2e"')
    ).toBeLessThan(sql.indexOf('CREATE DATABASE'));
  });
});

describe('manualSetupText', () => {
  it('leaves the password out', () => {
    const text = manualSetupText(localDbTarget(URL_LOCAL));
    expect(text).not.toContain(PASSWORD);
    expect(text).toContain('<the password in .env.e2e-local>');
    expect(text).not.toContain('DROP DATABASE');
  });
});

describe('isLoopbackServerAddress', () => {
  it.each(['127.0.0.1', '::1', '::ffff:127.0.0.1'])('accepts %s', (a) => {
    expect(isLoopbackServerAddress(a)).toBe(true);
  });

  it.each([null, '10.0.0.5', '127.0.0.2', '35.198.1.1', 'localhost', ''])(
    'refuses %s',
    (a) => {
      expect(isLoopbackServerAddress(a)).toBe(false);
    }
  );
});

describe('assertLocalServer', () => {
  const client = (address: string | null) => ({
    $queryRaw: vi.fn().mockResolvedValue([{ address }]),
  });

  it('passes for a server on this machine', async () => {
    await expect(assertLocalServer(client('127.0.0.1'))).resolves.toBe(
      undefined
    );
  });

  it('refuses a server that answers from elsewhere (a tunnel)', async () => {
    await expect(assertLocalServer(client('35.198.1.1'))).rejects.toThrow(
      /answered from 35\.198\.1\.1, not this machine/
    );
  });

  it('refuses no address and no row', async () => {
    await expect(assertLocalServer(client(null))).rejects.toThrow(/no address/);
    await expect(
      assertLocalServer({ $queryRaw: vi.fn().mockResolvedValue([]) })
    ).rejects.toThrow(/no address/);
  });
});

describe('isOwnerOnlyMode', () => {
  it('accepts 600 and 400, refuses group or other bits', () => {
    expect(isOwnerOnlyMode(0o100600)).toBe(true);
    expect(isOwnerOnlyMode(0o100400)).toBe(true);
    expect(isOwnerOnlyMode(0o100640)).toBe(false);
    expect(isOwnerOnlyMode(0o100644)).toBe(false);
    expect(isOwnerOnlyMode(0o100604)).toBe(false);
  });
});

describe('isPrivateTo', () => {
  it('accepts an owner-only file of this user', () => {
    expect(isPrivateTo({ mode: 0o100600, uid: 0 }, 0)).toBe(true);
  });

  it("refuses another user's file, even at 600", () => {
    expect(isPrivateTo({ mode: 0o100600, uid: 1000 }, 0)).toBe(false);
  });

  it("refuses this user's file when others can read it", () => {
    expect(isPrivateTo({ mode: 0o100644, uid: 0 }, 0)).toBe(false);
  });
});
