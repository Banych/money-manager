import { describe, expect, it } from 'vitest';
import { fingerprint } from '@/lib/seed/guard';
import { checkConnectionString } from '@/lib/migrate/connection-string';

const LIVE = 'postgres://user:s3cret@db.prisma.io:5432/?sslmode=require';
const TEST = 'postgres://user:t3st@db.prisma.io:5432/?sslmode=require';
const known = [fingerprint(TEST)];
const check = (input: string) => checkConnectionString(input, known);

describe('checkConnectionString', () => {
  it('accepts a direct postgres string as it is', () => {
    expect(check(LIVE)).toEqual({ ok: true, url: LIVE });
  });

  it('accepts postgresql://', () => {
    const url = LIVE.replace('postgres://', 'postgresql://');
    expect(check(url)).toEqual({ ok: true, url });
  });

  it.each([
    [`DATABASE_URL="${LIVE}"`],
    [`DIRECT_URL='${LIVE}'`],
    [`export DATABASE_URL=${LIVE}`],
    [`  "${LIVE}"\r\n`],
    [`\t${LIVE} `],
  ])('strips what a copied env line adds: %s', (input) => {
    expect(check(input)).toEqual({ ok: true, url: LIVE });
  });

  it('refuses nothing entered', () => {
    expect(check('  \n')).toEqual({ ok: false, error: 'Nothing entered.' });
  });

  it.each([
    'prisma+postgres://accelerate.prisma-data.net/?api_key=abc',
    'mysql://user:pw@host/db',
    'db.prisma.io:5432',
    '"postgres://user:pw@db.prisma.io:5432/',
  ])('refuses a string that is not postgres://: %s', (input) => {
    const result = check(input);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/postgres:\/\//);
  });

  it.each([
    'pooled.db.prisma.io',
    'POOLED.db.prisma.io',
    'Pooled.DB.prisma.io',
  ])('refuses a pooled string (host %s)', (host) => {
    const result = check(LIVE.replace('db.prisma.io', host));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/pooled/);
  });

  it('refuses a known test-database string, however it was pasted', () => {
    for (const input of [TEST, `DATABASE_URL="${TEST}"`]) {
      const result = check(input);
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error).toMatch(/test database/);
    }
  });

  it('never repeats the string or its password in a refusal', () => {
    for (const input of [
      'prisma+postgres://accelerate.prisma-data.net/?api_key=s3cret',
      LIVE.replace('db.prisma.io', 'pooled.db.prisma.io'),
      TEST,
      'postgres://user:s3cret@[bad',
    ]) {
      const result = check(input);
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error).not.toMatch(/s3cret|t3st|api_key/);
    }
  });

  it('refuses a string that does not parse', () => {
    const result = check('postgres://user:s3cret@[bad');
    expect(result.ok).toBe(false);
  });
});
