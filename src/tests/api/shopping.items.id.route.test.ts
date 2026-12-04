import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db, getAuthSession } = vi.hoisted(() => ({
  db: {
    shoppingListItem: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
  getAuthSession: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/db', () => ({ db }));

import { DELETE, PATCH } from '@/app/api/shopping/items/[id]/route';
import { shoppingListItemInclude } from '@/lib/queries/shopping';

const context = { params: Promise.resolve({ id: 'item-1' }) };
const patch = (body: unknown) =>
  PATCH(
    new Request('http://localhost/api/shopping/items/item-1', {
      method: 'PATCH',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }) as never,
    context
  );
const del = () =>
  DELETE(
    new Request('http://localhost/api/shopping/items/item-1', {
      method: 'DELETE',
    }) as never,
    context
  );

const row = (overrides: Record<string, unknown> = {}) => ({
  id: 'item-1',
  clientId: null,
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
  quantity: null,
  unit: null,
  note: null,
  addedById: 'user-2',
  addedBy: { name: 'Partner', email: 'partner@example.com' },
  checkedAt: null,
  checkedById: null,
  checkedBy: null,
  tripId: null,
  createdAt: new Date('2026-12-04T10:00:00.000Z'),
  ...overrides,
});

beforeEach(() => {
  for (const fn of Object.values(db.shoppingListItem)) fn.mockReset();
  getAuthSession.mockResolvedValue({
    user: { id: 'user-1', householdId: 'household-1' },
  });
});

describe('PATCH /api/shopping/items/[id]', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await patch({ checked: true })).status).toBe(401);
    expect(db.shoppingListItem.updateMany).not.toHaveBeenCalled();
  });

  it('answers 400 to a malformed JSON body', async () => {
    const response = await patch('{not json');

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe('Invalid JSON in request body');
  });

  it('answers 400 to a body that is not a tick', async () => {
    const response = await patch({ checked: 'yes' });

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe('Invalid data provided');
  });

  it("answers 404 for another household's item", async () => {
    db.shoppingListItem.findFirst.mockResolvedValue(null);

    const response = await patch({ checked: true });

    expect(response.status).toBe(404);
    expect(db.shoppingListItem.findFirst).toHaveBeenCalledWith({
      where: { id: 'item-1', householdId: 'household-1' },
      select: { tripId: true },
    });
    expect(db.shoppingListItem.updateMany).not.toHaveBeenCalled();
  });

  it('answers 409 for an item a trip has taken', async () => {
    db.shoppingListItem.findFirst.mockResolvedValue({ tripId: 'trip-1' });

    const response = await patch({ checked: true });

    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe('Already bought');
    expect(db.shoppingListItem.updateMany).not.toHaveBeenCalled();
  });

  it('ticks an open, unticked item for the signed-in user', async () => {
    const ticked = row({
      checkedAt: new Date('2026-12-04T12:00:00.000Z'),
      checkedById: 'user-1',
      checkedBy: { name: 'Vlad Banykin', email: 'vlad@example.com' },
    });
    db.shoppingListItem.findFirst
      .mockResolvedValueOnce({ tripId: null })
      .mockResolvedValueOnce(ticked);
    db.shoppingListItem.updateMany.mockResolvedValue({ count: 1 });

    const response = await patch({ checked: true });

    expect(response.status).toBe(200);
    expect(db.shoppingListItem.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'item-1',
        householdId: 'household-1',
        tripId: null,
        checkedAt: null,
      },
      data: { checkedAt: expect.any(Date), checkedById: 'user-1' },
    });
    expect(db.shoppingListItem.findFirst).toHaveBeenLastCalledWith({
      where: { id: 'item-1', householdId: 'household-1' },
      include: shoppingListItemInclude,
    });
    expect(await response.json()).toMatchObject({
      checkedById: 'user-1',
      checkedBy: 'Vlad',
    });
  });

  it("leaves the partner's tick when ticking an item they ticked", async () => {
    const theirs = row({
      checkedAt: new Date('2026-12-04T11:00:00.000Z'),
      checkedById: 'user-2',
      checkedBy: { name: 'Partner', email: 'partner@example.com' },
    });
    db.shoppingListItem.findFirst
      .mockResolvedValueOnce({ tripId: null })
      .mockResolvedValueOnce(theirs);
    db.shoppingListItem.updateMany.mockResolvedValue({ count: 0 });

    const response = await patch({ checked: true });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      checkedById: 'user-2',
      checkedBy: 'Partner',
    });
  });

  it('unticks only your own tick', async () => {
    db.shoppingListItem.findFirst
      .mockResolvedValueOnce({ tripId: null })
      .mockResolvedValueOnce(row());
    db.shoppingListItem.updateMany.mockResolvedValue({ count: 1 });

    const response = await patch({ checked: false });

    expect(response.status).toBe(200);
    expect(db.shoppingListItem.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'item-1',
        householdId: 'household-1',
        tripId: null,
        checkedById: 'user-1',
      },
      data: { checkedAt: null, checkedById: null },
    });
  });

  it('answers 409 when a trip took the item meanwhile', async () => {
    db.shoppingListItem.findFirst
      .mockResolvedValueOnce({ tripId: null })
      .mockResolvedValueOnce(row({ tripId: 'trip-1' }));
    db.shoppingListItem.updateMany.mockResolvedValue({ count: 0 });

    const response = await patch({ checked: true });

    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe('Already bought');
  });

  it('answers 404 when the item was deleted meanwhile', async () => {
    db.shoppingListItem.findFirst
      .mockResolvedValueOnce({ tripId: null })
      .mockResolvedValueOnce(null);
    db.shoppingListItem.updateMany.mockResolvedValue({ count: 0 });

    const response = await patch({ checked: false });

    expect(response.status).toBe(404);
  });
});

describe('DELETE /api/shopping/items/[id]', () => {
  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await del()).status).toBe(401);
    expect(db.shoppingListItem.deleteMany).not.toHaveBeenCalled();
  });

  it("answers 404 for another household's item", async () => {
    db.shoppingListItem.findFirst.mockResolvedValue(null);

    expect((await del()).status).toBe(404);
    expect(db.shoppingListItem.deleteMany).not.toHaveBeenCalled();
  });

  it('answers 409 for an item a trip has taken', async () => {
    db.shoppingListItem.findFirst.mockResolvedValue({ tripId: 'trip-1' });

    const response = await del();

    expect(response.status).toBe(409);
    expect(db.shoppingListItem.deleteMany).not.toHaveBeenCalled();
  });

  const notPartnerTicked = {
    OR: [{ checkedById: null }, { checkedById: 'user-1' }],
  };

  it('deletes an open item', async () => {
    db.shoppingListItem.findFirst.mockResolvedValue({
      tripId: null,
      checkedById: null,
    });
    db.shoppingListItem.deleteMany.mockResolvedValue({ count: 1 });

    const response = await del();

    expect(response.status).toBe(204);
    expect(db.shoppingListItem.deleteMany).toHaveBeenCalledWith({
      where: {
        id: 'item-1',
        householdId: 'household-1',
        tripId: null,
        ...notPartnerTicked,
      },
    });
  });

  it('deletes an item you ticked yourself', async () => {
    db.shoppingListItem.findFirst.mockResolvedValue({
      tripId: null,
      checkedById: 'user-1',
    });
    db.shoppingListItem.deleteMany.mockResolvedValue({ count: 1 });

    expect((await del()).status).toBe(204);
  });

  it('answers 409 for an item the partner ticked: it is in their basket', async () => {
    db.shoppingListItem.findFirst.mockResolvedValue({
      tripId: null,
      checkedById: 'user-2',
    });

    const response = await del();

    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe('Ticked by your partner');
    expect(db.shoppingListItem.deleteMany).not.toHaveBeenCalled();
  });

  it('answers "Already bought" when the partner ticked it and a trip took it before the delete', async () => {
    db.shoppingListItem.findFirst
      .mockResolvedValueOnce({ tripId: null, checkedById: null })
      .mockResolvedValueOnce({ tripId: 'trip-1', checkedById: 'user-2' });
    db.shoppingListItem.deleteMany.mockResolvedValue({ count: 0 });

    const response = await del();

    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe('Already bought');
  });

  it('answers 409 when the partner ticked it just before the delete', async () => {
    db.shoppingListItem.findFirst
      .mockResolvedValueOnce({ tripId: null, checkedById: null })
      .mockResolvedValueOnce({ tripId: null, checkedById: 'user-2' });
    db.shoppingListItem.deleteMany.mockResolvedValue({ count: 0 });

    const response = await del();

    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe('Ticked by your partner');
  });

  it('answers 404 when the item was deleted before the delete', async () => {
    db.shoppingListItem.findFirst
      .mockResolvedValueOnce({ tripId: null, checkedById: null })
      .mockResolvedValueOnce(null);
    db.shoppingListItem.deleteMany.mockResolvedValue({ count: 0 });

    expect((await del()).status).toBe(404);
  });

  it('answers 409 when a trip took the item before the delete', async () => {
    db.shoppingListItem.findFirst
      .mockResolvedValueOnce({ tripId: null, checkedById: null })
      .mockResolvedValueOnce({ tripId: 'trip-1', checkedById: null });
    db.shoppingListItem.deleteMany.mockResolvedValue({ count: 0 });

    const response = await del();

    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe('Already bought');
  });
});
