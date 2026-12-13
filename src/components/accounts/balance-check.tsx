'use client';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRecordCheck } from '@/hooks/useAccountChecks';
import {
  checkResultText,
  checkStatus,
  missingEntryPrefill,
  parseBankFigure,
} from '@/lib/accounts/balance-check';
import { formatMoney } from '@/lib/format-money';
import { entryWhen } from '@/lib/home';
import type { AccountCheckJson } from '@/lib/queries/account-checks';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { useId, useState } from 'react';

/**
 * The account page's "Bank check": its status, the "Matches bank?" form,
 * the two fixes after a mismatch and the recent checks.
 */
export default function BalanceCheck({
  accountId,
  balance,
  checks,
  timeZone,
  now,
}: {
  accountId: string;
  /** The stored balance this render shows. */
  balance: number;
  /** Newest first, from the server. */
  checks: AccountCheckJson[];
  timeZone: string;
  /** The server's render time, so both sides print the same labels. */
  now: string;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{
    check: AccountCheckJson;
    /** The balance it was made against; null for a balance fix. */
    balance: number | null;
  } | null>(null);
  // A check's result stays while the balance it was made against does: once
  // an entry is added (the missing one, say) the gap it shows is stale.
  const result =
    saved && (saved.balance === null || saved.balance === balance)
      ? saved.check
      : null;
  const setResult = (check: AccountCheckJson | null, fix = false) =>
    setSaved(check && { check, balance: fix ? null : balance });
  const [confirming, setConfirming] = useState(false);
  const record = useRecordCheck(accountId);
  const fieldId = useId();
  const at = new Date(now);
  const status = checkStatus(checks[0] ?? null, at, timeZone);
  const prefill = result ? missingEntryPrefill(result) : null;

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const figure = parseBankFigure(text);
    if (figure === undefined) {
      setError('Type the balance the bank app shows, like 549.27');
      return;
    }
    setError(null);
    record.mutate(
      { bankBalance: figure },
      {
        onSuccess: (check) => {
          setResult(check);
          setOpen(false);
          setText('');
        },
        onError: (e) => setError(e.message),
      }
    );
  };

  const setBalance = () => {
    if (!result) return;
    record.mutate(
      { bankBalance: result.bankBalance, setBalance: true },
      {
        onSuccess: (check) => {
          setResult(check, true);
          setConfirming(false);
        },
        onError: (e) => {
          setConfirming(false);
          setError(e.message);
        },
      }
    );
  };

  return (
    <section
      aria-labelledby="bank-check"
      className="flex flex-col gap-3 rounded-2xl bg-card p-4 text-card-foreground"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="bank-check"
          className="text-sm text-muted-foreground"
        >
          Bank check
        </h2>
        <p
          className={cn(
            'text-sm font-semibold',
            status.flagged ? 'text-rise' : 'text-muted-foreground'
          )}
        >
          {status.label}
          {checks[0] ? ` · ${checks[0].by}` : ''}
        </p>
      </div>

      {result && (
        <div
          role="status"
          className="flex flex-col gap-3"
        >
          <p
            className={cn(
              'font-semibold',
              result.difference !== 0 && 'text-rise'
            )}
          >
            {checkResultText(result)}
          </p>
          {prefill && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                asChild
                variant="outline"
                className="min-h-11"
              >
                <Link
                  href={`/transactions/new?accountId=${encodeURIComponent(accountId)}&type=${prefill.type}&amount=${prefill.amount.toFixed(2)}`}
                >
                  Add the missing entry
                </Link>
              </Button>
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => setConfirming(true)}
                disabled={record.isPending}
              >
                Set the balance to{' '}
                {formatMoney(result.bankBalance, result.currency)}
              </Button>
            </div>
          )}
        </div>
      )}

      {open ? (
        <form
          onSubmit={save}
          className="flex flex-col gap-2"
          noValidate
        >
          <label
            htmlFor={fieldId}
            className="text-sm"
          >
            Balance in the bank app
          </label>
          <div className="flex gap-2">
            <Input
              id={fieldId}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              autoFocus
              placeholder="0.00"
              className="h-11 text-lg"
              value={text}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${fieldId}-error` : undefined}
              onChange={(e) => setText(e.target.value)}
            />
            <Button
              type="submit"
              className="min-h-11"
              disabled={record.isPending}
            >
              {record.isPending ? 'Saving…' : 'Save'}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            A minus for money owed, as on a credit card.
          </p>
        </form>
      ) : (
        <Button
          variant={status.flagged || !checks[0] ? 'default' : 'outline'}
          className="min-h-11 w-full"
          onClick={() => {
            setOpen(true);
            setResult(null);
            setError(null);
          }}
        >
          Matches bank?
        </Button>
      )}
      {error && (
        <p
          id={`${fieldId}-error`}
          role="alert"
          className="text-sm text-destructive"
        >
          {error}
        </p>
      )}

      {checks.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-xs text-muted-foreground">Recent checks</h3>
          <ul className="flex flex-col divide-y">
            {checks.map((check) => (
              <li
                key={check.id}
                className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-sm"
              >
                <span>
                  {entryWhen(check.checkedAt, at, timeZone)} · {check.by}
                </span>
                <span className="text-muted-foreground">
                  bank {formatMoney(check.bankBalance, check.currency)} · app{' '}
                  {formatMoney(check.appBalance, check.currency)}
                </span>
                <span
                  className={cn(
                    'font-semibold',
                    check.difference !== 0 && 'text-rise'
                  )}
                >
                  {check.difference === 0
                    ? 'matched'
                    : `off by ${formatMoney(Math.abs(check.difference), check.currency)}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <AlertDialog
        open={confirming}
        onOpenChange={setConfirming}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Set the balance to{' '}
              {result && formatMoney(result.bankBalance, result.currency)}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This changes the opening balance so the app shows the bank&apos;s
              figure. Entries stay as they are.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={record.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                setBalance();
              }}
              disabled={record.isPending}
            >
              {record.isPending ? 'Saving…' : 'Set the balance'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
