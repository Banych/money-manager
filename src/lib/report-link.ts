import { TransactionType } from '@/generated/prisma';

/**
 * The transaction list behind one figure of the monthly report: the same
 * month, type, category and currency, so its entries add up to that figure
 * (the report's totals are per currency; without it a category spent in two
 * currencies would open one mixed list).
 */
export const reportListHref = (params: {
  from: Date;
  to: Date;
  type: TransactionType;
  category: string;
  currency: string;
}) =>
  `/transactions?${new URLSearchParams({
    type: params.type,
    category: params.category,
    currency: params.currency,
    from: params.from.toISOString(),
    to: params.to.toISOString(),
  })}`;
