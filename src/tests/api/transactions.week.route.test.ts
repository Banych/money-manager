import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getAuthSession, getWeekTotals } = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  getWeekTotals: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/time-zone-server', () => ({
  getRequestTimeZone: async () => 'Europe/Berlin',
}));
vi.mock('@/lib/queries/transactions', () => ({ getWeekTotals }));

import { GET } from '@/app/api/transactions/week/route';

const get = (query: string) =>
  GET(new Request(`http://localhost/api/transactions/week?${query}`) as never);

beforeEach(() => {
  vi.clearAllMocks();
  getAuthSession.mockResolvedValue({
    user: { id: 'user-1', householdId: 'household-1' },
  });
  getWeekTotals.mockResolvedValue({
    week: '2026-11-30',
    type: 'EXPENSE',
    days: [],
  });
});

describe('GET /api/transactions/week', () => {
  it('answers 401 signed out', async () => {
    getAuthSession.mockResolvedValue(null);
    const res = await get('week=2026-12-03');
    expect(res.status).toBe(401);
    expect(getWeekTotals).not.toHaveBeenCalled();
  });

  it("reads the day's week for the session's household, in the cookie's zone", async () => {
    const res = await get(
      'week=2026-12-03&type=EXPENSE&category=Bills&currency=EUR&search=x&householdId=other'
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      week: '2026-11-30',
      type: 'EXPENSE',
      days: [],
    });
    expect(getWeekTotals).toHaveBeenCalledWith({
      week: '2026-11-30',
      type: 'EXPENSE',
      category: 'Bills',
      currency: 'EUR',
      search: 'x',
      householdId: 'household-1',
      timeZone: 'Europe/Berlin',
    });
  });

  it.each([
    '',
    'week=2026-02-30',
    'week=tomorrow',
    'week=2026-12-03&type=GIFT',
  ])('answers 400 to %j', async (query) => {
    const res = await get(query);
    expect(res.status).toBe(400);
    expect(getWeekTotals).not.toHaveBeenCalled();
  });

  it('answers 500 without the error when the read fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getWeekTotals.mockRejectedValue(new Error('db down: secret'));
    const res = await get('week=2026-12-03');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Failed to fetch week totals' });
  });
});
