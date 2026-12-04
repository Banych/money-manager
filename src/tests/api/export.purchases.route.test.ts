import { Prisma } from '@/generated/prisma';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findMany, getAuthSession } = vi.hoisted(() => ({
  findMany: vi.fn(),
  getAuthSession: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/db', () => ({ db: { purchaseLine: { findMany } } }));

import { GET } from '@/app/api/export/purchases/route';

const lines = async (response: Response) => {
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  return new TextDecoder().decode(bytes).split('\r\n');
};

const row = (overrides: Record<string, unknown> = {}) => ({
  id: 'line-1',
  quantity: new Prisma.Decimal('0.125'),
  unit: 'KG',
  price: new Prisma.Decimal('20.5'),
  tripId: 'trip-1',
  product: {
    brand: 'Brand A',
    name: 'marinated',
    tags: ['premium', 'bio'],
    kind: { name: 'Chicken wings', category: { name: 'Meat & fish' } },
  },
  trip: {
    createdAt: new Date('2026-12-03T18:00:00.000Z'),
    shop: { name: 'Shop X' },
    transaction: {
      id: 'tx-1',
      date: new Date('2026-12-03T17:55:00.000Z'),
      account: { currency: 'EUR' },
    },
  },
  ...overrides,
});

beforeEach(() => {
  findMany.mockReset();
  getAuthSession.mockResolvedValue({
    user: { id: 'u', householdId: 'household-1' },
  });
});

describe('GET /api/export/purchases', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await GET()).status).toBe(401);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("exports the household's purchase lines as CSV", async () => {
    findMany.mockResolvedValue([row()]);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toMatch(
      /money-manager-purchases-\d{4}-\d{2}-\d{2}\.csv/
    );
    expect(findMany.mock.calls[0][0].where).toEqual({
      householdId: 'household-1',
    });
    expect(findMany.mock.calls[0][0].orderBy).toEqual([
      { trip: { createdAt: 'asc' } },
      { tripId: 'asc' },
      { id: 'asc' },
    ]);
    const [header, first, end] = await lines(response);
    expect(header).toBe(
      'id,date,shop,kind,category,brand,product,tags,quantity,unit,price,currency,tripId,transactionId'
    );
    expect(first).toBe(
      'line-1,2026-12-03T17:55:00.000Z,Shop X,Chicken wings,Meat & fish,Brand A,marinated,"premium; bio",0.125,KG,20.50,EUR,trip-1,tx-1'
    );
    expect(end).toBe('');
  });

  it('keeps a brand starting with = as text', async () => {
    findMany.mockResolvedValue([
      row({ product: { ...row().product, brand: '=1+1' } }),
    ]);

    const [, first] = await lines(await GET());

    expect(first).toContain(",'=1+1,");
  });

  it('exports a line whose payment was deleted with the trip date and no currency', async () => {
    findMany.mockResolvedValue([
      row({
        quantity: null,
        unit: null,
        price: null,
        trip: { ...row().trip, transaction: null },
      }),
    ]);

    const [, first] = await lines(await GET());

    expect(first).toBe(
      'line-1,2026-12-03T18:00:00.000Z,Shop X,Chicken wings,Meat & fish,Brand A,marinated,"premium; bio",,,,,trip-1,'
    );
  });
});
