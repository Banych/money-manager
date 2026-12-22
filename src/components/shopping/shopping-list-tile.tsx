'use client';

import { useSetLineChecked } from '@/hooks/useShoppingList';
import { aisleColor, readableTextOn } from '@/lib/colors';
import { lineTickIds } from '@/lib/shopping/line-actions';
import type { ShoppingListLine } from '@/lib/shopping/list-view';
import { cn } from '@/lib/utils';
import { Check } from 'lucide-react';

interface ShoppingListTileProps {
  line: ShoppingListLine;
  userId: string;
}

/**
 * One line as a tile (redesign option 3): the aisle's colour, the total and
 * the name; a tap ticks it into your basket or takes your own tick back. A
 * ticked tile greys out with whose basket it is in; the partner's cannot be
 * changed. Deleting and the per-row breakdown stay in the rows view.
 */
export default function ShoppingListTile({
  line,
  userId,
}: ShoppingListTileProps) {
  const { mutate: setChecked } = useSetLineChecked(userId, line.kind.name);
  const name = line.kind.name;
  const mine = line.checked && line.checkedById === userId;
  const locked = line.checked && !mine;
  const tickedBy = mine ? 'You' : (line.checkedBy ?? 'Partner');
  const background = aisleColor(line.kind.category?.name);
  const top = [line.total, line.checked && tickedBy]
    .filter(Boolean)
    .join(' · ');

  return (
    <li>
      <button
        type="button"
        aria-pressed={line.checked}
        aria-disabled={locked || undefined}
        aria-label={
          locked
            ? `${name}, in ${tickedBy}'s basket`
            : line.checked
              ? `Untick ${name}`
              : `Tick ${name}${line.total ? `, ${line.total}` : ''}${line.dishes ? `, for ${line.dishes}` : ''}`
        }
        onClick={() => {
          if (locked) return;
          setChecked({
            ids: lineTickIds(line, userId),
            checked: !line.checked,
          });
        }}
        style={
          line.checked
            ? undefined
            : { background, color: readableTextOn(background) }
        }
        className={cn(
          'flex h-full min-h-24 w-full flex-col justify-between rounded-2xl p-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          line.checked && 'border bg-card text-muted-foreground',
          locked && 'cursor-not-allowed'
        )}
      >
        <span className="flex items-start justify-between gap-1 text-xs">
          <span className="truncate">{top}</span>
          {line.checked && <Check className="h-4 w-4 shrink-0" />}
        </span>
        <span
          className={cn(
            'line-clamp-2 text-sm leading-tight font-bold',
            line.checked && 'line-through'
          )}
        >
          {name}
        </span>
      </button>
    </li>
  );
}
