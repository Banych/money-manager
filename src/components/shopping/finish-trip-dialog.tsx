'use client';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAccounts } from '@/hooks/useAccounts';
import {
  useAttachableExpenses,
  useFinishTrip,
  useShops,
} from '@/hooks/useShoppingTrips';
import { formatShort } from '@/lib/date';
import { formatMoney } from '@/lib/format-money';
import { normalizeName } from '@/lib/shopping/names';
import {
  parseAmountInput,
  transactionAddedMessage,
} from '@/lib/transaction-entry';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useOnline } from '@/hooks/useOnline';
import { useState } from 'react';

interface FinishTripDialogProps {
  userId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** How many of the user's own ticked items the trip will take. */
  tickedCount: number;
}

type Mode = 'attach' | 'log';

/**
 * "Finish trip" (spec flow 3): the shop, then the payment, either an expense
 * already logged in the last 2 days, or one logged now. Opens the receipt
 * step when done.
 */
export default function FinishTripDialog({
  userId,
  open,
  onOpenChange,
  tickedCount,
}: FinishTripDialogProps) {
  const router = useRouter();
  const [shopText, setShopText] = useState('');
  const [mode, setMode] = useState<Mode>('log');
  const [expenseId, setExpenseId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState('');
  const [amountText, setAmountText] = useState('');
  // One id per dialog opening: a retry after a lost answer is recognised.
  const [clientId, setClientId] = useState(() => crypto.randomUUID());

  const { data: shops = [] } = useShops(open);

  const { data: accounts = [] } = useAccounts();
  const { mutate: finish, isPending } = useFinishTrip(userId);
  // Without signal only "Log it now" works: attaching needs the server's list.
  const online = useOnline();
  const effectiveMode: Mode = online ? mode : 'log';
  const { data: expenses = [] } = useAttachableExpenses(open && online);

  const shopName = normalizeName(shopText);
  const knownShop = shops.find(
    (shop) => shop.name.toLowerCase() === shopName.toLowerCase()
  );
  // Before anything is typed, the shops used most recently (the API's order).
  const shopSuggestions = knownShop
    ? []
    : shops
        .filter((shop) =>
          shop.name.toLowerCase().startsWith(shopName.toLowerCase())
        )
        .slice(0, 6);
  const amount = parseAmountInput(amountText);
  const amountValid =
    amount !== undefined && !Number.isNaN(amount) && amount > 0;
  const expenseListed = expenses.some((expense) => expense.id === expenseId);
  const paymentReady =
    effectiveMode === 'attach'
      ? expenseListed
      : accountId !== '' && amountValid;
  const canFinish = shopName !== '' && paymentReady && !isPending;

  // Closing starts the next opening afresh: a new id, nothing selected
  // (an expense picked before may be attached by the partner meanwhile).
  const close = (next: boolean) => {
    if (!next) {
      setClientId(crypto.randomUUID());
      setExpenseId(null);
      setAmountText('');
    }
    onOpenChange(next);
  };

  const submit = () => {
    if (!canFinish) return;
    finish(
      {
        shopName: knownShop?.name ?? shopName,
        input: {
          clientId,
          ...(knownShop ? { shopId: knownShop.id } : { shopName }),
          payment:
            effectiveMode === 'attach'
              ? { mode: 'attach', transactionId: expenseId! }
              : {
                  mode: 'log',
                  accountId,
                  amount: amount!,
                  date: new Date().toISOString(),
                },
        },
      },
      {
        onSuccess: ({ id }) => {
          if (id === null) {
            toast.success(
              online
                ? 'Trip saved on this phone; it is sent right after the changes still waiting.'
                : 'Trip saved on this phone; it will be sent when the signal is back.'
            );
            close(false);
            return;
          }
          const account = accounts.find((a) => a.id === accountId);
          toast.success(
            effectiveMode === 'log'
              ? transactionAddedMessage('EXPENSE', amount!, account?.currency)
              : 'Trip saved with the expense already logged.'
          );
          close(false);
          router.push(`/shopping/trips/${id}`);
        },
        onError: () => setExpenseId(null),
      }
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={close}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Finish trip</DialogTitle>
          <DialogDescription>
            Takes your {tickedCount} ticked{' '}
            {tickedCount === 1 ? 'item' : 'items'} off the list. Prices come
            later, from the receipt.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <label
              htmlFor="finish-shop"
              className="text-sm font-medium"
            >
              Shop
            </label>
            <Input
              id="finish-shop"
              value={shopText}
              onChange={(event) => setShopText(event.target.value)}
              placeholder="e.g. Lidl"
              autoComplete="off"
              maxLength={60}
              className="h-11"
            />
            {shopSuggestions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {shopSuggestions.map((shop) => (
                  <Button
                    key={shop.id}
                    type="button"
                    variant="outline"
                    className="h-11"
                    onClick={() => setShopText(shop.name)}
                  >
                    {shop.name}
                  </Button>
                ))}
              </div>
            )}
          </div>

          {!online && (
            <p className="text-sm text-rise">
              No signal: log the payment now; the trip is sent when the signal
              is back.
            </p>
          )}
          <div
            className={cn('grid grid-cols-2 gap-2', !online && 'hidden')}
            role="radiogroup"
            aria-label="Payment"
          >
            {(
              [
                ['log', 'Log it now'],
                ['attach', 'Already logged'],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                type="button"
                role="radio"
                aria-checked={effectiveMode === value}
                variant={effectiveMode === value ? 'default' : 'outline'}
                className="h-11"
                onClick={() => setMode(value)}
              >
                {label}
              </Button>
            ))}
          </div>

          {effectiveMode === 'log' ? (
            <div className="space-y-2">
              <Select
                value={accountId}
                onValueChange={setAccountId}
              >
                <SelectTrigger
                  className="w-full data-[size=default]:h-11"
                  aria-label="Account"
                >
                  <SelectValue placeholder="Paid from" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((account) => (
                    <SelectItem
                      key={account.id}
                      value={account.id}
                    >
                      {account.name} ({account.currency})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                value={amountText}
                onChange={(event) => setAmountText(event.target.value)}
                inputMode="decimal"
                placeholder="Amount paid"
                aria-label="Amount paid"
                aria-invalid={amountText !== '' && !amountValid}
                className="h-11"
              />
            </div>
          ) : expenses.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No expense without a trip in the last 2 days. Log it now instead.
            </p>
          ) : (
            <ul
              className="max-h-60 space-y-2 overflow-y-auto"
              aria-label="Expenses to attach"
            >
              {expenses.map((expense) => (
                <li key={expense.id}>
                  <button
                    type="button"
                    aria-pressed={expenseId === expense.id}
                    onClick={() => setExpenseId(expense.id)}
                    className={cn(
                      'flex min-h-11 w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm',
                      expenseId === expense.id && 'border-primary bg-primary/5'
                    )}
                  >
                    <span>
                      <span className="font-medium">
                        {formatMoney(expense.amount, expense.currency)}
                      </span>{' '}
                      · {expense.accountName}
                      {expense.description && ` · ${expense.description}`}
                    </span>
                    <span className="text-muted-foreground">
                      {formatShort(expense.date)}
                      {expense.author && ` · ${expense.author}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            className="h-11 w-full"
            disabled={!canFinish}
            onClick={submit}
          >
            {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Finish trip
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
