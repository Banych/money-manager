import { Prisma } from '@/generated/prisma';
import { ShoppingNotFoundError } from '@/lib/shopping/errors';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db, getAuthSession, findOrCreateKind, findOrCreateProduct } =
  vi.hoisted(() => ({
    db: {
      shoppingListItem: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
      },
      productKind: { findFirst: vi.fn() },
      product: { findFirst: vi.fn() },
    },
    getAuthSession: vi.fn(),
    findOrCreateKind: vi.fn(),
    findOrCreateProduct: vi.fn(),
  }));

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/shopping/kinds', () => ({ findOrCreateKind }));
vi.mock('@/lib/shopping/products', () => ({ findOrCreateProduct }));

import { GET, POST } from '@/app/api/shopping/items/route';
import { shoppingListItemInclude } from '@/lib/queries/shopping';

const post = (body: unknown) =>
  POST(
    new Request('http://localhost/api/shopping/items', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  );

const storedRow = {
  id: 'item-1',
  clientId: 'c-1',
  householdId: 'household-1',
  kindId: 'kind-1',
  kind: {
    id: 'kind-1',
    householdId: 'household-1',
    name: 'Milk',
    categoryId: null,
    category: null,
  },
  productId: null,
  product: null,
  quantity: new Prisma.Decimal('2'),
  unit: 'L',
  note: null,
  addedById: 'user-1',
  addedBy: { name: 'Vlad Banykin', email: 'vlad@example.com' },
  checkedAt: null,
  checkedById: null,
  checkedBy: null,
  tripId: null,
  createdAt: new Date('2026-12-04T10:00:00.000Z'),
};

const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });

beforeEach(() => {
  for (const model of Object.values(db)) {
    for (const fn of Object.values(model)) fn.mockReset();
  }
  findOrCreateKind.mockReset();
  findOrCreateProduct.mockReset();
  getAuthSession.mockResolvedValue({
    user: { id: 'user-1', householdId: 'household-1' },
  });
});

describe('GET /api/shopping/items', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await GET()).status).toBe(401);
    expect(db.shoppingListItem.findMany).not.toHaveBeenCalled();
  });

  it("answers the household's list", async () => {
    db.shoppingListItem.findMany.mockResolvedValue([storedRow]);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(db.shoppingListItem.findMany.mock.calls[0][0].where).toEqual({
      householdId: 'household-1',
      tripId: null,
    });
    const json = await response.json();
    expect(json).toHaveLength(1);
    expect(json[0]).toMatchObject({
      id: 'item-1',
      quantity: 2,
      addedBy: 'Vlad',
    });
  });
});

describe('POST /api/shopping/items', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await post({ kindName: 'Milk' })).status).toBe(401);
    expect(db.shoppingListItem.create).not.toHaveBeenCalled();
  });

  it('answers 400 to a malformed JSON body', async () => {
    const response = await post('{not json');

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe('Invalid JSON in request body');
  });

  it('answers 400 with field errors for invalid data', async () => {
    const response = await post({ kindName: 'Milk', quantity: 2 });

    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toBe('Invalid data provided');
    expect(json.details.formErrors).toContain('Quantity and unit go together');
    expect(db.shoppingListItem.create).not.toHaveBeenCalled();
  });

  it('finds or creates the kind by name, then creates the item', async () => {
    findOrCreateKind.mockResolvedValue({ id: 'kind-1' });
    db.shoppingListItem.create.mockResolvedValue(storedRow);

    const response = await post({
      kindName: ' Milk ',
      categoryId: 'cat-1',
      quantity: 2,
      unit: 'L',
      note: 'semi-skimmed',
      clientId: 'c-1',
    });

    expect(response.status).toBe(201);
    expect(findOrCreateKind).toHaveBeenCalledWith(
      db,
      'household-1',
      'Milk',
      'cat-1'
    );
    expect(db.shoppingListItem.create).toHaveBeenCalledWith({
      data: {
        householdId: 'household-1',
        addedById: 'user-1',
        kindId: 'kind-1',
        productId: undefined,
        quantity: 2,
        unit: 'L',
        note: 'semi-skimmed',
        clientId: 'c-1',
      },
      include: shoppingListItemInclude,
    });
    expect((await response.json()).id).toBe('item-1');
  });

  it('finds or creates the product for a typed brand and variant', async () => {
    findOrCreateKind.mockResolvedValue({ id: 'kind-1' });
    findOrCreateProduct.mockResolvedValue({ id: 'prod-x' });
    db.shoppingListItem.create.mockResolvedValue(storedRow);

    const response = await post({
      kindName: 'Chicken wings',
      brand: ' Brand X ',
      name: 'marinated',
    });

    expect(response.status).toBe(201);
    expect(findOrCreateProduct).toHaveBeenCalledWith(
      db,
      'household-1',
      'kind-1',
      { brand: 'Brand X', name: 'marinated' }
    );
    expect(db.shoppingListItem.create.mock.calls[0][0].data.productId).toBe(
      'prod-x'
    );
  });

  it('checks a kind id against the household before making a product under it', async () => {
    db.productKind.findFirst.mockResolvedValue({ id: 'kind-1' });
    findOrCreateProduct.mockResolvedValue({ id: 'prod-x' });
    db.shoppingListItem.create.mockResolvedValue(storedRow);

    expect((await post({ kindId: 'kind-1', brand: 'Brand X' })).status).toBe(
      201
    );
    expect(db.productKind.findFirst.mock.calls[0][0].where).toEqual({
      id: 'kind-1',
      householdId: 'household-1',
    });
    expect(findOrCreateProduct).toHaveBeenCalledWith(
      db,
      'household-1',
      'kind-1',
      {
        brand: 'Brand X',
        name: null,
      }
    );

    db.productKind.findFirst.mockResolvedValue(null);
    findOrCreateProduct.mockClear();
    expect((await post({ kindId: 'kind-x', brand: 'Brand X' })).status).toBe(
      404
    );
    expect(findOrCreateProduct).not.toHaveBeenCalled();
  });

  it('makes no product when the brand and variant are blank', async () => {
    findOrCreateKind.mockResolvedValue({ id: 'kind-1' });
    db.shoppingListItem.create.mockResolvedValue(storedRow);

    await post({ kindName: 'Milk', brand: ' ', name: '' });

    expect(findOrCreateProduct).not.toHaveBeenCalled();
    expect(
      db.shoppingListItem.create.mock.calls[0][0].data.productId
    ).toBeUndefined();
  });

  it("answers 404 when the category is not the household's", async () => {
    findOrCreateKind.mockRejectedValue(
      new ShoppingNotFoundError('Category not found')
    );

    const response = await post({ kindName: 'Milk', categoryId: 'cat-x' });

    expect(response.status).toBe(404);
    expect((await response.json()).error).toBe('Category not found');
    expect(db.shoppingListItem.create).not.toHaveBeenCalled();
  });

  it("answers 404 for another household's kind", async () => {
    db.productKind.findFirst.mockResolvedValue(null);

    const response = await post({ kindId: 'kind-x' });

    expect(response.status).toBe(404);
    expect((await response.json()).error).toBe('Kind not found');
    expect(db.productKind.findFirst).toHaveBeenCalledWith({
      where: { id: 'kind-x', householdId: 'household-1' },
      select: { id: true },
    });
    expect(db.shoppingListItem.create).not.toHaveBeenCalled();
  });

  it("answers 404 for another household's product", async () => {
    db.productKind.findFirst.mockResolvedValue({ id: 'kind-1' });
    db.product.findFirst.mockResolvedValue(null);

    const response = await post({ kindId: 'kind-1', productId: 'product-x' });

    expect(response.status).toBe(404);
    expect((await response.json()).error).toBe('Product not found');
    expect(db.product.findFirst).toHaveBeenCalledWith({
      where: { id: 'product-x', householdId: 'household-1' },
      select: { kindId: true },
    });
  });

  it('answers 400 for a product of another kind', async () => {
    db.productKind.findFirst.mockResolvedValue({ id: 'kind-1' });
    db.product.findFirst.mockResolvedValue({ kindId: 'kind-2' });

    const response = await post({ kindId: 'kind-1', productId: 'product-1' });

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe('Product is not of this kind');
    expect(db.shoppingListItem.create).not.toHaveBeenCalled();
  });

  it('answers 200 with the stored item for a known clientId', async () => {
    db.shoppingListItem.findFirst.mockResolvedValue(storedRow);

    const response = await post({ kindName: 'Milk', clientId: 'c-1' });

    expect(response.status).toBe(200);
    expect(db.shoppingListItem.findFirst).toHaveBeenCalledWith({
      where: { householdId: 'household-1', clientId: 'c-1' },
      include: shoppingListItemInclude,
    });
    expect(findOrCreateKind).not.toHaveBeenCalled();
    expect(db.shoppingListItem.create).not.toHaveBeenCalled();
  });

  it('answers 200 with the stored item when a concurrent resend wins the create', async () => {
    db.shoppingListItem.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(storedRow);
    findOrCreateKind.mockResolvedValue({ id: 'kind-1' });
    db.shoppingListItem.create.mockRejectedValue(uniqueViolation());

    const response = await post({ kindName: 'Milk', clientId: 'c-1' });

    expect(response.status).toBe(200);
    expect((await response.json()).id).toBe('item-1');
  });

  it('answers 500 when the unique violation leaves nothing to re-read', async () => {
    db.shoppingListItem.findFirst.mockResolvedValue(null);
    findOrCreateKind.mockResolvedValue({ id: 'kind-1' });
    db.shoppingListItem.create.mockRejectedValue(uniqueViolation());

    const response = await post({ kindName: 'Milk', clientId: 'c-1' });

    expect(response.status).toBe(500);
  });
});
