import { describe, expect, it } from 'vitest';

import { signInReturningTo, toSafeCallbackPath } from '@/lib/callback-url';

const origin = 'https://money.example.com';

describe('toSafeCallbackPath', () => {
  it.each([
    ['/accounts', '/accounts'],
    ['/transactions?page=2#latest', '/transactions?page=2#latest'],
    ['accounts/new', '/accounts/new'],
    [`${origin}/dashboard?tab=month`, '/dashboard?tab=month'],
    // Encoded slashes stay in the path, so the result stays same-origin.
    ['/%2F%2Fevil.com', '/%2F%2Fevil.com'],
  ])('keeps the same-origin path %s', (input, expected) => {
    expect(toSafeCallbackPath(input, origin)).toBe(expected);
  });

  it.each([
    'https://evil.com/accounts',
    'http://money.example.com/accounts',
    'https://money.example.com:8443/accounts',
    '//evil.com',
    '/\\evil.com',
    '\\\\evil.com',
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    `blob:${origin}/0b1c`,
  ])('falls back for %s', (input) => {
    expect(toSafeCallbackPath(input, origin)).toBe('/');
  });

  it('collapses leading slashes so the path cannot turn protocol-relative', () => {
    expect(toSafeCallbackPath(`${origin}//evil.com/x`, origin)).toBe(
      '/evil.com/x'
    );
  });

  it.each([null, undefined, ''])('falls back for %s', (input) => {
    expect(toSafeCallbackPath(input, origin)).toBe('/');
  });

  it('falls back when the URL cannot be parsed', () => {
    expect(toSafeCallbackPath('http://[::1', origin)).toBe('/');
  });

  it('uses the given fallback', () => {
    expect(toSafeCallbackPath('//evil.com', origin, '/dashboard')).toBe(
      '/dashboard'
    );
  });
});

describe('signInReturningTo', () => {
  it('sends the sign-in page back to the path, query included', () => {
    const href = signInReturningTo('/transactions/new?type=EXPENSE');
    expect(href).toBe(
      '/auth/signin?callbackUrl=%2Ftransactions%2Fnew%3Ftype%3DEXPENSE'
    );
    const callbackUrl = new URL(href, origin).searchParams.get('callbackUrl');
    expect(toSafeCallbackPath(callbackUrl, origin)).toBe(
      '/transactions/new?type=EXPENSE'
    );
  });
});
