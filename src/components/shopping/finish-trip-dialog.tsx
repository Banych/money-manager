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
import {
  amountPaidLabel,
  effectiveFinishMode,
  finishBlockedReason,
  startAccountId,
  tripFinishedMessage,
} from '@/lib/shopping/finish-trip';
import { normalizeName } from '@/lib/shopping/names';
import { parseAmountInput, readLastEntry } from '@/lib/transaction-entry';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useOnline } from '@/hooks/useOnline';
import { useEffect, useId, useState } from 'react';

interface FinishTripDialogProps {
  userId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** How many of the user's own ticked items the trip will take. */
  tickedCount: number;
  /** The request's zone: the server and the browser print the same day. */
  timeZone: string;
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
  timeZone,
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
  const reasonId = useId();

  // Each opening starts on the account the "+" form remembers on this
  // device; read after mount, since the server has no localStorage.
  useEffect(() => {
    if (!open || accountId !== '' || accounts.length === 0) return;
    let lastUsed: string | undefined;
    try {
      lastUsed = readLastEntry(window.localStorage).accountId;
    } catch {
      // Storage refused (private mode): start as if nothing was remembered.
    }
    const start = startAccountId(accounts, lastUsed);
    if (start !== '') setAccountId(start);
  }, [open, accountId, accounts]);
  const { mutate: finish, isPending } = useFinishTrip(userId);
  // Without signal only "Log it now" works: attaching needs the server's list.
  const online = useOnline();
  const effectiveMode: Mode = effectiveFinishMode(mode, online);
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
  const blockedReason = canFinish
    ? null
    : finishBlockedReason({
        shopName,
        mode,
        online,
        expenseListed,
        hasExpenses: expenses.length > 0,
        accountId,
        amountText,
        amountValid,
        pending: isPending,
      });
  const currency = accounts.find((a) => a.id === accountId)?.currency;
  const amountLabel = amountPaidLabel(currency);

  // Closing starts the next opening afresh: a new id, nothing selected
  // (an expense picked before may be attached by the partner meanwhile).
  const close = (next: boolean) => {
    if (!next) {
      setClientId(crypto.randomUUID());
      setExpenseId(null);
      setAccountId('');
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
        onSuccess: ({ id, stored }, { shopName, input }) => {
          if (id === null) {
            toast.success(
              online
                ? 'Trip saved on this phone; it is sent right after the changes still waiting.'
                : 'Trip saved on this phone; it will be sent when the signal is back.'
            );
            close(false);
            return;
          }
          const { message, description } = tripFinishedMessage(
            { shopName, payment: input.payment, currency },
            stored
          );
          toast.success(message, {
            description,
            // Two sentences about money: longer than the default 4 s.
            duration: description ? 10_000 : undefined,
          });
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
                placeholder={amountLabel}
                aria-label={amountLabel}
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
                      {formatShort(expense.date, timeZone)}
                      {expense.author && ` · ${expense.author}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-col">
          <Button
            type="button"
            className="h-11 w-full"
            disabled={!canFinish}
            aria-describedby={blockedReason ? reasonId : undefined}
            onClick={submit}
          >
            {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Finish trip
          </Button>
          {blockedReason && (
            <p
              id={reasonId}
              aria-live="polite"
              className="text-center text-sm text-muted-foreground"
            >
              {blockedReason}
            </p>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
