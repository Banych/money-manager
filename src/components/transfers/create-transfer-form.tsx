'use client';

import BackButton from '@/components/back-button';
import {
  AMOUNT_HERO_INPUT,
  AmountCurrencyName,
  AmountSymbol,
} from '@/components/transactions/amount-hero';
import OptionalMark from '@/components/ui/optional-mark';
import { Button } from '@/components/ui/button';
import { DateTimePicker } from '@/components/ui/date-time-picker';
import { Input } from '@/components/ui/input';
import { useInterceptedModal } from '@/components/ui/intercepted-modal';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCreateTransfer } from '@/hooks/useTransfers';
import { formatMoney } from '@/lib/format-money';
import type { FinancialAccountJson } from '@/lib/money';
import {
  entryClientId,
  isRepeatTap,
  parseAmountInput,
  receivedNeeded,
  transferAddedMessage,
  transferBody,
  transferTargets,
} from '@/lib/transaction-entry';
import { transferFailedMessage } from '@/lib/transfers/view';
import { cn } from '@/lib/utils';
import { Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

const triggerClass = cn('w-full data-[size=default]:h-11');

/**
 * The "+" form's Transfer (transfers spec, Screens, Recording): From and To
 * (To leaves out From), the amount, the amount received when the two
 * currencies differ, the date and a note; no category. The amount's text is
 * the parent's, so it survives a switch between Expense and Transfer.
 */
export default function CreateTransferForm({
  accounts,
  defaultFromAccountId,
  amountText,
  onAmountText,
  timeZone,
}: {
  accounts: FinancialAccountJson[];
  defaultFromAccountId: string;
  amountText: string;
  onAmountText: (text: string) => void;
  timeZone: string;
}) {
  const modal = useInterceptedModal();
  // A dialog closed mid-send has no form left to show the error in.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { mutate, isPending } = useCreateTransfer({
    saved: (body) => {
      // The list can change while the transfer is sent.
      const source = accounts.find((a) => a.id === body.fromAccountId);
      const target = accounts.find((a) => a.id === body.toAccountId);
      toast.success(
        source && target
          ? transferAddedMessage(body.amount, source.currency, target.name)
          : 'Transfer saved.'
      );
    },
    failed: (err) => {
      if (!mounted.current) toast.error(transferFailedMessage(err.message));
    },
  });
  const [fromAccountId, setFrom] = useState(defaultFromAccountId);
  const [toAccountId, setTo] = useState('');
  const [received, setReceived] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString());
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  // As in the entry form: the last submit's id is reused while the values
  // are the same, and a second tap already on its way after a save is dropped.
  const lastSend = useRef<{ id: string; valuesKey: string } | null>(null);
  const lastDone = useRef<{ valuesKey: string; at: number } | null>(null);
  // A changed field makes the last refusal's sentence stale.
  const edited =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setError(null);
      set(value);
    };

  const from = accounts.find((a) => a.id === fromAccountId);
  const to = accounts.find((a) => a.id === toAccountId);
  const targets = transferTargets(accounts, fromAccountId);
  const asksReceived = receivedNeeded(from, to);
  const amountInvalid = Number.isNaN(parseAmountInput(amountText));

  const accountItems = (list: FinancialAccountJson[]) =>
    list.map((account) => (
      <SelectItem
        key={account.id}
        value={account.id}
      >
        {account.name} ({formatMoney(account.balance, account.currency)})
      </SelectItem>
    ));

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        const result = transferBody(
          {
            fromAccountId,
            toAccountId,
            amount: amountText,
            received,
            date,
            note,
          },
          accounts
        );
        if (result.error !== undefined) {
          setError(result.error);
          return;
        }
        const body = result.body;
        const valuesKey = JSON.stringify(body);
        if (isRepeatTap(lastDone.current, valuesKey, Date.now())) return;
        setError(null);
        const send = entryClientId(lastSend.current, valuesKey, () =>
          crypto.randomUUID()
        );
        lastSend.current = send;
        const input = { ...body, clientId: send.id };
        mutate(input, {
          onSuccess: () => {
            lastSend.current = null;
            lastDone.current = { valuesKey, at: Date.now() };
            // The toast is the hook's `saved`, which runs even after an unmount.
            // Ready for another move between the same two accounts.
            onAmountText('');
            setReceived('');
            setNote('');
            setDate(new Date().toISOString());
            modal?.onClose();
          },
          onError: (err) => setError(err.message),
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="transfer-amount">
          Amount
          <AmountCurrencyName currency={from?.currency} />
        </Label>
        <div className="flex items-baseline gap-1">
          <AmountSymbol currency={from?.currency} />
          <Input
            id="transfer-amount"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            autoFocus
            placeholder="0.00"
            className={AMOUNT_HERO_INPUT}
            aria-invalid={amountInvalid || undefined}
            value={amountText}
            onChange={(event) => edited(onAmountText)(event.target.value)}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="transfer-from">From</Label>
        <Select
          value={fromAccountId}
          onValueChange={(id) => {
            setError(null);
            setFrom(id);
            // The same account on both ends is no transfer.
            if (id === toAccountId) setTo('');
          }}
        >
          <SelectTrigger
            id="transfer-from"
            className={triggerClass}
          >
            <SelectValue placeholder="Select an account" />
          </SelectTrigger>
          <SelectContent>{accountItems(accounts)}</SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="transfer-to">To</Label>
        {targets.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Add a second account to move money between them.
          </p>
        ) : (
          <Select
            value={toAccountId}
            onValueChange={edited(setTo)}
          >
            <SelectTrigger
              id="transfer-to"
              className={triggerClass}
            >
              <SelectValue placeholder="Select an account" />
            </SelectTrigger>
            <SelectContent>{accountItems(targets)}</SelectContent>
          </Select>
        )}
      </div>

      {asksReceived && to && (
        <div className="space-y-2">
          <Label htmlFor="transfer-received">Received ({to.currency})</Label>
          <Input
            id="transfer-received"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            className="h-11"
            value={received}
            onChange={(event) => edited(setReceived)(event.target.value)}
          />
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="transfer-note">
          Note <OptionalMark />
        </Label>
        <Input
          id="transfer-note"
          placeholder="What it is for"
          className="h-11"
          maxLength={200}
          value={note}
          onChange={(event) => edited(setNote)(event.target.value)}
        />
      </div>

      <div className="space-y-2">
        <Label>Date</Label>
        <DateTimePicker
          className="h-11"
          value={new Date(date)}
          onChange={(value) => value && edited(setDate)(value.toISOString())}
          timeZone={timeZone}
        />
      </div>

      <div
        className={cn(
          'flex flex-wrap gap-3 pt-4',
          modal && 'sticky bottom-0 z-10 bg-background pb-1'
        )}
      >
        {/* In the bar: above it, the bar would cover it on a phone. */}
        {error && (
          <p
            role="alert"
            className="w-full text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <BackButton
          label="Cancel"
          className="h-11 flex-1"
        />
        <Button
          type="submit"
          disabled={isPending}
          className="h-11 flex-1"
        >
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Move money
        </Button>
      </div>
    </form>
  );
}
