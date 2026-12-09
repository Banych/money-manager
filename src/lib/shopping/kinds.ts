import type { PrismaClient, ProductKind } from '@/generated/prisma';
import {
  isUniqueViolation,
  ShoppingNotFoundError,
} from '@/lib/shopping/errors';
import { escapeLikePattern, normalizeName } from '@/lib/shopping/names';

/** What `findOrCreateKind` needs of a client. */
export type KindClient = Pick<PrismaClient, 'productKind' | 'productCategory'>;

/**
 * The household's kind with this name, compared case-insensitively after
 * normalising (as the `lower(name)` index compares), or null. Creates
 * nothing, so a caller can check a whole request before writing.
 */
export function findKindByName(
  client: Pick<PrismaClient, 'productKind'>,
  householdId: string,
  name: string
): Promise<ProductKind | null> {
  return client.productKind.findFirst({
    where: {
      householdId,
      name: {
        equals: escapeLikePattern(normalizeName(name)),
        mode: 'insensitive',
      },
    },
  });
}

/**
 * The household's kind with this name, compared case-insensitively after
 * normalising, or a new one (with `categoryId`, when given). A category
 * outside the household is refused first, whether or not the kind exists.
 *
 * Pass `db`, never a transaction client: when another request creates the
 * same name at the same moment, the create fails on the unique index and the
 * kind is read again, which an aborted transaction would refuse.
 */
export async function findOrCreateKind(
  client: KindClient,
  householdId: string,
  name: string,
  categoryId?: string
): Promise<ProductKind> {
  if (categoryId !== undefined) {
    const category = await client.productCategory.findFirst({
      where: { id: categoryId, householdId },
      select: { id: true },
    });
    if (!category) throw new ShoppingNotFoundError('Category not found');
  }

  const normalized = normalizeName(name);
  const find = () => findKindByName(client, householdId, normalized);

  const existing = await find();
  if (existing) return existing;

  try {
    return await client.productKind.create({
      data: { householdId, name: normalized, categoryId },
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const created = await find();
    if (!created) throw error;
    return created;
  }
}
