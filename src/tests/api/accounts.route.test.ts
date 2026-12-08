import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { create, getAuthSession } = vi.hoisted(() => ({
  create: vi.fn(),
  getAuthSession: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/db', () => ({ db: { financialAccount: { create } } }));

import { POST } from '@/app/api/accounts/route';

const post = (body: unknown) =>
  POST(
    new Request('http://localhost/api/accounts', {
      method: 'POST',
      body: JSON.stringify(body),
    })
  );

beforeEach(() => {
  create.mockReset();
  getAuthSession.mockResolvedValue({
    user: { id: 'user-1', householdId: 'household-1' },
  });
});

describe('POST /api/accounts', () => {
  it('answers 400 with field errors for invalid data', async () => {
    const response = await post({ name: 'ab', balance: 10 });

    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toBe('Invalid data provided');
    expect(json.details.fieldErrors.name).toEqual([
      'Name must be at least 3 characters long',
    ]);
    expect(create).not.toHaveBeenCalled();
  });

  it('answers 400 for a negative cash balance', async () => {
    const response = await post({ name: 'Wallet', balance: -5 });

    expect(response.status).toBe(400);
    expect((await response.json()).details.fieldErrors.balance).toEqual([
      'Cash and prepaid accounts cannot have negative balances',
    ]);
    expect(create).not.toHaveBeenCalled();
  });

  it('creates a valid account for the signed-in user', async () => {
    create.mockResolvedValue({ id: 'account-1' });

    const response = await post({ name: 'Wallet', balance: 10.005 });

    expect(response.status).toBe(201);
    expect(create).toHaveBeenCalledWith({
      data: {
        name: 'Wallet',
        balance: 10.01,
        openingBalance: 10.01,
        currency: 'EUR',
        type: 'CASH',
        householdId: 'household-1',
        userId: 'user-1',
      },
    });
  });

  it('answers 400 to a malformed JSON body', async () => {
    const response = await POST(
      new Request('http://localhost/api/accounts', {
        method: 'POST',
        body: '{not json',
      })
    );

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe('Invalid JSON in request body');
    expect(create).not.toHaveBeenCalled();
  });

  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await post({ name: 'Wallet', balance: 10 })).status).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });
});

describe('POST /api/accounts money', () => {
  it('answers with balances as JSON numbers', async () => {
    const { Prisma } = await import('@/generated/prisma');
    create.mockResolvedValue({
      id: 'account-1',
      balance: new Prisma.Decimal('10.50'),
      openingBalance: new Prisma.Decimal('10.50'),
    });

    const response = await post({ name: 'Wallet', balance: 10.5 });

    expect(await response.json()).toEqual({
      id: 'account-1',
      balance: 10.5,
      openingBalance: 10.5,
    });
  });

  it('answers 400 for a balance past the cap', async () => {
    const response = await post({
      name: 'Card',
      type: 'CREDIT_CARD',
      balance: 1_000_000_000.01,
    });

    expect(response.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });
});

describe('POST /api/accounts, a failed write', () => {
  it('logs the error in production too and answers 500', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    create.mockRejectedValue(new Error('connection lost'));

    const response = await post({
      name: 'Wallet',
      balance: 5,
      currency: 'EUR',
      type: 'CASH',
    });

    expect(response.status).toBe(500);
    expect(logged).toHaveBeenCalledWith(
      'Error creating account:',
      expect.any(Error)
    );
  });
});

// A failed assertion must not leave production env or a muted console.error
// to the tests after it.
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
