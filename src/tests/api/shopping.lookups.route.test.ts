import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db, getAuthSession } = vi.hoisted(() => ({
  db: {
    productCategory: { findMany: vi.fn() },
    productKind: { findMany: vi.fn() },
  },
  getAuthSession: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/db', () => ({ db }));

import { GET as getCategories } from '@/app/api/shopping/categories/route';
import { GET as getKinds } from '@/app/api/shopping/kinds/route';

const kinds = (query: string) =>
  getKinds(new NextRequest(`http://localhost/api/shopping/kinds${query}`));

beforeEach(() => {
  db.productCategory.findMany.mockReset();
  db.productKind.findMany.mockReset();
  getAuthSession.mockResolvedValue({
    user: { id: 'user-1', householdId: 'household-1' },
  });
});

describe('GET /api/shopping/categories', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await getCategories()).status).toBe(401);
    expect(db.productCategory.findMany).not.toHaveBeenCalled();
  });

  it("answers the household's categories in list order", async () => {
    const categories = [{ id: 'cat-1', name: 'Fruit & veg', sortOrder: 0 }];
    db.productCategory.findMany.mockResolvedValue(categories);

    const response = await getCategories();

    expect(response.status).toBe(200);
    expect(db.productCategory.findMany).toHaveBeenCalledWith({
      where: { householdId: 'household-1' },
      select: { id: true, name: true, sortOrder: true },
      orderBy: { sortOrder: 'asc' },
    });
    expect(await response.json()).toEqual(categories);
  });
});

describe('GET /api/shopping/kinds', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await kinds('?q=chi')).status).toBe(401);
    expect(db.productKind.findMany).not.toHaveBeenCalled();
  });

  it('answers 400 without a q or with an empty one', async () => {
    for (const query of ['', '?q=', '?q=%20%20']) {
      const response = await kinds(query);
      expect(response.status).toBe(400);
      const json = await response.json();
      expect(json.error).toBe('Invalid query params');
      expect(json.details.fieldErrors.q).toBeDefined();
    }
    expect(db.productKind.findMany).not.toHaveBeenCalled();
  });

  it('treats LIKE wildcards in q as plain text', async () => {
    db.productKind.findMany.mockResolvedValue([]);

    await kinds('?q=a_b%25');

    expect(db.productKind.findMany.mock.calls[0][0].where.name).toEqual({
      startsWith: 'a\\_b\\%',
      mode: 'insensitive',
    });
  });

  it('suggests up to 10 household kinds starting with q, by name', async () => {
    const found = [{ id: 'kind-1', name: 'Chicken wings', categoryId: null }];
    db.productKind.findMany.mockResolvedValue(found);

    const response = await kinds('?q=%20chi');

    expect(response.status).toBe(200);
    expect(db.productKind.findMany).toHaveBeenCalledWith({
      where: {
        householdId: 'household-1',
        name: { startsWith: 'chi', mode: 'insensitive' },
      },
      select: { id: true, name: true, categoryId: true },
      orderBy: { name: 'asc' },
      take: 10,
    });
    expect(await response.json()).toEqual(found);
  });
});
