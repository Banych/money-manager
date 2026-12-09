import { Prisma } from '@/generated/prisma';
import { ShoppingNotFoundError } from '@/lib/shopping/errors';
import {
  findKindByName,
  findOrCreateKind,
  type KindClient,
} from '@/lib/shopping/kinds';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const kindFindFirst = vi.fn();
const kindCreate = vi.fn();
const categoryFindFirst = vi.fn();
const client = {
  productKind: { findFirst: kindFindFirst, create: kindCreate },
  productCategory: { findFirst: categoryFindFirst },
} as unknown as KindClient;

const stored = {
  id: 'kind-1',
  householdId: 'household-1',
  name: 'Chicken wings',
  categoryId: null,
};

const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });

beforeEach(() => {
  kindFindFirst.mockReset();
  kindCreate.mockReset();
  categoryFindFirst.mockReset();
});

describe('findOrCreateKind', () => {
  it('reuses a kind regardless of case and spaces', async () => {
    kindFindFirst.mockResolvedValue(stored);

    const kind = await findOrCreateKind(
      client,
      'household-1',
      ' chicken  WINGS'
    );

    expect(kindFindFirst).toHaveBeenCalledWith({
      where: {
        householdId: 'household-1',
        name: { equals: 'chicken WINGS', mode: 'insensitive' },
      },
    });
    expect(kind).toBe(stored);
    expect(kindCreate).not.toHaveBeenCalled();
  });

  it('matches a name with LIKE wildcards literally', async () => {
    kindFindFirst.mockResolvedValue(null);
    kindCreate.mockResolvedValue({ ...stored, name: 'Milk 3.5%' });

    await findOrCreateKind(client, 'household-1', 'Milk 3.5%');

    expect(kindFindFirst).toHaveBeenCalledWith({
      where: {
        householdId: 'household-1',
        name: { equals: 'Milk 3.5\\%', mode: 'insensitive' },
      },
    });
    expect(kindCreate).toHaveBeenCalledWith({
      data: {
        householdId: 'household-1',
        name: 'Milk 3.5%',
        categoryId: undefined,
      },
    });
  });

  it('creates the kind with the normalised name and category when none is found', async () => {
    categoryFindFirst.mockResolvedValue({ id: 'cat-1' });
    kindFindFirst.mockResolvedValue(null);
    kindCreate.mockResolvedValue({ ...stored, categoryId: 'cat-1' });

    const kind = await findOrCreateKind(
      client,
      'household-1',
      ' Chicken  wings ',
      'cat-1'
    );

    expect(kindCreate).toHaveBeenCalledWith({
      data: {
        householdId: 'household-1',
        name: 'Chicken wings',
        categoryId: 'cat-1',
      },
    });
    expect(kind.categoryId).toBe('cat-1');
  });

  it("refuses another household's category before looking up the kind", async () => {
    categoryFindFirst.mockResolvedValue(null);

    await expect(
      findOrCreateKind(client, 'household-1', 'Milk', 'cat-foreign')
    ).rejects.toEqual(new ShoppingNotFoundError('Category not found'));
    expect(categoryFindFirst).toHaveBeenCalledWith({
      where: { id: 'cat-foreign', householdId: 'household-1' },
      select: { id: true },
    });
    expect(kindFindFirst).not.toHaveBeenCalled();
    expect(kindCreate).not.toHaveBeenCalled();
  });

  it('re-reads the kind after a unique violation', async () => {
    kindFindFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(stored);
    kindCreate.mockRejectedValue(uniqueViolation());

    const kind = await findOrCreateKind(client, 'household-1', 'Chicken wings');

    expect(kind).toBe(stored);
    expect(kindFindFirst).toHaveBeenCalledTimes(2);
  });

  it('rethrows any other create error unchanged', async () => {
    const failure = new Error('connection lost');
    kindFindFirst.mockResolvedValue(null);
    kindCreate.mockRejectedValue(failure);

    await expect(findOrCreateKind(client, 'household-1', 'Milk')).rejects.toBe(
      failure
    );
  });
});

describe('findKindByName', () => {
  it('looks the name up normalised, escaped and in any case, creating nothing', async () => {
    kindFindFirst.mockResolvedValue(null);

    const kind = await findKindByName(client, 'household-1', ' Milk  3.5% ');

    expect(kind).toBeNull();
    expect(kindFindFirst).toHaveBeenCalledWith({
      where: {
        householdId: 'household-1',
        name: { equals: 'Milk 3.5\\%', mode: 'insensitive' },
      },
    });
    expect(kindCreate).not.toHaveBeenCalled();
  });
});
