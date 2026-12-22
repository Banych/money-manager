'use client';

import { Button } from '@/components/ui/button';
import { DateTimePicker } from '@/components/ui/date-time-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useUpdateTransfer } from '@/hooks/useTransfers';
import { browserCanGoBack } from '@/lib/nav';
import type { TransferJson } from '@/lib/queries/transfers';
import {
  transferEditBody,
  transferEditDraft,
  type TransferEditDraft,
} from '@/lib/transfers/view';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/**
 * A transfer's amounts, date and note (its accounts are fixed once saved).
 * The amount received shows only between two currencies; a half transfer
 * edits the side that is left.
 */
export default function EditTransferForm({
  transfer,
  timeZone,
}: {
  transfer: TransferJson;
  /** The request's zone, for the date the server renders. */
  timeZone: string;
}) {
  const [draft, setDraft] = useState<TransferEditDraft>(() =>
    transferEditDraft(transfer)
  );
  const [error, setError] = useState<string | null>(null);
  const { mutate, isPending } = useUpdateTransfer();
  const router = useRouter();
  const sent = transfer.out ?? transfer.in;
  const set = (patch: Partial<TransferEditDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const done = () => {
    if (browserCanGoBack()) router.back();
    else router.push(`/transactions/${sent?.transactionId ?? ''}`);
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const result = transferEditBody(draft);
        if (result.error !== undefined) {
          setError(result.error);
          return;
        }
        setError(null);
        mutate(
          { id: transfer.id, body: result.body },
          { onSuccess: done, onError: (err) => setError(err.message) }
        );
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="transfer-amount">
          {transfer.out && transfer.in ? 'Amount sent' : 'Amount'} (
          {sent?.currency})
        </Label>
        <Input
          id="transfer-amount"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className="min-h-11"
          value={draft.amount}
          onChange={(event) => set({ amount: event.target.value })}
        />
      </div>

      {draft.received !== null && transfer.in && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="transfer-received">
            Received ({transfer.in.currency})
          </Label>
          <Input
            id="transfer-received"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            className="min-h-11"
            value={draft.received}
            onChange={(event) => set({ received: event.target.value })}
          />
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label>Date</Label>
        <DateTimePicker
          value={new Date(draft.date)}
          onChange={(date) => date && set({ date: date.toISOString() })}
          maxDate={new Date()}
          timeZone={timeZone}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="transfer-note">Note</Label>
        <Input
          id="transfer-note"
          className="min-h-11"
          maxLength={200}
          value={draft.note}
          onChange={(event) => set({ note: event.target.value })}
        />
      </div>

      {error && (
        <p
          role="alert"
          className="text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <div className="flex gap-3 pt-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 flex-1"
          onClick={done}
          disabled={isPending}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          className="min-h-11 flex-1"
          disabled={isPending}
        >
          {isPending ? 'Saving...' : 'Save changes'}
        </Button>
      </div>
    </form>
  );
}
