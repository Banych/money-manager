import { isAllowedEmail } from '@/lib/allowlist';
import { afterEach, describe, expect, it } from 'vitest';

const original = process.env.ALLOWED_EMAILS;

afterEach(() => {
  if (original === undefined) {
    delete process.env.ALLOWED_EMAILS;
  } else {
    process.env.ALLOWED_EMAILS = original;
  }
});

describe('isAllowedEmail', () => {
  it('accepts a listed address and refuses another', () => {
    process.env.ALLOWED_EMAILS = 'a@example.com,b@example.com';
    expect(isAllowedEmail('b@example.com')).toBe(true);
    expect(isAllowedEmail('c@example.com')).toBe(false);
  });

  it('ignores case and spaces on both sides', () => {
    process.env.ALLOWED_EMAILS = ' A@Example.com , b@example.com ';
    expect(isAllowedEmail('a@example.COM')).toBe(true);
    expect(isAllowedEmail('  b@example.com ')).toBe(true);
  });

  it('refuses everyone when the variable is unset or empty', () => {
    delete process.env.ALLOWED_EMAILS;
    expect(isAllowedEmail('a@example.com')).toBe(false);
    process.env.ALLOWED_EMAILS = '';
    expect(isAllowedEmail('a@example.com')).toBe(false);
    process.env.ALLOWED_EMAILS = ' , ';
    expect(isAllowedEmail('a@example.com')).toBe(false);
  });

  it('drops empty entries, so a trailing comma allows no empty email', () => {
    process.env.ALLOWED_EMAILS = 'a@example.com,';
    expect(isAllowedEmail('')).toBe(false);
    expect(isAllowedEmail('   ')).toBe(false);
    expect(isAllowedEmail(null)).toBe(false);
    expect(isAllowedEmail(undefined)).toBe(false);
    expect(isAllowedEmail('a@example.com')).toBe(true);
  });

  it('reads the variable on every call', () => {
    process.env.ALLOWED_EMAILS = 'a@example.com';
    expect(isAllowedEmail('a@example.com')).toBe(true);
    process.env.ALLOWED_EMAILS = 'b@example.com';
    expect(isAllowedEmail('a@example.com')).toBe(false);
  });
});
