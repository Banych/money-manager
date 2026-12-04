import type { Prisma, PrismaClient, Product } from '@/generated/prisma';
import { isUniqueViolation } from '@/lib/shopping/errors';
import { escapeLikePattern, normalizeName } from '@/lib/shopping/names';

/** What the product helpers need of a client (`db` or a transaction). */
export type ProductClient = Pick<PrismaClient, 'product'>;

/** What identifies a product under its kind; '' or missing is none. */
export interface ProductIdentity {
  brand?: string | null;
  name?: string | null;
  tags?: string[];
}

const optionalName = (value: string | null | undefined): string | null => {
  const normalized = value ? normalizeName(value) : '';
  return normalized === '' ? null : normalized;
};

/** A field matched like the unique index: any case, or null for none. */
const matchName = (value: string | null) =>
  value === null
    ? null
    : { equals: escapeLikePattern(value), mode: 'insensitive' as const };

/** Tags trimmed, empty ones dropped, each once. */
const cleanTags = (tags: string[] = []) => [
  ...new Set(tags.map(normalizeName).filter((tag) => tag !== '')),
];

/**
 * The kind's product with this brand and name (each compared in any case,
 * missing matching missing, as the unique index on
 * `(kindId, lower(coalesce(brand, '')), lower(coalesce(name, '')))` does), or
 * a new one with these tags. Pass `db`, never a transaction client (see
 * `findOrCreateKind`).
 */
export async function findOrCreateProduct(
  client: ProductClient,
  householdId: string,
  kindId: string,
  identity: ProductIdentity
): Promise<Product> {
  const brand = optionalName(identity.brand);
  const name = optionalName(identity.name);
  const find = () =>
    client.product.findFirst({
      where: {
        householdId,
        kindId,
        brand: matchName(brand),
        name: matchName(name),
      },
    });
  const existing = await find();
  if (existing) return existing;
  try {
    return await client.product.create({
      data: {
        householdId,
        kindId,
        brand,
        name,
        tags: cleanTags(identity.tags),
      },
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const created = await find();
    if (!created) throw error;
    return created;
  }
}

/**
 * Each kind's "unspecified" product (no brand, no name), created where
 * missing, as a map from kind id to product id. Safe inside a transaction:
 * `skipDuplicates` is `ON CONFLICT DO NOTHING`, which skips a row another
 * request inserted first instead of aborting the transaction.
 */
export async function ensureUnspecifiedProducts(
  client: ProductClient,
  householdId: string,
  kindIds: string[]
): Promise<Map<string, string>> {
  const unique = [...new Set(kindIds)];
  if (unique.length === 0) return new Map();
  const data: Prisma.ProductCreateManyInput[] = unique.map((kindId) => ({
    householdId,
    kindId,
    brand: null,
    name: null,
    tags: [],
  }));
  await client.product.createMany({ data, skipDuplicates: true });
  const rows = await client.product.findMany({
    where: { householdId, kindId: { in: unique }, brand: null, name: null },
    select: { id: true, kindId: true },
  });
  return new Map(rows.map((row) => [row.kindId, row.id]));
}
