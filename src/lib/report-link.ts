import { TransactionType } from '@/generated/prisma';

/**
 * The transaction list behind one figure of the monthly report: the same
 * month, type, category and currency, so its entries add up to that figure
 * (the report's totals are per currency; without it a category spent in two
 * currencies would open one mixed list). A null category is the "No
 * category" row, which opens the list of entries without one.
 */
export const reportListHref = (params: {
  from: Date;
  to: Date;
  type: TransactionType;
  category: string | null;
  currency: string;
}) =>
  `/transactions?${new URLSearchParams({
    type: params.type,
    ...(params.category === null
      ? { uncategorized: '1' }
      : { category: params.category }),
    currency: params.currency,
    from: params.from.toISOString(),
    to: params.to.toISOString(),
  })}`;
