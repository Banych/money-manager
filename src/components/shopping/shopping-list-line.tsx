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
import { useDeleteListLine, useSetLineChecked } from '@/hooks/useShoppingList';
import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import { lineTickIds } from '@/lib/shopping/line-actions';
import {
  lineEntries,
  type ShoppingListLine as Line,
} from '@/lib/shopping/list-view';
import { cn } from '@/lib/utils';
import { Check, ChevronDown, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';

interface ShoppingListLineProps {
  line: Line;
  userId: string;
  /** The list's own delete of one row, with its Undo. */
  onDeleteItem: (item: ShoppingListItemJson) => void;
}

/**
 * One line of the list (recipes spec, flow 3): a tick for every row in it,
 * the kind with its brand and total, the dishes it is for, and ▾ to see each
 * row. The partner's ticked line is in their basket: nothing here changes it.
 */
export default function ShoppingListLine({
  line,
  userId,
  onDeleteItem,
}: ShoppingListLineProps) {
  const breakdownId = useId();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { mutate: setChecked } = useSetLineChecked(userId, line.kind.name);
  const { mutate: deleteLine } = useDeleteListLine(userId);

  const name = line.kind.name;
  const many = line.items.length > 1;
  const mine = line.checked && line.checkedById === userId;
  const locked = line.checked && !mine;
  const tickedBy = mine ? 'you' : line.checkedBy;
  const [only] = line.items;
  const waiting = line.items.every((item) => item.id.startsWith('local:'));
  const meta = line.checked
    ? null
    : many
      ? `${line.items.length} entries`
      : waiting
        ? 'waiting to send'
        : only.addedBy && `added by ${only.addedBy}`;

  return (
    <li className="px-2 py-1.5">
      <div className="flex min-h-14 items-center gap-3">
        <button
          type="button"
          aria-pressed={line.checked}
          aria-label={
            locked
              ? `${name}, ticked by ${tickedBy ?? 'your partner'}`
              : line.checked
                ? `Untick ${name}`
                : `Tick ${name}`
          }
          disabled={locked}
          onClick={() =>
            setChecked({
              ids: lineTickIds(line, userId),
              checked: !line.checked,
            })
          }
          className="group flex h-11 w-11 shrink-0 items-center justify-center"
        >
          <span
            className={cn(
              'flex h-6 w-6 items-center justify-center rounded-md border-2 transition-colors',
              !line.checked &&
                'border-muted-foreground bg-card text-transparent',
              mine && 'border-primary bg-primary text-primary-foreground',
              locked && 'border-shopping bg-shopping text-shopping-foreground'
            )}
          >
            <Check className="h-4 w-4" />
          </span>
        </button>

        <div className="min-w-0 flex-1">
          <p
            className={cn(
              'truncate font-medium text-foreground',
              line.checked && 'text-muted-foreground line-through'
            )}
          >
            {name}
            {line.brand && (
              <span className="font-normal text-muted-foreground">
                {' '}
                · {line.brand}
              </span>
            )}
          </p>
          {!many && only.note && (
            <p className="truncate text-sm text-muted-foreground">
              {only.note}
            </p>
          )}
          {(line.dishes || line.checked || meta) && (
            <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs">
              {line.dishes && (
                <span className="truncate rounded border px-1.5 py-0.5 text-muted-foreground">
                  {line.dishes}
                </span>
              )}
              {line.checked && (
                <span
                  className={cn(
                    'shrink-0 rounded border px-1.5 py-0.5 font-semibold',
                    mine
                      ? 'border-primary text-foreground'
                      : 'border-shopping bg-shopping text-shopping-foreground'
                  )}
                >
                  {mine ? 'You' : (tickedBy ?? 'Partner')}
                </span>
              )}
              {meta && (
                <span className="truncate text-muted-foreground">{meta}</span>
              )}
            </p>
          )}
        </div>

        {line.total && (
          <span className="shrink-0 text-sm text-muted-foreground">
            {line.total}
          </span>
        )}

        {many && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0 text-muted-foreground"
            aria-expanded={open}
            aria-controls={breakdownId}
            aria-label={`Show where ${name} is needed`}
            onClick={() => setOpen((value) => !value)}
          >
            <ChevronDown
              className={cn(
                'h-5 w-5 transition-transform',
                open && 'rotate-180'
              )}
            />
          </Button>
        )}

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-11 w-11 shrink-0 text-muted-foreground hover:text-destructive"
          aria-label={
            locked
              ? `${name} is in ${tickedBy ?? 'your partner'}'s basket`
              : `Delete ${name}`
          }
          // The partner's tick: it is in their basket (the server says 409).
          disabled={locked}
          onClick={() => (many ? setConfirming(true) : onDeleteItem(only))}
        >
          <Trash2 className="h-5 w-5" />
        </Button>
      </div>

      {many && open && (
        <ul
          id={breakdownId}
          className="mt-1 mb-1 ml-12 divide-y border-l pl-3"
        >
          {lineEntries(line).map((entry) => {
            const item = line.items.find((row) => row.id === entry.id)!;
            return (
              <li
                key={entry.id}
                className="flex min-h-11 items-center gap-2"
              >
                <div className="min-w-0 flex-1 text-sm">
                  <p className="truncate text-foreground">
                    {entry.source}
                    {entry.product && (
                      <span className="text-muted-foreground">
                        {' '}
                        · {entry.product}
                      </span>
                    )}
                    {entry.amount && (
                      <span className="text-muted-foreground">
                        {' '}
                        · {entry.amount}
                      </span>
                    )}
                  </p>
                  {entry.note && (
                    <p className="truncate text-xs text-muted-foreground">
                      {entry.note}
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11 shrink-0 text-muted-foreground hover:text-destructive"
                  aria-label={`Delete ${entry.source}'s ${name}`}
                  disabled={locked}
                  onClick={() => onDeleteItem(item)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <AlertDialog
        open={confirming}
        onOpenChange={setConfirming}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete all {line.items.length} {name} entries?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {line.dishes
                ? `They are on the list for ${line.dishes}.`
                : 'Each entry was added separately.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              onClick={() => deleteLine(line)}
            >
              Delete {line.items.length}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
