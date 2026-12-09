import {
  addListItem,
  deleteListItem,
  fetchCategories,
  fetchKindSuggestions,
  fetchShoppingList,
  setItemChecked,
  shoppingKeys,
  ShoppingRequestError,
} from '@/lib/shopping/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();

const answer = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('shoppingKeys', () => {
  it('nests every key under the shopping prefix', () => {
    for (const key of [
      shoppingKeys.list(),
      shoppingKeys.categories(),
      shoppingKeys.kinds('chi'),
    ]) {
      expect(key[0]).toBe('shopping');
    }
    expect(shoppingKeys.kinds('chi')).toEqual(['shopping', 'kinds', 'chi']);
  });
});

describe('fetch wrappers', () => {
  it('reads the list', async () => {
    fetchMock.mockResolvedValue(answer(200, [{ id: 'item-1' }]));

    expect(await fetchShoppingList()).toEqual([{ id: 'item-1' }]);
    expect(fetchMock).toHaveBeenCalledWith('/api/shopping/items');
  });

  it('adds an item as JSON, with a time limit', async () => {
    fetchMock.mockResolvedValue(answer(201, { id: 'item-1' }));

    await addListItem({ kindName: 'Milk', quantity: 1.5, unit: 'L' });

    expect(fetchMock).toHaveBeenCalledWith('/api/shopping/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kindName: 'Milk', quantity: 1.5, unit: 'L' }),
      signal: expect.any(AbortSignal),
    });
  });

  it('ticks and unticks by id', async () => {
    fetchMock.mockResolvedValue(answer(200, { id: 'item-1' }));

    await setItemChecked('item-1', true);

    expect(fetchMock).toHaveBeenCalledWith('/api/shopping/items/item-1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checked: true }),
      signal: expect.any(AbortSignal),
    });
  });

  it('deletes by id and resolves on 204', async () => {
    fetchMock.mockResolvedValue(answer(204));

    await expect(deleteListItem('item-1')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/api/shopping/items/item-1', {
      method: 'DELETE',
      signal: expect.any(AbortSignal),
    });
  });

  it('deletes without a time limit when asked', async () => {
    fetchMock.mockResolvedValue(answer(204));

    await deleteListItem('item-1', { timeLimit: false });
    expect(fetchMock).toHaveBeenCalledWith('/api/shopping/items/item-1', {
      method: 'DELETE',
    });
  });

  it('treats a 404 on delete as done (already gone)', async () => {
    fetchMock.mockResolvedValue(answer(404, { error: 'Item not found' }));

    await expect(deleteListItem('item-1')).resolves.toBeUndefined();
  });

  it('still throws a 409 on delete', async () => {
    fetchMock.mockResolvedValue(answer(409, { error: 'Already bought' }));

    await expect(deleteListItem('item-1')).rejects.toThrow('Already bought');
  });

  it('reads the categories', async () => {
    fetchMock.mockResolvedValue(answer(200, []));

    await fetchCategories();

    expect(fetchMock).toHaveBeenCalledWith('/api/shopping/categories');
  });

  it('encodes q', async () => {
    fetchMock.mockResolvedValue(answer(200, []));

    await fetchKindSuggestions('a%b &c');

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/shopping/kinds?q=a%25b%20%26c'
    );
  });

  it("throws the server's error message", async () => {
    fetchMock.mockResolvedValue(answer(409, { error: 'Already bought' }));

    const error = await setItemChecked('item-1', true).catch((e) => e);

    expect(error).toBeInstanceOf(ShoppingRequestError);
    expect(error.message).toBe('Already bought');
    expect(error.status).toBe(409);
  });

  it('shows the first validation message instead of "Invalid data provided"', async () => {
    fetchMock.mockResolvedValue(
      answer(400, {
        error: 'Invalid data provided',
        details: {
          formErrors: [],
          fieldErrors: { quantity: ['Quantity cannot exceed 100,000'] },
        },
      })
    );

    const error = await addListItem({ kindName: 'Milk' }).catch((e) => e);

    expect(error.message).toBe('Quantity cannot exceed 100,000');
    expect(error.status).toBe(400);
  });

  it('prefers a form-level validation message', async () => {
    fetchMock.mockResolvedValue(
      answer(400, {
        error: 'Invalid data provided',
        details: {
          formErrors: ['Quantity and unit go together'],
          fieldErrors: {},
        },
      })
    );

    const error = await addListItem({ kindName: 'Milk' }).catch((e) => e);

    expect(error.message).toBe('Quantity and unit go together');
  });

  it('throws a generic message when the error body is not JSON', async () => {
    fetchMock.mockResolvedValue(new Response('oops', { status: 502 }));

    const error = await fetchShoppingList().catch((e) => e);

    expect(error).toBeInstanceOf(ShoppingRequestError);
    expect(error.message).toBe('Request failed');
    expect(error.status).toBe(502);
  });
});
