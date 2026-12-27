import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ShoppingConflictError,
  ShoppingInvalidError,
  ShoppingNotFoundError,
} from '@/lib/shopping/errors';

const m = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  finishTrip: vi.fn(),
  undoTrip: vi.fn(),
  getPendingTrips: vi.fn(),
  getTripReceipt: vi.fn(),
  getAttachableExpenses: vi.fn(),
  addLine: vi.fn(),
  updateLine: vi.fn(),
  deleteLine: vi.fn(),
  db: { shop: { findMany: vi.fn() }, product: { findMany: vi.fn() } },
}));

vi.mock('@/lib/auth', () => ({ getAuthSession: m.getAuthSession }));
vi.mock('@/lib/db', () => ({ db: m.db }));
vi.mock('@/lib/shopping/trips', () => ({
  finishTrip: m.finishTrip,
  undoTrip: m.undoTrip,
}));
vi.mock('@/lib/shopping/lines', () => ({
  addLine: m.addLine,
  updateLine: m.updateLine,
  deleteLine: m.deleteLine,
}));
vi.mock('@/lib/queries/shopping-trips', () => ({
  getPendingTrips: m.getPendingTrips,
  getTripReceipt: m.getTripReceipt,
  getAttachableExpenses: m.getAttachableExpenses,
}));

import * as expensesRoute from '@/app/api/shopping/expenses/route';
import * as lineRoute from '@/app/api/shopping/lines/[id]/route';
import * as productsRoute from '@/app/api/shopping/products/route';
import * as shopsRoute from '@/app/api/shopping/shops/route';
import * as tripLinesRoute from '@/app/api/shopping/trips/[id]/lines/route';
import * as tripRoute from '@/app/api/shopping/trips/[id]/route';
import * as tripsRoute from '@/app/api/shopping/trips/route';

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (url: string, method = 'GET', body?: unknown) =>
  new NextRequest(`http://localhost${url}`, {
    method,
    body:
      body === undefined
        ? undefined
        : typeof body === 'string'
          ? body
          : JSON.stringify(body),
  });
const now = () => new Date().toISOString();

beforeEach(() => {
  for (const f of [
    m.getAuthSession,
    m.finishTrip,
    m.undoTrip,
    m.getPendingTrips,
    m.getTripReceipt,
    m.getAttachableExpenses,
    m.addLine,
    m.updateLine,
    m.deleteLine,
    m.db.shop.findMany,
    m.db.product.findMany,
  ])
    f.mockReset();
  m.getAuthSession.mockResolvedValue({ user: { id: 'me', householdId: 'h' } });
});

describe('every shopping trip route', () => {
  it('answers 401 when signed out and calls nothing', async () => {
    m.getAuthSession.mockResolvedValue(null);
    const responses = await Promise.all([
      tripsRoute.GET(),
      tripsRoute.POST(req('/api/shopping/trips', 'POST', {})),
      tripRoute.GET(req('/x'), ctx('t')),
      tripRoute.DELETE(req('/x', 'DELETE'), ctx('t')),
      tripLinesRoute.POST(req('/x', 'POST', {}), ctx('t')),
      lineRoute.PATCH(req('/x', 'PATCH', {}), ctx('l')),
      lineRoute.DELETE(req('/x', 'DELETE'), ctx('l')),
      shopsRoute.GET(),
      productsRoute.GET(req('/api/shopping/products?kindId=k')),
      expensesRoute.GET(),
    ]);
    expect(responses.map((r) => r.status)).toEqual(Array(10).fill(401));
    for (const f of [
      m.finishTrip,
      m.undoTrip,
      m.addLine,
      m.updateLine,
      m.deleteLine,
      m.getTripReceipt,
    ]) {
      expect(f).not.toHaveBeenCalled();
    }
  });
});

describe('POST /api/shopping/trips', () => {
  const body = {
    shopName: 'Lidl',
    payment: { mode: 'log', accountId: 'acc-1', amount: 10, date: now() },
  };

  it('finishes the trip for the session user: 201 with the id', async () => {
    m.finishTrip.mockResolvedValue({ tripId: 'trip-1', created: true });

    const response = await tripsRoute.POST(
      req('/api/shopping/trips', 'POST', body)
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: 'trip-1' });
    expect(m.finishTrip.mock.calls[0][1]).toMatchObject({
      householdId: 'h',
      userId: 'me',
      input: { shopName: 'Lidl' },
    });
  });

  it('answers 200 for a resend, with what the stored trip holds', async () => {
    const stored = {
      shopName: 'Lidl',
      payment: {
        transactionId: 'tx-1',
        logged: true,
        amount: 12.3,
        account: { id: 'acc-1', name: 'Cash', currency: 'EUR' },
      },
    };
    m.finishTrip.mockResolvedValue({
      tripId: 'trip-0',
      created: false,
      stored,
    });

    const response = await tripsRoute.POST(
      req('/api/shopping/trips', 'POST', body)
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: 'trip-0', stored });
  });

  it('answers 400 for bad JSON and bad data', async () => {
    expect(
      (await tripsRoute.POST(req('/api/shopping/trips', 'POST', '{x'))).status
    ).toBe(400);
    const bad = await tripsRoute.POST(
      req('/api/shopping/trips', 'POST', {
        payment: { mode: 'attach', transactionId: 't' },
      })
    );
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe('Invalid data provided');
    expect(m.finishTrip).not.toHaveBeenCalled();
  });

  it('maps the helper errors to 404, 409 and 400', async () => {
    m.finishTrip.mockRejectedValueOnce(
      new ShoppingNotFoundError('Account not found')
    );
    m.finishTrip.mockRejectedValueOnce(
      new ShoppingConflictError('Nothing ticked')
    );
    m.finishTrip.mockRejectedValueOnce(
      new ShoppingInvalidError('Only an expense can pay for a trip')
    );
    m.finishTrip.mockRejectedValueOnce(new Error('boom'));

    const statuses = [];
    for (let i = 0; i < 4; i++) {
      const r = await tripsRoute.POST(req('/api/shopping/trips', 'POST', body));
      statuses.push([r.status, (await r.json()).error]);
    }
    expect(statuses).toEqual([
      [404, 'Account not found'],
      [409, 'Nothing ticked'],
      [400, 'Only an expense can pay for a trip'],
      [500, 'Internal Server Error'],
    ]);
  });
});

describe('GET and DELETE /api/shopping/trips/[id]', () => {
  it("answers the household's receipt, or 404", async () => {
    m.getTripReceipt
      .mockResolvedValueOnce({ id: 't' })
      .mockResolvedValueOnce(null);

    expect((await tripRoute.GET(req('/x'), ctx('t'))).status).toBe(200);
    expect(m.getTripReceipt).toHaveBeenCalledWith('h', 't');
    expect((await tripRoute.GET(req('/x'), ctx('t'))).status).toBe(404);
  });

  it("undoes: 204, or the helper's 409", async () => {
    expect((await tripRoute.DELETE(req('/x', 'DELETE'), ctx('t'))).status).toBe(
      204
    );
    expect(m.undoTrip).toHaveBeenCalledWith(expect.anything(), 'h', 't');
    m.undoTrip.mockRejectedValue(new ShoppingConflictError('Prices entered'));
    expect((await tripRoute.DELETE(req('/x', 'DELETE'), ctx('t'))).status).toBe(
      409
    );
  });
});

describe('receipt lines', () => {
  it('adds a line: 201 with its id', async () => {
    m.addLine.mockResolvedValue('line-9');

    const r = await tripLinesRoute.POST(
      req('/x', 'POST', { kindName: 'Chocolate', price: 65 }),
      ctx('t')
    );

    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ id: 'line-9' });
    expect(m.addLine).toHaveBeenCalledWith(expect.anything(), 'h', 't', {
      kindName: 'Chocolate',
      price: 65,
    });
  });

  it('saves a line: 204, and 400 for an empty change', async () => {
    expect(
      (await lineRoute.PATCH(req('/x', 'PATCH', { price: 1.5 }), ctx('l')))
        .status
    ).toBe(204);
    expect(m.updateLine).toHaveBeenCalledWith(expect.anything(), 'h', 'l', {
      price: 1.5,
    });
    expect(
      (await lineRoute.PATCH(req('/x', 'PATCH', {}), ctx('l'))).status
    ).toBe(400);
  });

  it('deletes a line: 204, or 404', async () => {
    expect((await lineRoute.DELETE(req('/x', 'DELETE'), ctx('l'))).status).toBe(
      204
    );
    m.deleteLine.mockRejectedValue(new ShoppingNotFoundError('Line not found'));
    expect((await lineRoute.DELETE(req('/x', 'DELETE'), ctx('l'))).status).toBe(
      404
    );
  });
});

describe('lookups', () => {
  it('lists the household shops and the products of a kind, scoped', async () => {
    m.db.shop.findMany.mockResolvedValue([]);
    m.db.product.findMany.mockResolvedValue([]);

    await shopsRoute.GET();
    await productsRoute.GET(req('/api/shopping/products?kindId=k1'));

    expect(m.db.shop.findMany.mock.calls[0][0].where).toEqual({
      householdId: 'h',
    });
    expect(m.db.product.findMany.mock.calls[0][0].where).toEqual({
      householdId: 'h',
      kindId: 'k1',
    });
    expect(
      (await productsRoute.GET(req('/api/shopping/products'))).status
    ).toBe(400);
  });

  it('lists shops used most recently first, then the unused ones by name', async () => {
    m.db.shop.findMany.mockResolvedValue([
      { id: 's1', name: 'Aldi', trips: [] },
      {
        id: 's2',
        name: 'Kaufland',
        trips: [{ createdAt: new Date('2026-11-20') }],
      },
      {
        id: 's3',
        name: 'Lidl',
        trips: [{ createdAt: new Date('2026-12-01') }],
      },
      { id: 's4', name: 'Billa', trips: [] },
    ]);

    const response = await shopsRoute.GET();

    expect(await response.json()).toEqual([
      { id: 's3', name: 'Lidl' },
      { id: 's2', name: 'Kaufland' },
      { id: 's1', name: 'Aldi' },
      { id: 's4', name: 'Billa' },
    ]);
  });

  it('lists attachable expenses for the household', async () => {
    m.getAttachableExpenses.mockResolvedValue([]);

    expect((await expensesRoute.GET()).status).toBe(200);
    expect(m.getAttachableExpenses.mock.calls[0][0]).toBe('h');
  });
});
