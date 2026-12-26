import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  getAuthSession,
  createTransfer,
  updateTransfer,
  deleteTransfer,
  getTransfer,
  findTransferByClientId,
} = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  createTransfer: vi.fn(),
  updateTransfer: vi.fn(),
  deleteTransfer: vi.fn(),
  getTransfer: vi.fn(),
  findTransferByClientId: vi.fn(),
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
vi.mock('@/lib/queries/transfers', () => ({
  getTransfer,
  findTransferByClientId,
}));

import { Prisma } from '@/generated/prisma';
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
  findTransferByClientId.mockResolvedValue(null);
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

  describe('with a clientId', () => {
    const sent = { ...body, clientId: 'c1' };
    const duplicate = () =>
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      });

    it('creates a transfer whose id is new', async () => {
      const response = await post(sent);
      expect(response.status).toBe(201);
      expect(findTransferByClientId).toHaveBeenCalledWith({
        householdId: 'household-1',
        userId: 'user-1',
        clientId: 'c1',
      });
      expect(createTransfer.mock.calls[0][1].input.clientId).toBe('c1');
    });

    it('answers a resend with the stored transfer, writing nothing', async () => {
      findTransferByClientId.mockResolvedValue(transferJson);
      const response = await post(sent);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(transferJson);
      expect(createTransfer).not.toHaveBeenCalled();
    });

    it('answers the loser of a race with the transfer the other send stored', async () => {
      createTransfer.mockRejectedValue(duplicate());
      findTransferByClientId
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(transferJson);
      const response = await post(sent);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(transferJson);
    });

    // Prisma answers a commit slower than its time limit with P2028 although
    // Postgres saved it, and a cut connection with P1017.
    it.each(['P2028', 'P1017'])(
      'answers a transfer saved despite %s with the stored one, logging it',
      async (code) => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        const error = new Prisma.PrismaClientKnownRequestError('Too slow', {
          code,
          clientVersion: 'test',
        });
        createTransfer.mockRejectedValue(error);
        findTransferByClientId
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(transferJson);
        const response = await post(sent);
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual(transferJson);
        expect(log).toHaveBeenCalledWith(expect.any(String), error);
        log.mockRestore();
      }
    );

    it('answers 500, logging the first error, when the re-read fails too', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const error = new Error('too slow');
      createTransfer.mockRejectedValue(error);
      findTransferByClientId
        .mockResolvedValueOnce(null)
        .mockRejectedValueOnce(new Error('no connection'));
      expect((await post(sent)).status).toBe(500);
      expect(log).toHaveBeenCalledWith(expect.any(String), error);
      log.mockRestore();
    });

    it('keeps a refusal when nothing is stored', async () => {
      createTransfer.mockRejectedValue(
        new TransferNotFoundError('Account not found')
      );
      expect((await post(sent)).status).toBe(404);
    });

    it('answers 500 when the id is an ordinary entry’s', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      createTransfer.mockRejectedValue(duplicate());
      expect((await post(sent)).status).toBe(500);
    });

    it('answers 400 to an empty id', async () => {
      expect((await post({ ...body, clientId: '' })).status).toBe(400);
      expect(createTransfer).not.toHaveBeenCalled();
    });
  });

  it('looks nothing up without a clientId', async () => {
    await post(body);
    expect(findTransferByClientId).not.toHaveBeenCalled();
  });

  it('answers 500 without the error text, looking nothing up without an id', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    createTransfer.mockRejectedValue(new Error('secret detail'));
    const response = await post(body);
    expect(response.status).toBe(500);
    expect(findTransferByClientId).not.toHaveBeenCalled();
    expect(JSON.stringify(await response.json())).not.toContain('secret');
  });
});
