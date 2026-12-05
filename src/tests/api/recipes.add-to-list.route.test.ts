import { Prisma } from '@/generated/prisma';
import { ShoppingNotFoundError } from '@/lib/shopping/errors';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getAuthSession, addRecipeToList } = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  addRecipeToList: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/db', () => ({ db: { marker: 'db' } }));
vi.mock('@/lib/recipes/add-to-list', () => ({ addRecipeToList }));

import { POST } from '@/app/api/recipes/[id]/add-to-list/route';

const body = {
  items: [{ clientId: 'c1', kindId: 'k1', quantity: 0.5, unit: 'KG' }],
};
const params = { params: Promise.resolve({ id: 'r1' }) };
const post = (value: unknown) =>
  POST(
    new NextRequest('http://localhost/api/recipes/r1/add-to-list', {
      method: 'POST',
      body: typeof value === 'string' ? value : JSON.stringify(value),
    }),
    params
  );

const row = {
  id: 'i1',
  clientId: 'c1',
  kind: { id: 'k1', name: 'Rice', category: null },
  product: null,
  quantity: new Prisma.Decimal('0.5'),
  unit: 'KG',
  note: null,
  addedBy: { name: 'Vlad Banykin', email: 'v@example.com' },
  checkedAt: null,
  checkedBy: null,
  checkedById: null,
  createdAt: new Date('2026-12-05T10:00:00Z'),
};

beforeEach(() => {
  getAuthSession.mockReset();
  addRecipeToList.mockReset();
  getAuthSession.mockResolvedValue({ user: { id: 'u', householdId: 'h' } });
  addRecipeToList.mockResolvedValue({ rows: [row], created: true });
});

describe('POST /api/recipes/[id]/add-to-list', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await post(body)).status).toBe(401);
    expect(addRecipeToList).not.toHaveBeenCalled();
  });

  it('answers 400 for a body that is not JSON', async () => {
    const response = await post('{');
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'Invalid JSON in request body',
    });
  });

  it("answers 400 with the validator's details", async () => {
    const response = await post({ items: [] });
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toBe('Invalid data provided');
    expect(JSON.stringify(json.details)).toContain('Tick at least one item');
    expect(addRecipeToList).not.toHaveBeenCalled();
  });

  it('answers 201 with the new rows as list items', async () => {
    const response = await post(body);

    expect(response.status).toBe(201);
    const json = await response.json();
    expect(json.items).toHaveLength(1);
    expect(json.items[0]).toMatchObject({
      id: 'i1',
      clientId: 'c1',
      quantity: 0.5,
      unit: 'KG',
      kind: { id: 'k1', name: 'Rice' },
    });
    expect(addRecipeToList).toHaveBeenCalledWith(
      { marker: 'db' },
      'h',
      'u',
      'r1',
      body
    );
  });

  it('answers 200 for a repeat', async () => {
    addRecipeToList.mockResolvedValue({ rows: [row], created: false });

    const response = await post(body);
    expect(response.status).toBe(200);
    expect((await response.json()).items[0].id).toBe('i1');
  });

  it('answers 404 for a recipe outside the household', async () => {
    addRecipeToList.mockRejectedValue(
      new ShoppingNotFoundError('Recipe not found')
    );

    const response = await post(body);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Recipe not found' });
  });

  it('answers 500 for anything else', async () => {
    addRecipeToList.mockRejectedValue(new Error('boom'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await post(body);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Internal Server Error' });
  });
});
