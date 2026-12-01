'use client';

import { Badge } from '@/components/ui/badge';
import { CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useTransactionTotals } from '@/hooks/useTransactions';
import { TransactionTotals } from '@/lib/transactions/totals';
import { Receipt } from 'lucide-react';
import { FC } from 'react';

type ExpensesIncomeWidgetHeaderProps = {
  initialTotals: TransactionTotals;
  firstDayOfMonth: Date;
  lastDayOfMonth: Date;
};

const ExpensesIncomeWidgetHeaderContent: FC<
  ExpensesIncomeWidgetHeaderProps
> = ({ initialTotals, firstDayOfMonth, lastDayOfMonth }) => {
  const { data: totals = initialTotals } = useTransactionTotals(
    firstDayOfMonth,
    lastDayOfMonth,
    initialTotals
  );

  const hasTransactions = totals.count > 0;

  return (
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <Receipt className="h-5 w-5 text-green-600" />
        Expenses & Income
        <Badge
          variant="secondary"
          className="ml-auto"
        >
          {hasTransactions ? `${totals.count} Transactions` : 'No Data'}
        </Badge>
      </CardTitle>
      <CardDescription>
        {hasTransactions
          ? "This month's financial activity"
          : 'Add transactions to see your financial activity'}
      </CardDescription>
    </CardHeader>
  );
};

export default ExpensesIncomeWidgetHeaderContent;
