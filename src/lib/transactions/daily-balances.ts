import { Prisma, type TransactionType } from '@/generated/prisma';
import { moneyToNumber } from '@/lib/money';

export interface BalanceRow {
  date: Date;
  type: TransactionType;
  amount: Prisma.Decimal;
}

/**
 * An account's balance at the end of each day, worked back from its balance
 * now: at the end of a day it was the balance less every entry dated after
 * that day (future-dated ones too, as the balance holds them). Summed in
 * `Decimal`; `ends` are the days' last milliseconds, oldest first.
 */
export function dailyBalances(
  balance: Prisma.Decimal,
  rows: BalanceRow[],
  ends: Date[]
): number[] {
  return ends.map((end) => {
    let value = new Prisma.Decimal(balance);
    for (const row of rows) {
      if (row.date <= end) continue;
      value =
        row.type === 'INCOME'
          ? value.minus(row.amount)
          : value.plus(row.amount);
    }
    return moneyToNumber(value);
  });
}
