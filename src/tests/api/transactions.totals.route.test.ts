import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getTransactionTotals, getAuthSession } = vi.hoisted(() => ({
  getTransactionTotals: vi.fn(),
  getAuthSession: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/queries/transactions', () => ({ getTransactionTotals }));

import { GET } from '@/app/api/transactions/totals/route';
import { NextRequest } from 'next/server';

const get = (query: string) =>
  GET(new NextRequest(`http://localhost/api/transactions/totals?${query}`));

const from = '2026-12-01T00:00:00.000Z';
const to = '2026-12-31T23:59:59.000Z';

beforeEach(() => {
  getTransactionTotals.mockReset();
  getAuthSession.mockResolvedValue({
    user: { id: 'user-1', householdId: 'household-1' },
  });
});

describe('GET /api/transactions/totals', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    const response = await get(`from=${from}&to=${to}`);

    expect(response.status).toBe(401);
    expect(getTransactionTotals).not.toHaveBeenCalled();
  });

  it.each([
    ['without from', `to=${to}`],
    ['without to', `from=${from}`],
    ['with an invalid date', `from=soon&to=${to}`],
    ['with from after to', `from=${to}&to=${from}`],
  ])('answers 400 %s', async (_case, query) => {
    const response = await get(query);

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe('Invalid query params');
    expect(getTransactionTotals).not.toHaveBeenCalled();
  });

  it("returns the signed-in user's totals for the period", async () => {
    const totals = {
      count: 21,
      currencies: [{ currency: 'EUR', income: 0, expenses: 210, count: 21 }],
    };
    getTransactionTotals.mockResolvedValue(totals);

    const response = await get(
      `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(totals);
    expect(getTransactionTotals).toHaveBeenCalledWith({
      householdId: 'household-1',
      from: new Date(from),
      to: new Date(to),
    });
  });

  it('answers 500 without details when the query fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getTransactionTotals.mockRejectedValue(new Error('db down'));

    const response = await get(`from=${from}&to=${to}`);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: 'Failed to fetch transaction totals',
    });
  });
});
