import {
  ShoppingConflictError,
  ShoppingInvalidError,
  ShoppingNotFoundError,
} from '@/lib/shopping/errors';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getAuthSession, createRecipe, getRecipe, getRecipes } = vi.hoisted(
  () => ({
    getAuthSession: vi.fn(),
    createRecipe: vi.fn(),
    getRecipe: vi.fn(),
    getRecipes: vi.fn(),
  })
);
vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/db', () => ({ db: { marker: 'db' } }));
vi.mock('@/lib/recipes/recipes', () => ({ createRecipe }));
vi.mock('@/lib/queries/recipes', () => ({ getRecipe, getRecipes }));

import { GET, POST } from '@/app/api/recipes/route';

const body = {
  name: 'Chicken curry',
  servings: 2,
  ingredients: [{ kindId: 'k1' }],
};
const post = (value: unknown) =>
  POST(
    new NextRequest('http://localhost/api/recipes', {
      method: 'POST',
      body: typeof value === 'string' ? value : JSON.stringify(value),
    })
  );

beforeEach(() => {
  for (const f of [getAuthSession, createRecipe, getRecipe, getRecipes]) {
    f.mockReset();
  }
  getAuthSession.mockResolvedValue({ user: { id: 'u', householdId: 'h' } });
});

describe('GET /api/recipes', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await GET()).status).toBe(401);
    expect(getRecipes).not.toHaveBeenCalled();
  });

  it("lists the household's recipes", async () => {
    const list = [
      { id: 'r1', name: 'Chicken curry', servings: 2, ingredientCount: 1 },
    ];
    getRecipes.mockResolvedValue(list);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(list);
    expect(getRecipes).toHaveBeenCalledWith('h');
  });
});

describe('POST /api/recipes', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await post(body)).status).toBe(401);
    expect(createRecipe).not.toHaveBeenCalled();
  });

  it('answers 400 for bad JSON or a refused body', async () => {
    expect((await post('{x')).status).toBe(400);
    expect((await post({ ...body, servings: 0 })).status).toBe(400);
    expect(createRecipe).not.toHaveBeenCalled();
  });

  it('creates the recipe for the session, not the body', async () => {
    createRecipe.mockResolvedValue('r1');
    getRecipe.mockResolvedValue({ id: 'r1', name: 'Chicken curry' });

    const response = await post({ ...body, householdId: 'x', userId: 'y' });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: 'r1', name: 'Chicken curry' });
    expect(createRecipe).toHaveBeenCalledWith({ marker: 'db' }, 'h', 'u', {
      ...body,
      method: null,
    });
    expect(getRecipe).toHaveBeenCalledWith('h', 'r1');
  });

  it('answers 404 when the recipe is gone before it is read back', async () => {
    createRecipe.mockResolvedValue('r1');
    getRecipe.mockResolvedValue(null);

    const response = await post(body);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Recipe not found' });
  });

  it("answers the helpers' errors with their status", async () => {
    createRecipe.mockRejectedValueOnce(
      new ShoppingNotFoundError('Kind not found')
    );
    expect((await post(body)).status).toBe(404);
    createRecipe.mockRejectedValueOnce(new ShoppingConflictError('taken'));
    expect((await post(body)).status).toBe(409);
    createRecipe.mockRejectedValueOnce(new ShoppingInvalidError('twice'));
    expect((await post(body)).status).toBe(400);
    createRecipe.mockRejectedValueOnce(new Error('boom'));
    expect((await post(body)).status).toBe(500);
  });
});
