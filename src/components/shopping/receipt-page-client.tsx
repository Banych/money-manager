'use client';

import AddReceiptLineForm from '@/components/shopping/add-receipt-line-form';
import ReceiptLineRow from '@/components/shopping/receipt-line-row';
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
import {
  useDeleteLine,
  useReceipt,
  useUndoTrip,
  useUpdateLine,
} from '@/hooks/useShoppingTrips';
import { confirmOnce } from '@/lib/confirm-once';
import { formatShortDateTime } from '@/lib/date';
import { formatMoney } from '@/lib/format-money';
import type { TripReceiptJson } from '@/lib/queries/shopping-trips';
import { cn } from '@/lib/utils';
import { AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { planReceiptExit } from '@/lib/shopping/receipt-form';
import type { UpdateLineInput } from '@/lib/validators/shopping.validator';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import PageHeading from '@/components/ui/page-heading';

/** Where the receipt can be left for: the list (Done) or Receipts (back). */
type ReceiptExit = '/shopping' | '/shopping/trips';

/**
 * The receipt step (spec flow 4): copy prices from the paper receipt, one
 * line at a time. The footer compares the items with what was paid; a
 * difference is allowed after a confirmation, and never changes the expense.
 */
export default function ReceiptPageClient({
  initialReceipt,
  timeZone,
}: {
  initialReceipt: TripReceiptJson;
  /** The request's zone: the server and the browser print the same date. */
  timeZone: string;
}) {
  const router = useRouter();
  const { data: receipt = initialReceipt, refetch } = useReceipt(
    initialReceipt.id,
    initialReceipt
  );
  const updateLine = useUpdateLine(receipt.id);
  const deleteLine = useDeleteLine(receipt.id);
  const { mutate: undo, isPending: undoing } = useUndoTrip(receipt.id);
  const [confirm, setConfirm] = useState<
    { kind: 'done'; to: ReceiptExit } | { kind: 'undo' } | null
  >(null);
  const [leaving, setLeaving] = useState(false);
  const [confirmAction] = useState(confirmOnce);
  const openConfirm = (next: NonNullable<typeof confirm>) => {
    confirmAction.reset();
    setConfirm(next);
  };
  const addFormTyping = useRef(false);
  const reportAddFormTyping = useCallback((typing: boolean) => {
    addFormTyping.current = typing;
  }, []);
  // What each row would save if its Save were tapped: Done saves them all.
  const changes = useRef(new Map<string, UpdateLineInput | null | 'invalid'>());
  const reportChanges = useCallback(
    (lineId: string, change: UpdateLineInput | null | 'invalid') =>
      changes.current.set(lineId, change),
    []
  );
  useEffect(() => {
    const ids = new Set(receipt.lines.map((line) => line.id));
    for (const id of changes.current.keys()) {
      if (!ids.has(id)) changes.current.delete(id);
    }
  }, [receipt.lines]);

  const currency = receipt.payment?.account.currency ?? null;
  const money = (amount: number) =>
    currency ? formatMoney(amount, currency) : amount.toFixed(2);
  const nothingPriced = receipt.lines.every((line) => line.price === null);
  const difference = receipt.totals?.difference ?? 0;

  const leave = (to: ReceiptExit) => router.push(to);

  /**
   * Done (to the list) and the back link (to Receipts): save every typed
   * change first (nothing typed is
   * dropped), refuse while a line cannot be read, then ask about a
   * difference only once every line has a price.
   */
  const finishReceipt = async (to: ReceiptExit) => {
    if (addFormTyping.current) {
      toast.error('Add or clear the line under "Not on the list" first.');
      return;
    }
    const plan = planReceiptExit(changes.current, receipt.totals);
    if (plan.blocked > 0) {
      toast.error(
        `${plan.blocked} ${plan.blocked === 1 ? 'line has' : 'lines have'} a price or quantity that cannot be saved; fix it first.`
      );
      return;
    }
    let totals = receipt.totals;
    if (plan.save.length > 0) {
      setLeaving(true);
      try {
        for (const [lineId, data] of plan.save) {
          await updateLine.mutateAsync({ lineId, data });
        }
        totals = (await refetch()).data?.totals ?? totals;
      } catch {
        // The hook already showed the error; stay on the page.
        return;
      } finally {
        setLeaving(false);
      }
    }
    if (planReceiptExit(new Map(), totals).confirmDifference) {
      openConfirm({ kind: 'done', to });
    } else {
      leave(to);
    }
  };

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <button
        type="button"
        className="min-h-11 text-sm text-muted-foreground"
        disabled={leaving}
        onClick={() => void finishReceipt('/shopping/trips')}
      >
        ← Receipts
      </button>
      <PageHeading className="mt-2">{receipt.shop.name}</PageHeading>
      <p className="text-sm text-muted-foreground">
        {receipt.payment
          ? `${formatShortDateTime(receipt.payment.date, timeZone)} · paid ${money(receipt.payment.amount)} from ${receipt.payment.account.name}`
          : 'Payment deleted: prices are kept but not compared.'}
      </p>
      {receipt.payment && (
        <Link
          href={`/transactions/${receipt.payment.transactionId}`}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-link"
        >
          Open the expense
        </Link>
      )}

      <ul className="mt-4 divide-y rounded-2xl bg-card">
        {receipt.lines.map((line) => (
          <ReceiptLineRow
            key={line.id}
            line={line}
            currency={currency}
            saving={
              updateLine.isPending && updateLine.variables?.lineId === line.id
            }
            onSave={(data) => updateLine.mutate({ lineId: line.id, data })}
            removing={
              deleteLine.isPending && deleteLine.variables?.lineId === line.id
            }
            onDelete={() =>
              deleteLine.mutate({ lineId: line.id, kindName: line.kind.name })
            }
            onChangesChange={(change) => reportChanges(line.id, change)}
            timeZone={timeZone}
          />
        ))}
      </ul>

      <div className="mt-4">
        <AddReceiptLineForm
          tripId={receipt.id}
          onTypingChange={reportAddFormTyping}
        />
      </div>

      {receipt.totals && receipt.payment && (
        <div className="mt-4 rounded-2xl bg-card p-3 text-sm">
          <div className="flex justify-between">
            <span>Items</span>
            <span>{money(receipt.totals.itemsTotal)}</span>
          </div>
          <div className="flex justify-between">
            <span>Paid</span>
            <span>{money(receipt.payment.amount)}</span>
          </div>
          <div
            className={cn(
              'flex justify-between font-medium',
              difference !== 0 && 'text-rise'
            )}
          >
            <span className="flex items-center gap-1">
              {difference !== 0 && <AlertTriangle className="h-4 w-4" />}
              Difference
            </span>
            <span>{money(difference)}</span>
          </div>
          {receipt.totals.unpriced > 0 && (
            <p className="mt-1 text-muted-foreground">
              {receipt.totals.unpriced} without a price yet.
            </p>
          )}
        </div>
      )}

      <div className="mt-4 flex gap-2">
        {nothingPriced && (
          <Button
            type="button"
            variant="outline"
            className="h-11 flex-1"
            disabled={undoing}
            onClick={() => openConfirm({ kind: 'undo' })}
          >
            Undo trip
          </Button>
        )}
        <Button
          type="button"
          className="h-11 flex-1"
          disabled={leaving}
          onClick={() => void finishReceipt('/shopping')}
        >
          Done
        </Button>
      </div>

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === 'undo'
                ? 'Undo this trip?'
                : 'The items do not add up'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === 'undo'
                ? 'Its items go back on the list, unticked. The expense stays; delete it from Transactions if it was wrong.'
                : `Every line has a price, and together they differ from what was paid by ${money(difference)} (a bag, a discount, a line not typed). The expense is not changed.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Back</AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              onClick={() =>
                confirmAction.run(() =>
                  confirm?.kind === 'undo'
                    ? // Its items are back on the list: go there.
                      undo(undefined, { onSuccess: () => leave('/shopping') })
                    : confirm && leave(confirm.to)
                )
              }
            >
              {confirm?.kind === 'undo' ? 'Undo trip' : 'Leave anyway'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
