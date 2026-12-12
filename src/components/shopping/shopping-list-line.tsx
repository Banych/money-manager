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
import { confirmOnce } from '@/lib/confirm-once';
import { lineTickLabel, lineTickTarget } from '@/lib/shopping/line-actions';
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
  const textId = useId();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleteConfirm] = useState(confirmOnce);
  const { mutate: setChecked } = useSetLineChecked(userId, line.kind.name);
  const { mutate: deleteLine } = useDeleteListLine(userId);

  const name = line.kind.name;
  const many = line.items.length > 1;
  const mine = line.checked && line.checkedById === userId;
  const target = lineTickTarget(line, userId);
  const locked = target.disabled;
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
      <div className="flex min-h-14 items-center gap-1">
        {/* The whole text ticks, not only the box. Its name says what a tap
            does ("Tick Milk"), its description is the line's text (brand,
            note, dishes, who ticked), aria-pressed its state. Spans only: a
            button holds phrasing content. */}
        <button
          type="button"
          aria-label={lineTickLabel(line, userId)}
          aria-describedby={textId}
          aria-pressed={line.checked}
          disabled={target.disabled}
          onClick={() =>
            setChecked({ ids: target.ids, checked: target.checked })
          }
          className="group flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-md pr-1 text-left focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span
            aria-hidden="true"
            className="flex h-11 w-11 shrink-0 items-center justify-center"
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
          </span>

          <span
            id={textId}
            className="block min-w-0 flex-1"
          >
            <span
              className={cn(
                'block truncate font-medium text-foreground',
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
            </span>
            {!many && only.note && (
              <span className="block text-sm break-words text-muted-foreground">
                {only.note}
              </span>
            )}
            {(line.dishes || line.checked || meta) && (
              <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs">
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
              </span>
            )}
          </span>

          {line.total && (
            <span className="shrink-0 text-sm text-muted-foreground">
              {line.total}
            </span>
          )}
        </button>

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
          onClick={() => {
            if (!many) return onDeleteItem(only);
            deleteConfirm.reset();
            setConfirming(true);
          }}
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
                    <p className="text-xs break-words text-muted-foreground">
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
              onClick={() => deleteConfirm.run(() => deleteLine(line))}
            >
              Delete {line.items.length}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
