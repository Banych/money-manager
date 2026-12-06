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
    ? `✓ ${tickedBy ?? 'ticked'}`
    : many
      ? `${line.items.length} entries`
      : waiting
        ? 'waiting to send'
        : only.addedBy && `added by ${only.addedBy}`;

  return (
    <li className="px-3 py-2">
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
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
            line.checked
              ? 'border-green-600 bg-green-600 text-white'
              : 'border-gray-300 bg-white text-transparent',
            locked && 'border-green-300 bg-green-300'
          )}
        >
          <Check className="h-5 w-5" />
        </button>

        <div className="min-w-0 flex-1">
          <p
            className={cn(
              'truncate font-medium text-gray-900',
              line.checked && 'text-gray-400 line-through'
            )}
          >
            {name}
            {line.brand && (
              <span className="font-normal text-gray-500"> · {line.brand}</span>
            )}
            {line.total && (
              <span className="font-normal text-gray-500"> · {line.total}</span>
            )}
          </p>
          {!many && only.note && (
            <p className="truncate text-sm text-gray-600">{only.note}</p>
          )}
          <p className="truncate text-xs text-gray-400">
            {[line.dishes && `for ${line.dishes}`, meta]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        {many && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0 text-gray-500"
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
          className="h-11 w-11 shrink-0 text-gray-400 hover:text-red-600"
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
          className="mt-1 mb-1 ml-14 divide-y border-l pl-3"
        >
          {lineEntries(line).map((entry) => {
            const item = line.items.find((row) => row.id === entry.id)!;
            return (
              <li
                key={entry.id}
                className="flex min-h-11 items-center gap-2"
              >
                <div className="min-w-0 flex-1 text-sm">
                  <p className="truncate text-gray-800">
                    {entry.source}
                    {entry.product && (
                      <span className="text-gray-500"> · {entry.product}</span>
                    )}
                    {entry.amount && (
                      <span className="text-gray-500"> · {entry.amount}</span>
                    )}
                  </p>
                  {entry.note && (
                    <p className="truncate text-xs text-gray-500">
                      {entry.note}
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11 shrink-0 text-gray-400 hover:text-red-600"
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
