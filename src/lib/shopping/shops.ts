import type { PrismaClient, Shop } from '@/generated/prisma';
import { isUniqueViolation } from '@/lib/shopping/errors';
import { escapeLikePattern, normalizeName } from '@/lib/shopping/names';

/** What `findOrCreateShop` needs of a client. */
export type ShopClient = Pick<PrismaClient, 'shop'>;

/**
 * The household's shop with this name (any case, normalised), or a new one.
 * Pass `db`, never a transaction client: a concurrent create is recovered by
 * reading again, which an aborted transaction would refuse.
 */
export async function findOrCreateShop(
  client: ShopClient,
  householdId: string,
  name: string
): Promise<Shop> {
  const normalized = normalizeName(name);
  const find = () =>
    client.shop.findFirst({
      where: {
        householdId,
        name: { equals: escapeLikePattern(normalized), mode: 'insensitive' },
      },
    });
  const existing = await find();
  if (existing) return existing;
  try {
    return await client.shop.create({
      data: { householdId, name: normalized },
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const created = await find();
    if (!created) throw error;
    return created;
  }
}
