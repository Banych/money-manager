import { PrismaClient } from '@/generated/prisma';
import type { TransactionAuthor } from '@/lib/author';
import type { TransactionJson } from '@/lib/money';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const db = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db;

export type TransactionWithAccount = TransactionJson & {
  account: {
    id: string;
    name: string;
    currency: string;
  };
  /** Who logged it; optional because not every response carries it. */
  user?: TransactionAuthor;
};
