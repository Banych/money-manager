import { TransferTile } from '@/components/transactions/entry-row';
import DeleteTransferButton from '@/components/transfers/delete-transfer-button';
import { Button } from '@/components/ui/button';
import { accountTile } from '@/lib/accounts-view';
import { formatMoney, formatSignedMoney } from '@/lib/format-money';
import type { TransferJson, TransferSideJson } from '@/lib/queries/transfers';
import { transactionWhen } from '@/lib/transaction-view';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import type { ReactNode } from 'react';

const card = 'bg-card text-card-foreground rounded-2xl p-4';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 py-2">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="min-w-0 text-right font-medium break-words">{children}</dd>
    </div>
  );
}

function SideFact({
  label,
  side,
  direction,
}: {
  label: string;
  side: TransferSideJson | null;
  direction: 'in' | 'out';
}) {
  if (!side) {
    return (
      <Fact label={label}>
        <span className="text-muted-foreground">A deleted account</span>
      </Fact>
    );
  }
  const tile = accountTile(side.accountId, side.accountName);
  return (
    <Fact label={label}>
      <span className="flex flex-col items-end gap-0.5">
        <Link
          href={`/accounts/${side.accountId}`}
          className="text-link inline-flex items-center gap-2"
        >
          <span
            aria-hidden
            className="flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-bold"
            style={{ background: tile.background, color: tile.foreground }}
          >
            {tile.letter}
          </span>
          {side.accountName}
        </Link>
        <span className="text-sm">
          {formatSignedMoney(side.amount, side.currency, direction)}
        </span>
      </span>
    </Fact>
  );
}

/**
 * A transfer on its side's details page (transfers spec, Screens): both
 * accounts and amounts, the date, who recorded it; Edit transfer and Delete
 * transfer instead of the plain actions. Server-rendered, so dates match.
 */
export default function TransferDetails({
  transfer,
  timeZone,
}: {
  transfer: TransferJson;
  timeZone: string;
}) {
  const shown = transfer.out ?? transfer.in;
  return (
    <>
      <section className={cn(card, 'flex flex-col gap-3')}>
        <div className="flex items-center gap-3">
          <TransferTile />
          <span className="text-muted-foreground text-sm">Transfer</span>
        </div>
        <h1 className="text-2xl font-extrabold break-words [font-stretch:75%]">
          {transfer.description || 'Transfer'}
        </h1>
        {shown && (
          <p className="text-5xl font-extrabold [font-stretch:75%]">
            {formatMoney(shown.amount, shown.currency)}
          </p>
        )}
      </section>

      <dl className={cn(card, 'divide-border flex flex-col divide-y py-2')}>
        <SideFact
          label="From"
          side={transfer.out}
          direction="out"
        />
        <SideFact
          label="To"
          side={transfer.in}
          direction="in"
        />
        <Fact label="Date">{transactionWhen(transfer.date, timeZone)}</Fact>
        <Fact label="Recorded by">{transfer.by}</Fact>
      </dl>

      <div className="flex flex-col gap-3 pt-2">
        <Button
          asChild
          className="min-h-11 w-full"
        >
          <Link href={`/transfers/${transfer.id}/edit`}>Edit transfer</Link>
        </Button>
        <DeleteTransferButton transferId={transfer.id} />
      </div>
    </>
  );
}
