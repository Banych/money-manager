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
import { DELETE, GET, PUT } from '@/app/api/transfers/[id]/route';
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

const params = { params: Promise.resolve({ id: 'tr1' }) };
const url = 'http://localhost/api/transfers/tr1';
const get = () => GET(new Request(url) as never, params);
const put = (raw: unknown) =>
  PUT(
    new Request(url, {
      method: 'PUT',
      body: typeof raw === 'string' ? raw : JSON.stringify(raw),
    }) as never,
    params
  );
const del = () =>
  DELETE(new Request(url, { method: 'DELETE' }) as never, params);

beforeEach(() => {
  vi.clearAllMocks();
  getAuthSession.mockResolvedValue({
    user: { id: 'user-1', householdId: 'household-1' },
  });
  getTransfer.mockResolvedValue(transferJson);
  updateTransfer.mockResolvedValue(transferJson);
  deleteTransfer.mockResolvedValue(undefined);
});

describe('the transfer route signed out', () => {
  it('answers 401 to GET, PUT and DELETE', async () => {
    getAuthSession.mockResolvedValue(null);
    expect((await get()).status).toBe(401);
    expect((await put({ amount: 1 })).status).toBe(401);
    expect((await del()).status).toBe(401);
    expect(updateTransfer).not.toHaveBeenCalled();
    expect(deleteTransfer).not.toHaveBeenCalled();
  });
});

describe('GET /api/transfers/[id]', () => {
  it("reads it in the session's household", async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(transferJson);
    expect(getTransfer).toHaveBeenCalledWith('tr1', 'household-1');
  });

  it("answers 404 for another household's transfer", async () => {
    getTransfer.mockResolvedValue(null);
    expect((await get()).status).toBe(404);
  });
});

describe('PUT /api/transfers/[id]', () => {
  it('answers 400 to a body that is not JSON', async () => {
    expect((await put('{')).status).toBe(400);
    expect(updateTransfer).not.toHaveBeenCalled();
  });

  it('answers 400 with details to a zero amount', async () => {
    const response = await put({ amount: 0 });
    expect(response.status).toBe(400);
    expect((await response.json()).details).toBeDefined();
  });

  it('edits it, a cleared note as null', async () => {
    const response = await put({ amount: 50, description: '' });
    expect(response.status).toBe(200);
    expect(updateTransfer).toHaveBeenCalledWith(db, {
      householdId: 'household-1',
      id: 'tr1',
      input: { amount: 50, description: null },
    });
  });

  it.each([
    [new TransferNotFoundError(), 404],
    [new TransferInvalidError('The other side of this transfer is gone'), 400],
    [new TransferChangedError(), 409],
  ])('answers %s with its status', async (error, status) => {
    updateTransfer.mockRejectedValue(error);
    expect((await put({ amount: 5 })).status).toBe(status);
  });

  it('answers 409 TransferChanged when an account delete won', async () => {
    updateTransfer.mockRejectedValue(new TransferChangedError());
    expect(await (await put({ amount: 5 })).json()).toEqual({
      error: 'TransferChanged',
    });
  });
});

describe('DELETE /api/transfers/[id]', () => {
  it('deletes it and answers 204', async () => {
    const response = await del();
    expect(response.status).toBe(204);
    expect(deleteTransfer).toHaveBeenCalledWith(db, {
      householdId: 'household-1',
      id: 'tr1',
    });
  });

  it('answers 404 and 409 from the delete', async () => {
    deleteTransfer.mockRejectedValueOnce(new TransferNotFoundError());
    expect((await del()).status).toBe(404);
    deleteTransfer.mockRejectedValueOnce(new TransferChangedError());
    expect((await del()).status).toBe(409);
  });
});
