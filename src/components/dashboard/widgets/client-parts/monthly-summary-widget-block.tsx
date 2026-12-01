'use client';

import { formatBalance } from '@/constants/accounts';
import { useTransactionTotals } from '@/hooks/useTransactions';
import { CurrencyTotals, TransactionTotals } from '@/lib/transactions/totals';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { FC } from 'react';

type MonthlySummaryWidgetBlockProps = {
  initialTotals: TransactionTotals;
  firstDayOfMonth: Date;
  lastDayOfMonth: Date;
};

const CurrencySummary: FC<{ totals: CurrencyTotals; showLabel: boolean }> = ({
  totals: { currency, income, expenses },
  showLabel,
}) => {
  const netIncome = income - expenses;

  return (
    <div>
      {showLabel && (
        <p className="mb-1 text-xs font-medium text-gray-500">{currency}</p>
      )}
      <div className="grid grid-cols-3 gap-3 text-center">
        <div className="rounded-lg bg-green-50 p-3">
          <div className="mb-1 flex items-center justify-center gap-1">
            <ArrowUpIcon className="h-4 w-4 text-green-600" />
            <p className="text-xs font-medium text-green-700">Income</p>
          </div>
          <p className="text-lg font-bold text-green-600">
            +{formatBalance(income, currency, false)}
          </p>
        </div>

        <div className="rounded-lg bg-red-50 p-3">
          <div className="mb-1 flex items-center justify-center gap-1">
            <ArrowDownIcon className="h-4 w-4 text-red-600" />
            <p className="text-xs font-medium text-red-700">Expenses</p>
          </div>
          <p className="text-lg font-bold text-red-600">
            -{formatBalance(expenses, currency, false)}
          </p>
        </div>

        <div
          className={`rounded-lg p-3 ${netIncome >= 0 ? 'bg-blue-50' : 'bg-orange-50'}`}
        >
          <div className="mb-1 flex items-center justify-center gap-1">
            {netIncome >= 0 ? (
              <TrendingUp className="h-4 w-4 text-blue-600" />
            ) : (
              <TrendingDown className="h-4 w-4 text-orange-600" />
            )}
            <p
              className={`text-xs font-medium ${netIncome >= 0 ? 'text-blue-700' : 'text-orange-700'}`}
            >
              Net
            </p>
          </div>
          <p
            className={`text-lg font-bold ${netIncome >= 0 ? 'text-blue-600' : 'text-orange-600'}`}
          >
            {netIncome >= 0 ? '+' : '-'}
            {formatBalance(Math.abs(netIncome), currency, false)}
          </p>
        </div>
      </div>
    </div>
  );
};

const MonthlySummaryWidgetBlock: FC<MonthlySummaryWidgetBlockProps> = ({
  initialTotals,
  firstDayOfMonth,
  lastDayOfMonth,
}) => {
  const { data: totals = initialTotals } = useTransactionTotals(
    firstDayOfMonth,
    lastDayOfMonth,
    initialTotals
  );

  return (
    <div className="space-y-3">
      {totals.currencies.map((currencyTotals) => (
        <CurrencySummary
          key={currencyTotals.currency}
          totals={currencyTotals}
          showLabel={totals.currencies.length > 1}
        />
      ))}
    </div>
  );
};

export default MonthlySummaryWidgetBlock;
