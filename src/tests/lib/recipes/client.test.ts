import {
  createRecipeRequest,
  deleteRecipeRequest,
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
