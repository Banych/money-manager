'use client';

import { Button } from '@/components/ui/button';
import { useSetItemChecked } from '@/hooks/useShoppingList';
import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import { canUntick, formatQuantity } from '@/lib/shopping/list-view';
import { cn } from '@/lib/utils';
import { Check, Trash2 } from 'lucide-react';

interface ShoppingListRowProps {
  item: ShoppingListItemJson;
  userId: string;
  onDelete: () => void;
}

/** The product's brand and name, when the item names one. */
const productLabel = (product: ShoppingListItemJson['product']) =>
  product ? [product.brand, product.name].filter(Boolean).join(' ') : '';

/**
 * One list item: a tick button, what to buy, who added it, and delete. A
 * tick by the partner shows who made it and cannot be unticked here.
 */
export default function ShoppingListRow({
  item,
  userId,
  onDelete,
}: ShoppingListRowProps) {
  const { mutate: setChecked } = useSetItemChecked(userId, item.id);
  const checked = item.checkedAt !== null;
  const mine = canUntick(item, userId);
  const locked = checked && !mine;
  const quantity = formatQuantity(item.quantity, item.unit);
  const product = productLabel(item.product);
  const tickedBy = mine ? 'you' : item.checkedBy;

  return (
    <li className="flex min-h-14 items-center gap-3 px-3 py-2">
      <button
        type="button"
        aria-pressed={checked}
        aria-label={
          locked
            ? `${item.kind.name}, ticked by ${tickedBy ?? 'your partner'}`
            : checked
              ? `Untick ${item.kind.name}`
              : `Tick ${item.kind.name}`
        }
        disabled={locked}
        onClick={() => setChecked({ id: item.id, checked: !checked })}
        className={cn(
          'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
          checked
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
            checked && 'text-gray-400 line-through'
          )}
        >
          {item.kind.name}
          {product && (
            <span className="font-normal text-gray-500"> · {product}</span>
          )}
          {quantity && (
            <span className="font-normal text-gray-500"> · {quantity}</span>
          )}
        </p>
        {item.note && (
          <p className="truncate text-sm text-gray-600">{item.note}</p>
        )}
        <p className="text-xs text-gray-400">
          {checked
            ? `✓ ${tickedBy ?? 'ticked'}`
            : item.id.startsWith('local:')
              ? 'waiting to send'
              : item.addedBy && `added by ${item.addedBy}`}
        </p>
      </div>

      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-11 w-11 shrink-0 text-gray-400 hover:text-red-600"
        aria-label={
          locked
            ? `${item.kind.name} is in ${tickedBy ?? 'your partner'}'s basket`
            : `Delete ${item.kind.name}`
        }
        // The partner's tick: it is in their basket (the server says 409).
        disabled={locked}
        onClick={onDelete}
      >
        <Trash2 className="h-5 w-5" />
      </Button>
    </li>
  );
}
