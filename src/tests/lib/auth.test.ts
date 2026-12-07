import { authConfig, getAuthSession } from '@/lib/auth';
import { resolveHouseholdId } from '@/lib/household';
import { getServerSession, type Session } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/household', () => ({ resolveHouseholdId: vi.fn() }));

vi.mock('next-auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next-auth')>()),
  getServerSession: vi.fn(),
}));

const original = process.env.ALLOWED_EMAILS;

beforeEach(() => {
  process.env.ALLOWED_EMAILS = 'vlad@example.com, partner@example.com';
});

afterEach(() => {
  if (original === undefined) {
    delete process.env.ALLOWED_EMAILS;
  } else {
    process.env.ALLOWED_EMAILS = original;
  }
  vi.mocked(getServerSession).mockReset();
  vi.mocked(resolveHouseholdId).mockReset();
});

const signIn = (email: string, emailVerified: boolean) =>
  authConfig.callbacks!.signIn!({
    account: { provider: 'google' },
    profile: { email, email_verified: emailVerified },
    user: { id: 'u1', email },
  } as never);

describe('authConfig', () => {
  it('sends sign-in errors to the sign-in page', () => {
    expect(authConfig.pages?.error).toBe('/auth/signin');
    expect(authConfig.pages?.signIn).toBe('/auth/signin');
  });

  describe('signIn callback', () => {
    it('allows a listed, verified Google account', async () => {
      expect(await signIn('Partner@Example.com', true)).toBe(true);
    });

    it('refuses an account that is not listed', async () => {
      expect(await signIn('stranger@example.com', true)).toBe(false);
    });

    it('refuses a listed account whose email is not verified', async () => {
      expect(await signIn('vlad@example.com', false)).toBe(false);
    });

    it('refuses everyone when ALLOWED_EMAILS is unset', async () => {
      delete process.env.ALLOWED_EMAILS;
      expect(await signIn('vlad@example.com', true)).toBe(false);
    });
  });

  describe('redirect callback', () => {
    const baseUrl = 'https://money.example.com';
    const redirect = (url: string) =>
      authConfig.callbacks!.redirect!({ url, baseUrl });

    it('keeps a same-origin path or URL', async () => {
      expect(await redirect('/shopping')).toBe(`${baseUrl}/shopping`);
      expect(await redirect(`${baseUrl}/reports`)).toBe(`${baseUrl}/reports`);
    });

    // A blob: URL reports the origin inside it, so the origin check alone
    // let it through.
    it.each([
      `blob:${baseUrl}/0b6a1c2e-1111-2222-3333-444455556666`,
      'https://evil.example.com/dashboard',
      'not a url',
    ])('sends %s to the dashboard', async (url) => {
      expect(await redirect(url)).toBe(`${baseUrl}/dashboard`);
    });
  });

  describe('session callback', () => {
    const base = {
      expires: '2027-01-01T00:00:00.000Z',
      user: { name: 'Vlad', email: 'vlad@example.com', image: null },
    } as unknown as Session;
    const token = (email: string) =>
      ({
        id: 'u1',
        householdId: 'h1',
        email,
        name: 'Vlad',
        role: 'USER',
      }) as JWT;
    const session = (email: string, overrides: Partial<JWT> = {}) =>
      authConfig.callbacks!.session!({
        session: structuredClone(base),
        token: { ...token(email), ...overrides },
      } as never) as Promise<Session>;

    it('fills the user and household for a listed email', async () => {
      const result = await session('vlad@example.com');
      expect(result.user).toMatchObject({
        id: 'u1',
        householdId: 'h1',
        email: 'vlad@example.com',
      });
    });

    it('drops the user while the token has no household', async () => {
      const result = await session('vlad@example.com', {
        householdId: undefined,
      });
      expect(result).toEqual({ expires: base.expires });
    });

    it('drops the user once the email is no longer listed', async () => {
      process.env.ALLOWED_EMAILS = 'partner@example.com';
      const result = await session('vlad@example.com');
      expect(result).toEqual({ expires: base.expires });
      expect(result.user).toBeUndefined();
    });
  });

  describe('jwt callback', () => {
    const jwt = (token: Partial<JWT>) =>
      authConfig.callbacks!.jwt!({ token } as never) as Promise<JWT>;

    it('keeps a household the token already has, without a lookup', async () => {
      const result = await jwt({ id: 'u1', householdId: 'h1' });
      expect(result.householdId).toBe('h1');
      expect(resolveHouseholdId).not.toHaveBeenCalled();
    });

    it('copies the household the user row has or joins', async () => {
      vi.mocked(resolveHouseholdId).mockResolvedValue('h1');
      const result = await jwt({ id: 'u1' });
      expect(resolveHouseholdId).toHaveBeenCalledWith(expect.anything(), 'u1');
      expect(result.householdId).toBe('h1');
    });

    it('leaves the token without a household when the row cannot join', async () => {
      vi.mocked(resolveHouseholdId).mockResolvedValue(null);
      const result = await jwt({ id: 'u1' });
      expect(result.householdId).toBeUndefined();
    });
  });
});

describe('getAuthSession', () => {
  const withSession = (user: Partial<Session['user']> | undefined) =>
    vi.mocked(getServerSession).mockResolvedValue({
      expires: '2027-01-01T00:00:00.000Z',
      user,
    } as Session);

  it('returns the session of a listed user', async () => {
    withSession({ id: 'u1', householdId: 'h1', email: 'vlad@example.com' });
    expect(await getAuthSession()).toMatchObject({ user: { id: 'u1' } });
  });

  it('returns null once the email is removed from ALLOWED_EMAILS', async () => {
    withSession({ id: 'u1', householdId: 'h1', email: 'vlad@example.com' });
    process.env.ALLOWED_EMAILS = 'partner@example.com';
    expect(await getAuthSession()).toBeNull();
  });

  it('returns null for a session without a household', async () => {
    withSession({ id: 'u1', email: 'vlad@example.com' });
    expect(await getAuthSession()).toBeNull();
  });

  it('returns null for a session without user.id', async () => {
    withSession({ householdId: 'h1', email: 'vlad@example.com' });
    expect(await getAuthSession()).toBeNull();
  });

  it('returns null for a session without a user', async () => {
    withSession(undefined);
    expect(await getAuthSession()).toBeNull();
  });
});
