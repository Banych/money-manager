import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  getAuthSession,
  createTransfer,
  updateTransfer,
  deleteTransfer,
  getTransfer,
} = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  createTransfer: vi.fn(),
  updateTransfer: vi.fn(),
  deleteTransfer: vi.fn(),
  getTransfer: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/db', () => ({ db: { marker: 'db' } }));
vi.mock('@/lib/transfers/transfers', async (importOriginal) => ({
  // The error classes stay real, so the route's instanceof checks hold.
  ...(await importOriginal<typeof import('@/lib/transfers/transfers')>()),
  createTransfer,
  updateTransfer,
  deleteTransfer,
}));
vi.mock('@/lib/queries/transfers', () => ({ getTransfer }));

import { db } from '@/lib/db';
import { POST } from '@/app/api/transfers/route';
import {
  TransferChangedError,
  TransferInvalidError,
  TransferNotFoundError,
} from '@/lib/transfers/transfers';

const transferJson = {
  id: 'tr1',
  date: '2026-12-05T10:00:00.000Z',
  description: null,
  by: 'Vlad',
  out: {
    transactionId: 's1',
    accountId: 'a1',
    accountName: 'Card',
    currency: 'EUR',
    amount: 100,
  },
  in: {
    transactionId: 's2',
    accountId: 'b2',
    accountName: 'Cash',
    currency: 'EUR',
    amount: 100,
  },
};

const body = {
  fromAccountId: 'a1',
  toAccountId: 'b2',
  amount: 100,
  date: '2026-12-05T10:00:00.000Z',
};

const post = (raw: unknown) =>
  POST(
    new Request('http://localhost/api/transfers', {
      method: 'POST',
      body: typeof raw === 'string' ? raw : JSON.stringify(raw),
    }) as never
  );

beforeEach(() => {
  vi.clearAllMocks();
  getAuthSession.mockResolvedValue({
    user: { id: 'user-1', householdId: 'household-1' },
  });
  createTransfer.mockResolvedValue(transferJson);
});

describe('POST /api/transfers', () => {
  it('answers 401 signed out', async () => {
    getAuthSession.mockResolvedValue(null);
    expect((await post(body)).status).toBe(401);
    expect(createTransfer).not.toHaveBeenCalled();
  });

  it('answers 400 to a body that is not JSON', async () => {
    const response = await post('{');
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'Invalid JSON in request body',
    });
  });

  it('answers 400 with details for the same account twice', async () => {
    const response = await post({ ...body, toAccountId: 'a1' });
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toBe('Invalid data');
    expect(json.details.fieldErrors.toAccountId).toEqual([
      'Pick two different accounts',
    ]);
    expect(createTransfer).not.toHaveBeenCalled();
  });

  it("creates it in the session's household, ignoring one in the body", async () => {
    const response = await post({ ...body, householdId: 'other' });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(transferJson);
    expect(createTransfer).toHaveBeenCalledWith(db, {
      householdId: 'household-1',
      userId: 'user-1',
      input: { ...body, description: undefined },
    });
  });

  it.each([
    [
      new TransferNotFoundError('Account not found'),
      404,
      { error: 'Account not found' },
    ],
    [
      new TransferInvalidError('Type the amount received in PLN'),
      400,
      { error: 'Type the amount received in PLN' },
    ],
    [new TransferChangedError(), 409, { error: 'TransferChanged' }],
  ])('answers %s with its status', async (error, status, json) => {
    createTransfer.mockRejectedValue(error);
    const response = await post(body);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual(json);
  });

  it('answers 500 without the error text', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    createTransfer.mockRejectedValue(new Error('secret detail'));
    const response = await post(body);
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain('secret');
  });
});
