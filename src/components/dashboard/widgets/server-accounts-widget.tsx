import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { formatBalance } from '@/constants/accounts';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { moneyToNumber } from '@/lib/money';
import { getBalanceTotals } from '@/lib/queries/transactions';
import { CreditCard, Eye, PiggyBank, Plus, Wallet } from 'lucide-react';
import Link from 'next/link';

export default async function ServerAccountsWidget() {
  const session = await getAuthSession();

  if (!session?.user) {
    return (
      <div className="text-center">Please sign in to view your accounts.</div>
    );
  }

  // The 3 most recently used accounts for the preview list, and the balance
  // of every account summed per currency (never across currencies)
  const [accounts, accountsAmount, balanceTotals] = await Promise.all([
    db.financialAccount.findMany({
      where: {
        householdId: session.user.householdId,
      },
      orderBy: {
        lastActivity: 'desc',
      },
      take: 3,
    }),
    db.financialAccount.count({
      where: {
        householdId: session.user.householdId,
      },
    }),
    getBalanceTotals(session.user.householdId),
  ]);

  // Get account type icons
  const getAccountIcon = (type: string) => {
    switch (type) {
      case 'BANK_ACCOUNT':
        return <CreditCard className="h-4 w-4" />;
      case 'SAVINGS':
        return <PiggyBank className="h-4 w-4" />;
      case 'CASH':
      default:
        return <Wallet className="h-4 w-4" />;
    }
  };

  return (
    <Card className="transition-shadow hover:shadow-lg">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2">
          <Wallet className="h-5 w-5 text-blue-600" />
          Financial Accounts
          {accountsAmount > 0 && (
            <Badge
              variant="secondary"
              className="ml-auto"
            >
              {accountsAmount}
            </Badge>
          )}
        </CardTitle>
        <CardDescription>Your money across all accounts</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Total balance, one per currency */}
        <div className="rounded-lg bg-blue-50 p-4 text-center">
          {balanceTotals.length > 0 ? (
            balanceTotals.map(({ currency, balance }) => (
              <p
                key={currency}
                className="text-2xl font-bold text-blue-600"
              >
                {formatBalance(balance, currency)}
              </p>
            ))
          ) : (
            <p className="text-2xl font-bold text-blue-600">
              {formatBalance(0, 'EUR')}
            </p>
          )}
          <p className="mt-1 text-sm text-gray-600">
            Total Balance
            {balanceTotals.length > 1 &&
              ` · ${balanceTotals.length} currencies`}
          </p>
        </div>

        {/* Account Preview */}
        {accounts.length > 0 ? (
          <div>
            <h4 className="mb-2 text-sm font-medium text-gray-700">
              Recent Accounts
            </h4>
            <div className="max-h-24 space-y-2 overflow-y-auto">
              {accounts.map((account) => (
                <div
                  key={account.id}
                  className="flex items-center justify-between rounded bg-gray-50 p-2 text-sm"
                >
                  <div className="flex items-center gap-2">
                    <div className="text-gray-600">
                      {getAccountIcon(account.type)}
                    </div>
                    <span
                      className="max-w-20 truncate font-medium"
                      title={account.name}
                    >
                      {account.name}
                    </span>
                  </div>
                  <span className="text-sm font-semibold">
                    {formatBalance(
                      moneyToNumber(account.balance),
                      account.currency
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="py-4 text-center">
            <Wallet className="mx-auto mb-2 h-8 w-8 text-gray-400" />
            <p className="text-sm text-gray-500">No accounts yet</p>
            <p className="text-xs text-gray-400">
              Create your first account to get started
            </p>
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-2 pt-2">
          <Button
            asChild
            size="sm"
            className="flex-1"
          >
            <Link href="/accounts/new">
              <Plus className="mr-1 h-4 w-4" />
              Add Account
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="flex-1"
          >
            <Link href="/accounts">
              <Eye className="mr-1 h-4 w-4" />
              View All
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
