import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db, getAuthSession } = vi.hoisted(() => ({
  db: {
    productCategory: { findFirst: vi.fn() },
    productKind: { updateMany: vi.fn() },
  },
  getAuthSession: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/db', () => ({ db }));

import { PATCH } from '@/app/api/shopping/kinds/[id]/route';

const patch = (body: unknown) =>
  PATCH(
    new NextRequest('http://localhost/api/shopping/kinds/k1', {
      method: 'PATCH',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: 'k1' }) }
  );

beforeEach(() => {
  db.productCategory.findFirst.mockReset();
  db.productKind.updateMany.mockReset();
  getAuthSession.mockResolvedValue({ user: { id: 'u', householdId: 'h' } });
});

describe('PATCH /api/shopping/kinds/[id]', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await patch({ categoryId: 'c1' })).status).toBe(401);
    expect(db.productKind.updateMany).not.toHaveBeenCalled();
  });

  it('answers 400 for bad JSON or a missing category', async () => {
    expect((await patch('{x')).status).toBe(400);
    expect((await patch({})).status).toBe(400);
    expect((await patch({ categoryId: '' })).status).toBe(400);
  });

  it("gives the household's kind one of the household's categories", async () => {
    db.productCategory.findFirst.mockResolvedValue({ id: 'c1' });
    db.productKind.updateMany.mockResolvedValue({ count: 1 });

    const response = await patch({ categoryId: 'c1' });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ categoryId: 'c1' });
    expect(db.productCategory.findFirst).toHaveBeenCalledWith({
      where: { id: 'c1', householdId: 'h' },
      select: { id: true },
    });
    expect(db.productKind.updateMany).toHaveBeenCalledWith({
      where: { id: 'k1', householdId: 'h' },
      data: { categoryId: 'c1' },
    });
  });

  it('clears the category with null', async () => {
    db.productKind.updateMany.mockResolvedValue({ count: 1 });

    const response = await patch({ categoryId: null });

    expect(response.status).toBe(200);
    expect(db.productCategory.findFirst).not.toHaveBeenCalled();
    expect(db.productKind.updateMany.mock.calls[0][0].data).toEqual({
      categoryId: null,
    });
  });

  it("answers 404 for another household's category, changing nothing", async () => {
    db.productCategory.findFirst.mockResolvedValue(null);

    const response = await patch({ categoryId: 'c-x' });

    expect(response.status).toBe(404);
    expect((await response.json()).error).toBe('Category not found');
    expect(db.productKind.updateMany).not.toHaveBeenCalled();
  });

  it("answers 404 for another household's kind", async () => {
    db.productCategory.findFirst.mockResolvedValue({ id: 'c1' });
    db.productKind.updateMany.mockResolvedValue({ count: 0 });

    const response = await patch({ categoryId: 'c1' });

    expect(response.status).toBe(404);
    expect((await response.json()).error).toBe('Kind not found');
  });
});
