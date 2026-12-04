import {
  addReceiptLine,
  deleteReceiptLine,
  fetchAttachableExpenses,
  fetchPendingTrips,
  fetchProducts,
  fetchReceipt,
  fetchShops,
  finishTripRequest,
  setKindCategory,
  setProductTags,
  shoppingKeys,
  undoTripRequest,
  updateReceiptLine,
} from '@/lib/shopping/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();
const answer = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const jsonInit = (method: string, body: unknown) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

describe('trip keys', () => {
  it('sit under the shopping prefix', () => {
    expect(shoppingKeys.pendingTrips()[0]).toBe('shopping');
    expect(shoppingKeys.receipt('t1')).toEqual(['shopping', 'receipt', 't1']);
    expect(shoppingKeys.products('k1')).toEqual(['shopping', 'products', 'k1']);
  });
});

describe('trip fetch wrappers', () => {
  it('finishes a trip and answers its id', async () => {
    fetchMock.mockResolvedValue(answer(201, { id: 'trip-1' }));
    const input = {
      shopName: 'Lidl',
      payment: { mode: 'attach' as const, transactionId: 'tx' },
    };

    expect(await finishTripRequest(input)).toEqual({ id: 'trip-1' });
    expect(fetchMock).toHaveBeenCalledWith('/api/shopping/trips', {
      ...jsonInit('POST', input),
      signal: expect.any(AbortSignal),
    });
  });

  it('reads pending trips, a receipt, shops, products and expenses', async () => {
    fetchMock.mockImplementation(async () => answer(200, []));

    await fetchPendingTrips();
    await fetchReceipt('t 1');
    await fetchShops();
    await fetchProducts('k&1');
    await fetchAttachableExpenses();

    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      '/api/shopping/trips',
      '/api/shopping/trips/t%201',
      '/api/shopping/shops',
      '/api/shopping/products?kindId=k%261',
      '/api/shopping/expenses',
    ]);
  });

  it('undoes a trip, and saves, adds and deletes lines', async () => {
    fetchMock.mockImplementation(async () => answer(204));

    await undoTripRequest('t1');
    await updateReceiptLine('l1', { price: 2 });
    await deleteReceiptLine('l1');

    expect(fetchMock.mock.calls).toEqual([
      ['/api/shopping/trips/t1', { method: 'DELETE' }],
      ['/api/shopping/lines/l1', jsonInit('PATCH', { price: 2 })],
      ['/api/shopping/lines/l1', { method: 'DELETE' }],
    ]);

    fetchMock.mockResolvedValue(answer(201, { id: 'l2' }));
    expect(await addReceiptLine('t1', { kindName: 'Choc' })).toEqual({
      id: 'l2',
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/shopping/trips/t1/lines',
      jsonInit('POST', { kindName: 'Choc' })
    );
  });

  it('treats a 404 on undo or line delete as done (already gone)', async () => {
    fetchMock.mockImplementation(async () =>
      answer(404, { error: 'Trip not found' })
    );

    await expect(undoTripRequest('t1')).resolves.toBeUndefined();
    await expect(deleteReceiptLine('l1')).resolves.toBeUndefined();
  });

  it('saves product tags', async () => {
    fetchMock.mockResolvedValue(answer(200, { tags: ['bio'] }));

    expect(await setProductTags('p 1', ['bio'])).toEqual({ tags: ['bio'] });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/shopping/products/p%201',
      jsonInit('PATCH', { tags: ['bio'] })
    );
  });

  it("sets a kind's category, null for none", async () => {
    fetchMock.mockResolvedValue(answer(200, { categoryId: null }));

    expect(await setKindCategory('k 1', null)).toEqual({ categoryId: null });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/shopping/kinds/k%201',
      jsonInit('PATCH', { categoryId: null })
    );
  });

  it("throws the server's message", async () => {
    fetchMock.mockResolvedValue(answer(409, { error: 'Prices entered' }));

    await expect(undoTripRequest('t1')).rejects.toThrow('Prices entered');
  });
});
