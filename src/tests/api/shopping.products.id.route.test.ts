import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db, getAuthSession } = vi.hoisted(() => ({
  db: { product: { updateMany: vi.fn() } },
  getAuthSession: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/db', () => ({ db }));

import { PATCH } from '@/app/api/shopping/products/[id]/route';
import { productTagsValidator } from '@/lib/validators/shopping.validator';

const patch = (body: unknown) =>
  PATCH(
    new NextRequest('http://localhost/api/shopping/products/p1', {
      method: 'PATCH',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: 'p1' }) }
  );

beforeEach(() => {
  db.product.updateMany.mockReset();
  getAuthSession.mockResolvedValue({ user: { id: 'u', householdId: 'h' } });
});

describe('productTagsValidator', () => {
  it('normalises tags, drops empty ones and repeats in any case', () => {
    expect(
      productTagsValidator.parse({
        tags: [' Marinated ', 'marinated', '', 'bio  line'],
      })
    ).toEqual({
      tags: ['Marinated', 'bio line'],
    });
  });

  it('counts tags after dropping blanks and trimming', () => {
    expect(
      productTagsValidator.parse({
        tags: ['a', '', '', '', '', '', '', '', '', '', '', '', 'b'],
      })
    ).toEqual({ tags: ['a', 'b'] });
    expect(
      productTagsValidator.parse({ tags: [' ' + 'x'.repeat(29) + ' '] }).tags
    ).toEqual(['x'.repeat(29)]);
  });

  it('refuses too many or too long tags', () => {
    expect(
      productTagsValidator.safeParse({
        tags: Array.from({ length: 11 }, (_, i) => 't' + i),
      }).success
    ).toBe(false);
    expect(
      productTagsValidator.safeParse({ tags: ['x'.repeat(31)] }).success
    ).toBe(false);
  });
});

describe('PATCH /api/shopping/products/[id]', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);
    expect((await patch({ tags: [] })).status).toBe(401);
    expect(db.product.updateMany).not.toHaveBeenCalled();
  });

  it('answers 400 for bad JSON or bad tags', async () => {
    expect((await patch('{x')).status).toBe(400);
    expect((await patch({ tags: 'bio' })).status).toBe(400);
  });

  it("saves the household's product tags", async () => {
    db.product.updateMany.mockResolvedValue({ count: 1 });

    const response = await patch({ tags: ['bio', 'Bio'] });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ tags: ['bio'] });
    expect(db.product.updateMany).toHaveBeenCalledWith({
      where: { id: 'p1', householdId: 'h' },
      data: { tags: ['bio'] },
    });
  });

  it("answers 404 for another household's product", async () => {
    db.product.updateMany.mockResolvedValue({ count: 0 });

    expect((await patch({ tags: ['bio'] })).status).toBe(404);
  });
});
