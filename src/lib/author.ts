/** Who logged a transaction, as the household sees them. */
export interface TransactionAuthor {
  name: string | null;
  email: string;
}

/** The Prisma select that feeds {@link authorName}. */
export const authorSelect = { select: { name: true, email: true } } as const;

/**
 * The author's display name: their name, else the part of their email
 * before the `@`.
 */
export const authorName = (
  author: TransactionAuthor | null | undefined
): string | null => {
  const name = author?.name?.trim();
  if (name) return name;
  const local = author?.email.split('@')[0]?.trim();
  return local || null;
};
