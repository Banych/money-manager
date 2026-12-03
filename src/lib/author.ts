/** Who logged a transaction, as the household sees them. */
export interface TransactionAuthor {
  name: string | null;
  email: string;
}

/** The Prisma select that feeds {@link authorName}. */
export const authorSelect = { select: { name: true, email: true } } as const;

/**
 * The author's display name: the first word of their name (Google gives the
 * full name, which a phone's list row cuts off), else the part of their
 * email before the `@`.
 */
export const authorName = (
  author: TransactionAuthor | null | undefined
): string | null => {
  const name = author?.name?.trim().split(/\s+/)[0];
  if (name) return name;
  const local = author?.email.split('@')[0]?.trim();
  return local || null;
};
