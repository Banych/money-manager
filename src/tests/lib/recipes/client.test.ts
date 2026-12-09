import {
  addRecipeToListRequest,
  createRecipeRequest,
  deleteRecipeRequest,
  undoMessage,
  undoRecipeAdd,
  updateRecipeRequest,
} from '@/lib/recipes/client';
import { ShoppingRequestError } from '@/lib/shopping/client';
import type { RecipeRequestBody } from '@/lib/validators/recipe.validator';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();

const answer = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const body: RecipeRequestBody = {
  name: 'Chicken curry',
  servings: 2,
  method: null,
  ingredients: [{ kindId: 'k1', quantity: 0.5, unit: 'KG' }],
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('recipe requests', () => {
  it('creates a recipe as JSON and answers it', async () => {
    fetchMock.mockResolvedValue(answer(201, { id: 'r1' }));

    expect(await createRecipeRequest(body)).toEqual({ id: 'r1' });
    expect(fetchMock).toHaveBeenCalledWith('/api/recipes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  });

  it('replaces a recipe by its encoded id', async () => {
    fetchMock.mockResolvedValue(answer(200, { id: 'a/b' }));

    expect(await updateRecipeRequest('a/b', body)).toEqual({ id: 'a/b' });
    expect(fetchMock).toHaveBeenCalledWith('/api/recipes/a%2Fb', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  });

  it("passes on the server's message for a name clash", async () => {
    fetchMock.mockResolvedValue(
      answer(409, { error: 'A recipe with this name already exists' })
    );

    const error = await createRecipeRequest(body).catch((e) => e);
    expect(error).toBeInstanceOf(ShoppingRequestError);
    expect(error.message).toBe('A recipe with this name already exists');
    expect(error.status).toBe(409);
  });

  it('passes on the first field message of a refused body', async () => {
    fetchMock.mockResolvedValue(
      answer(400, {
        error: 'Invalid input',
        details: {
          formErrors: [],
          fieldErrors: { name: ['Recipe name must be 1 to 80 characters'] },
        },
      })
    );

    await expect(updateRecipeRequest('r1', body)).rejects.toThrow(
      'Recipe name must be 1 to 80 characters'
    );
  });

  it('deletes a recipe; gone already counts as done', async () => {
    fetchMock.mockResolvedValueOnce(answer(204));
    await deleteRecipeRequest('a/b');
    expect(fetchMock).toHaveBeenCalledWith('/api/recipes/a%2Fb', {
      method: 'DELETE',
    });

    fetchMock.mockResolvedValueOnce(answer(404, { error: 'Recipe not found' }));
    await expect(deleteRecipeRequest('r1')).resolves.toBeUndefined();
  });

  it('fails a delete the server could not do', async () => {
    fetchMock.mockResolvedValue(answer(500, { error: 'Something went wrong' }));

    await expect(deleteRecipeRequest('r1')).rejects.toThrow(
      'Something went wrong'
    );
  });
});

describe('adding a recipe to the list', () => {
  const addBody = {
    items: [{ clientId: 'c1', kindId: 'k1', quantity: 1, unit: 'KG' as const }],
  };

  it('posts the rows without a time limit and answers the items', async () => {
    fetchMock.mockResolvedValueOnce(answer(201, { items: [{ id: 'i1' }] }));
    expect(await addRecipeToListRequest('a/b', addBody)).toEqual([
      { id: 'i1' },
    ]);
    expect(fetchMock).toHaveBeenCalledWith('/api/recipes/a%2Fb/add-to-list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(addBody),
    });

    fetchMock.mockResolvedValueOnce(answer(200, { items: [{ id: 'i1' }] }));
    expect(await addRecipeToListRequest('r1', addBody)).toEqual([{ id: 'i1' }]);
  });

  it("passes on the server's message", async () => {
    fetchMock.mockResolvedValue(answer(404, { error: 'Recipe not found' }));

    const error = await addRecipeToListRequest('r1', addBody).catch((e) => e);
    expect(error).toBeInstanceOf(ShoppingRequestError);
    expect(error.message).toBe('Recipe not found');
  });
});

describe('undoing a recipe add', () => {
  const item = (id: string, name: string) => ({
    id,
    kind: { id: 'k-' + id, name, category: null },
  });

  it('deletes each row; gone already counts as removed', async () => {
    fetchMock
      .mockResolvedValueOnce(answer(204))
      .mockResolvedValueOnce(answer(404, { error: 'Item not found' }));

    expect(
      await undoRecipeAdd([item('i1', 'Rice'), item('a/b', 'Oil')])
    ).toEqual({ removed: 2, kept: [] });
    const calls = fetchMock.mock.calls.map(([url, init]) => [url, init.method]);
    expect(calls).toEqual([
      ['/api/shopping/items/i1', 'DELETE'],
      ['/api/shopping/items/a%2Fb', 'DELETE'],
    ]);
  });

  it('deletes without a time limit, as the add posts', async () => {
    fetchMock.mockResolvedValue(answer(204));

    await undoRecipeAdd([item('i1', 'Rice')]);
    expect(fetchMock).toHaveBeenCalledWith('/api/shopping/items/i1', {
      method: 'DELETE',
    });
  });

  it('keeps a row the partner ticked and goes on with the others', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/i2')
        ? answer(409, { error: 'Ticked by your partner' })
        : url.endsWith('/i3')
          ? answer(500, { error: 'Internal Server Error' })
          : answer(204)
    );

    expect(
      await undoRecipeAdd([
        item('i1', 'Rice'),
        item('i2', 'Onions'),
        item('i3', 'Oil'),
      ])
    ).toEqual({
      removed: 1,
      kept: [
        { name: 'Onions', reason: 'Ticked by your partner' },
        { name: 'Oil', reason: 'Internal Server Error' },
      ],
    });
  });

  it('says what was removed and what stays', () => {
    expect(undoMessage({ removed: 3, kept: [] })).toBe('Removed 3 items');
    expect(undoMessage({ removed: 1, kept: [] })).toBe('Removed 1 item');
    expect(
      undoMessage({
        removed: 2,
        kept: [{ name: 'Onions', reason: 'Ticked by your partner' }],
      })
    ).toBe('Removed 2 items. Onions stays: Ticked by your partner');
    expect(
      undoMessage({
        removed: 0,
        kept: [
          { name: 'Onions', reason: 'Ticked by your partner' },
          { name: 'Oil', reason: 'Already bought' },
        ],
      })
    ).toBe(
      'Removed 0 items. Onions stays: Ticked by your partner; Oil stays: Already bought'
    );
  });
});
