import {
  ShoppingConflictError,
  ShoppingInvalidError,
  ShoppingNotFoundError,
} from '@/lib/shopping/errors';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getAuthSession, replaceRecipe, deleteRecipe, getRecipe } = vi.hoisted(
  () => ({
    getAuthSession: vi.fn(),
    replaceRecipe: vi.fn(),
    deleteRecipe: vi.fn(),
    getRecipe: vi.fn(),
  })
);
vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/db', () => ({ db: { marker: 'db' } }));
vi.mock('@/lib/recipes/recipes', () => ({ replaceRecipe, deleteRecipe }));
vi.mock('@/lib/queries/recipes', () => ({ getRecipe }));

import { DELETE, GET, PUT } from '@/app/api/recipes/[id]/route';

const body = {
  name: 'Chicken curry',
  servings: 2,
  ingredients: [{ kindId: 'k1' }],
};
const params = { params: Promise.resolve({ id: 'r1' }) };
const request = (method: string, value?: unknown) =>
  new NextRequest('http://localhost/api/recipes/r1', {
    method,
    body:
      value === undefined
        ? undefined
        : typeof value === 'string'
          ? value
          : JSON.stringify(value),
  });
const put = (value: unknown) => PUT(request('PUT', value), params);
const get = () => GET(request('GET'), params);
const del = () => DELETE(request('DELETE'), params);

beforeEach(() => {
  for (const f of [getAuthSession, replaceRecipe, deleteRecipe, getRecipe]) {
    f.mockReset();
  }
  getAuthSession.mockResolvedValue({ user: { id: 'u', householdId: 'h' } });
});

describe('GET /api/recipes/[id]', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await get()).status).toBe(401);
    expect(getRecipe).not.toHaveBeenCalled();
  });

  it("answers the household's recipe, 404 for another", async () => {
    getRecipe.mockResolvedValueOnce({ id: 'r1' });
    const found = await get();
    expect(found.status).toBe(200);
    expect(await found.json()).toEqual({ id: 'r1' });
    expect(getRecipe).toHaveBeenCalledWith('h', 'r1');

    getRecipe.mockResolvedValueOnce(null);
    const missing = await get();
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'Recipe not found' });
  });
});

describe('PUT /api/recipes/[id]', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await put(body)).status).toBe(401);
    expect(replaceRecipe).not.toHaveBeenCalled();
  });

  it('answers 400 for bad JSON or a refused body', async () => {
    expect((await put('{x')).status).toBe(400);
    expect((await put({ ...body, ingredients: [] })).status).toBe(400);
    expect(replaceRecipe).not.toHaveBeenCalled();
  });

  it('replaces the recipe and answers it', async () => {
    getRecipe.mockResolvedValue({ id: 'r1', name: 'Chicken curry' });

    const response = await put(body);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: 'r1', name: 'Chicken curry' });
    expect(replaceRecipe).toHaveBeenCalledWith({ marker: 'db' }, 'h', 'r1', {
      ...body,
      method: null,
    });
  });

  it("answers the helpers' errors with their status", async () => {
    replaceRecipe.mockRejectedValueOnce(
      new ShoppingNotFoundError('Recipe not found')
    );
    expect((await put(body)).status).toBe(404);
    replaceRecipe.mockRejectedValueOnce(new ShoppingConflictError('taken'));
    expect((await put(body)).status).toBe(409);
    replaceRecipe.mockRejectedValueOnce(new ShoppingInvalidError('twice'));
    expect((await put(body)).status).toBe(400);
  });
});

describe('DELETE /api/recipes/[id]', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await del()).status).toBe(401);
    expect(deleteRecipe).not.toHaveBeenCalled();
  });

  it('deletes and answers 204, 404 for another household', async () => {
    const response = await del();
    expect(response.status).toBe(204);
    expect(deleteRecipe).toHaveBeenCalledWith({ marker: 'db' }, 'h', 'r1');

    deleteRecipe.mockRejectedValueOnce(
      new ShoppingNotFoundError('Recipe not found')
    );
    expect((await del()).status).toBe(404);
  });
});
