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
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { QuantityUnit } from '@/generated/prisma';
import { useProducts } from '@/hooks/useShoppingTrips';
import { confirmOnce } from '@/lib/confirm-once';
import { formatShort } from '@/lib/date';
import type { ReceiptLineJson } from '@/lib/queries/shopping-trips';
import { UNIT_OPTIONS } from '@/lib/shopping/list-view';
import { formatUnitPrice } from '@/lib/shopping/prices';
import {
  lineChanges,
  lineDraft,
  removeLineQuestion,
  type LineDraft,
} from '@/lib/shopping/receipt-form';
import type { UpdateLineInput } from '@/lib/validators/shopping.validator';
import { Loader2, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

interface ReceiptLineRowProps {
  line: ReceiptLineJson;
  currency: string | null;
  saving: boolean;
  /** Its delete is being sent: the trash waits, so a second tap sends none. */
  removing: boolean;
  onSave: (data: UpdateLineInput) => void;
  onDelete: () => void;
  /** What saving this row would send (null: nothing; 'invalid'), for Done. */
  onChangesChange: (changes: UpdateLineInput | null | 'invalid') => void;
  /** The request's zone: the server and the browser print the same day. */
  timeZone: string;
}

/**
 * One receipt line: brand and name (with the kind's known products to pick),
 * quantity and unit, price; saved on its own. Shows the unit price and the
 * last unit price at another shop.
 */
export default function ReceiptLineRow({
  line,
  currency,
  saving,
  removing,
  onSave,
  onDelete,
  onChangesChange,
  timeZone,
}: ReceiptLineRowProps) {
  const [draft, setDraft] = useState<LineDraft>(() => lineDraft(line));
  const [confirming, setConfirming] = useState(false);
  const [removeConfirm] = useState(confirmOnce);
  const [removeSent, setRemoveSent] = useState(false);
  const question = removeLineQuestion(line.kind.name);
  // A save that lands updates `line`; start from it again.
  const [savedFrom, setSavedFrom] = useState(line);
  if (savedFrom !== line) {
    setSavedFrom(line);
    setDraft(lineDraft(line));
  }
  const { data: products = [] } = useProducts(line.kind.id);
  const changes = lineChanges(line, draft);
  const changesKey = JSON.stringify(changes);
  useEffect(() => {
    onChangesChange(changes);
    // Report again only when what would be saved changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changesKey]);
  const set = (patch: Partial<LineDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const branded = products.filter((product) => product.brand || product.name);

  return (
    <li className="space-y-2 px-3 py-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={`/shopping/kinds/${line.kind.id}`}
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            {line.kind.name}
          </Link>
          <p className="text-xs text-muted-foreground">
            {line.unitPrice && currency
              ? formatUnitPrice(line.unitPrice, currency)
              : 'No unit price yet'}
            {line.lastElsewhere && currency && (
              <>
                {' · last '}
                {formatUnitPrice(
                  line.lastElsewhere.unitPrice,
                  currency
                )} at {line.lastElsewhere.shopName} (
                {formatShort(line.lastElsewhere.date, timeZone)})
              </>
            )}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-11 w-11 shrink-0 text-muted-foreground hover:text-destructive"
          aria-label={`Remove ${line.kind.name} from the receipt`}
          disabled={removing}
          onClick={() => {
            removeConfirm.reset();
            setRemoveSent(false);
            setConfirming(true);
          }}
        >
          <Trash2 className="h-5 w-5" />
        </Button>
      </div>

      {branded.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {branded.map((product) => (
            <Button
              key={product.id}
              type="button"
              variant="outline"
              className="h-11"
              onClick={() =>
                set({ brand: product.brand ?? '', name: product.name ?? '' })
              }
            >
              {[product.brand, product.name].filter(Boolean).join(' · ')}
            </Button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Input
          value={draft.brand}
          onChange={(event) => set({ brand: event.target.value })}
          placeholder="Brand"
          aria-label={`Brand of ${line.kind.name}`}
          maxLength={60}
          className="h-11"
        />
        <Input
          value={draft.name}
          onChange={(event) => set({ name: event.target.value })}
          placeholder="e.g. marinated"
          aria-label={`Variant of ${line.kind.name}`}
          maxLength={60}
          className="h-11"
        />
      </div>

      <div className="flex gap-2">
        <Input
          value={draft.quantityText}
          onChange={(event) => set({ quantityText: event.target.value })}
          inputMode="decimal"
          placeholder="Qty"
          aria-label={`Quantity of ${line.kind.name}`}
          className="h-11 w-24"
        />
        <Select
          value={draft.unit}
          onValueChange={(value) => set({ unit: value as QuantityUnit })}
        >
          <SelectTrigger
            className="w-24 data-[size=default]:h-11"
            aria-label={`Unit of ${line.kind.name}`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {UNIT_OPTIONS.map((option) => (
              <SelectItem
                key={option.value}
                value={option.value}
              >
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          value={draft.priceText}
          onChange={(event) => set({ priceText: event.target.value })}
          inputMode="decimal"
          placeholder="Price"
          aria-label={`Price of ${line.kind.name}`}
          aria-invalid={changes === 'invalid'}
          className="h-11 flex-1"
        />
      </div>

      {changes === 'invalid' && (
        <p className="text-sm text-destructive">
          Price: a number with at most 2 decimals. Quantity: above zero, at most
          3 decimals.
        </p>
      )}
      {changes !== null && changes !== 'invalid' && (
        <Button
          type="button"
          className="h-11 w-full"
          disabled={saving}
          onClick={() => onSave(changes)}
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Save
        </Button>
      )}

      <AlertDialog
        open={confirming}
        onOpenChange={setConfirming}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{question.title}</AlertDialogTitle>
            <AlertDialogDescription>
              {question.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({
                variant: 'destructive',
                className: 'h-11',
              })}
              disabled={removeSent}
              onClick={() =>
                removeConfirm.run(() => {
                  setRemoveSent(true);
                  onDelete();
                })
              }
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
