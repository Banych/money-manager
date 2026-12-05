'use client';

import AddListItemForm from '@/components/shopping/add-list-item-form';
import FinishTripDialog from '@/components/shopping/finish-trip-dialog';
import PendingTrips from '@/components/shopping/pending-trips';
import ShoppingListLine from '@/components/shopping/shopping-list-line';
import { Button } from '@/components/ui/button';
import EmptyState from '@/components/ui/empty-state';
import { useAccounts } from '@/hooks/useAccounts';
import { useCreateTransaction } from '@/hooks/useTransactions';
import { formatMoney } from '@/lib/format-money';
import { transactionAddedMessage } from '@/lib/transaction-entry';
import { toast } from 'sonner';
import { useOfflineQueue } from '@/hooks/useOfflineQueue';
import {
  useDeleteListItem,
  useProductCategories,
  useShoppingList,
} from '@/hooks/useShoppingList';
import { useShops } from '@/hooks/useShoppingTrips';
import { applyQueueToList } from '@/lib/shopping/offline-queue';
import type {
  ProductCategoryJson,
  ShoppingListItemJson,
} from '@/lib/queries/shopping';
import type { PendingTripJson } from '@/lib/queries/shopping-trips';
import { groupShoppingList } from '@/lib/shopping/list-view';
import { ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

interface ShoppingPageClientProps {
  userId: string;
  /** The user's name as the list shows it (\`authorName()\`). */
  userName: string | null;
  initialItems: ShoppingListItemJson[];
  initialCategories: ProductCategoryJson[];
  initialPendingTrips: PendingTripJson[];
}

/** The shared shopping list: add at the top, sections by category below. */
export default function ShoppingPageClient({
  userId,
  userName,
  initialItems,
  initialCategories,
  initialPendingTrips,
}: ShoppingPageClientProps) {
  const [finishing, setFinishing] = useState(false);
  const { data: serverItems = [] } = useShoppingList(initialItems);
  const { state: queue, flush, discard } = useOfflineQueue(userId);
  // Fetched while there is signal, so finishing works without it.
  const { data: accounts = [] } = useAccounts();
  const { mutate: logExpense, isPending: loggingExpense } =
    useCreateTransaction();
  useShops();
  const items = applyQueueToList(serverItems, queue, {
    id: userId,
    name: userName,
  });
  const waiting = queue.changes.length;
  const { data: categories = [] } = useProductCategories(initialCategories);
  const { mutate: deleteItem } = useDeleteListItem(userId);

  const groups = groupShoppingList(items);
  const lines = groups.flatMap((group) => group.lines);
  // Counted in lines, as the list shows them (one line per kind).
  const ticked = lines.filter((line) => line.checked).length;
  // A trip takes only your own ticks (shopping spec, both shopping at once).
  const myTicked = lines.filter(
    (line) => line.checked && line.checkedById === userId
  ).length;

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <div className="mb-4 flex items-baseline justify-between">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-bold text-gray-900">Shopping list</h1>
          <Link
            href="/shopping/prices"
            className="inline-flex min-h-11 items-center text-sm font-medium text-gray-700 underline underline-offset-4"
          >
            Prices
          </Link>
          <Link
            href="/shopping/recipes"
            className="inline-flex min-h-11 items-center text-sm font-medium text-gray-700 underline underline-offset-4"
          >
            Recipes
          </Link>
        </div>
        {lines.length > 0 && (
          <p className="text-sm text-gray-500">
            {ticked} of {lines.length} ticked
          </p>
        )}
      </div>

      {waiting > 0 && (
        <div className="mb-3 flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span>
            {waiting} {waiting === 1 ? 'change' : 'changes'} waiting to send
          </span>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => void flush()}
          >
            Send now
          </Button>
        </div>
      )}
      {queue.changes.map((change) =>
        change.type === 'finish' ? (
          <p
            key={change.id}
            className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
          >
            Trip at {change.shopName}: waiting to send.
          </p>
        ) : null
      )}
      {queue.failed.map((failed) => {
        const account = failed.payment
          ? accounts.find((a) => a.id === failed.payment!.accountId)
          : undefined;
        const paid =
          failed.payment && account
            ? formatMoney(failed.payment.amount, account.currency)
            : failed.payment?.amount.toFixed(2);
        return (
          <div
            key={failed.id}
            role="alert"
            className="mb-3 space-y-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900"
          >
            <p>
              The trip at {failed.shopName} made without signal was not saved:{' '}
              {failed.message}.
              {paid &&
                ` You paid ${paid}${account ? ` from ${account.name}` : ''}.`}
            </p>
            <div className="flex gap-2">
              {failed.payment && (
                <Button
                  type="button"
                  className="h-11"
                  disabled={loggingExpense}
                  onClick={() => {
                    const payment = failed.payment!;
                    logExpense(
                      {
                        amount: payment.amount,
                        type: 'EXPENSE',
                        date: payment.date,
                        accountId: payment.accountId,
                        category: 'Food & Groceries',
                        description: failed.shopName,
                      },
                      {
                        onSuccess: () => {
                          toast.success(
                            transactionAddedMessage(
                              'EXPENSE',
                              payment.amount,
                              account?.currency
                            )
                          );
                          discard(failed.id);
                        },
                      }
                    );
                  }}
                >
                  Log as expense
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => discard(failed.id)}
              >
                Discard
              </Button>
            </div>
          </div>
        );
      })}

      <AddListItemForm
        categories={categories}
        userId={userId}
        items={items}
      />

      {myTicked > 0 && (
        <Button
          type="button"
          className="mt-4 h-11 w-full"
          onClick={() => setFinishing(true)}
        >
          Finish trip ({myTicked})
        </Button>
      )}
      <FinishTripDialog
        userId={userId}
        open={finishing}
        onOpenChange={setFinishing}
        tickedCount={myTicked}
      />

      <PendingTrips initialTrips={initialPendingTrips} />

      {groups.length === 0 ? (
        <EmptyState
          icon={<ShoppingCart className="h-12 w-12" />}
          title="Nothing on the list"
          description="Add what the household needs above; it shows up on both phones."
        />
      ) : (
        <div className="mt-6 space-y-6">
          {groups.map((group) => (
            <section
              key={group.key}
              aria-labelledby={`shopping-group-${group.key}`}
            >
              <h2
                id={`shopping-group-${group.key}`}
                className="mb-2 text-sm font-semibold tracking-wide text-gray-500 uppercase"
              >
                {group.label}
              </h2>
              <ul className="divide-y rounded-lg border bg-white">
                {group.lines.map((line) => (
                  <ShoppingListLine
                    key={line.key}
                    line={line}
                    userId={userId}
                    onDeleteItem={(item) => deleteItem(item)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
