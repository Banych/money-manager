import ExpensesIncomeWidgetHeaderContent from '@/components/dashboard/widgets/client-parts/expenses-income-widget-header';
import MonthlySummaryWidgetBlock from '@/components/dashboard/widgets/client-parts/monthly-summary-widget-block';
import RecentTransactionsWidgetBlock from '@/components/dashboard/widgets/client-parts/recent-transactions-widget-block';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { toJsonMoney } from '@/lib/money';
import { getTransactionTotals } from '@/lib/queries/transactions';
import { Eye, Plus, Receipt } from 'lucide-react';
import Link from 'next/link';

export default async function ServerExpensesIncomeWidget() {
  const session = await getAuthSession();

  if (!session?.user) {
    return (
      <Card className="transition-shadow hover:shadow-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Receipt className="h-5 w-5 text-green-600" />
            Expenses & Income
          </CardTitle>
          <CardDescription>
            Please sign in to view your transactions
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  // Get current month date range
  const now = new Date();
  const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastDayOfMonth = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
    23,
    59,
    59
  );

  // Month totals are aggregated in the database (no page size), in parallel
  // with the 3 most recent transactions for display
  const [monthlyTotals, recentTransactions] = await Promise.all([
    getTransactionTotals({
      householdId: session.user.householdId,
      from: firstDayOfMonth,
      to: lastDayOfMonth,
    }),
    db.transaction.findMany({
      where: {
        account: { householdId: session.user.householdId },
      },
      include: {
        account: {
          select: {
            id: true,
            name: true,
            currency: true,
            type: true,
          },
        },
      },
      orderBy: {
        date: 'desc',
      },
      take: 3,
    }),
  ]);

  const hasTransactions = monthlyTotals.count > 0;

  return (
    <Card className="transition-shadow hover:shadow-lg">
      <ExpensesIncomeWidgetHeaderContent
        initialTotals={monthlyTotals}
        firstDayOfMonth={firstDayOfMonth}
        lastDayOfMonth={lastDayOfMonth}
      />

      <CardContent className="space-y-4">
        {hasTransactions ? (
          <>
            <MonthlySummaryWidgetBlock
              firstDayOfMonth={firstDayOfMonth}
              initialTotals={monthlyTotals}
              lastDayOfMonth={lastDayOfMonth}
            />

            <RecentTransactionsWidgetBlock
              firstDayOfMonth={firstDayOfMonth}
              initialTransactions={toJsonMoney(recentTransactions)}
              lastDayOfMonth={lastDayOfMonth}
            />
          </>
        ) : (
          <div className="py-8 text-center">
            <Receipt className="mx-auto mb-2 h-12 w-12 text-gray-400" />
            <p className="mb-1 text-sm text-gray-500">No transactions yet</p>
            <p className="mb-4 text-xs text-gray-400">
              Add your first transaction to see financial insights
            </p>
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-2 pt-2">
          <Button
            size="sm"
            className="flex-1"
            asChild
          >
            <Link href="/transactions/new">
              <Plus className="mr-1 h-4 w-4" />
              Add Transaction
            </Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            asChild
          >
            <Link href="/transactions">
              <Eye className="mr-1 h-4 w-4" />
              View All
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
