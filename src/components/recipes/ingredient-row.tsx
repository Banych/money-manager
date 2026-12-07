'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { QuantityUnit } from '@/generated/prisma';
import { useKindSuggestions } from '@/hooks/useShoppingList';
import type { ProductCategoryJson } from '@/lib/queries/shopping';
import {
  pickIngredientKind,
  renameIngredient,
  type IngredientDraft,
} from '@/lib/recipes/recipe-form';
import { pickKind } from '@/lib/shopping/kind-pick';
import {
  parseQuantityInput,
  UNIT_OPTIONS,
  OTHER_ITEMS_LABEL,
} from '@/lib/shopping/list-view';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { useDebouncedValue } from '@mantine/hooks';

/** Radix Select has no item for '' (its "no value"), so "none" gets a token. */
const NO_CATEGORY = '__none__';

const controlClass = 'h-11';

interface IngredientRowProps {
  row: IngredientDraft;
  index: number;
  count: number;
  categories: ProductCategoryJson[];
  autoFocus?: boolean;
  onChange: (row: IngredientDraft) => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}

/**
 * One ingredient: a kind picked as the list's add form picks one
 * (suggestions; a new kind asks its category), then an optional amount and
 * note, and buttons to move or remove the row.
 */
export default function IngredientRow({
  row,
  index,
  count,
  categories,
  autoFocus,
  onChange,
  onMove,
  onRemove,
}: IngredientRowProps) {
  const picked =
    row.kindId !== null
      ? { id: row.kindId, name: row.kindName, categoryId: row.categoryId }
      : null;
  // One suggestion request per pause in typing, not per key.
  const [typed] = useDebouncedValue(row.kindName, 200);
  const { data: suggestions = [], isFetching } = useKindSuggestions(
    picked ? '' : typed
  );
  const { isNewKind, visibleSuggestions } = pickKind({
    name: row.kindName,
    typed,
    picked,
    suggestions,
    isFetching,
  });
  const quantityInvalid = Number.isNaN(parseQuantityInput(row.quantityText));
  const label = row.kindName.trim() || `ingredient ${index + 1}`;

  return (
    <li
      className="bg-card space-y-2 rounded-lg border p-3"
      aria-label={label}
    >
      <div className="flex gap-2">
        <Input
          value={row.kindName}
          onChange={(event) =>
            onChange(renameIngredient(row, event.target.value))
          }
          placeholder="Ingredient"
          aria-label={`Ingredient ${index + 1}`}
          autoComplete="off"
          autoFocus={autoFocus}
          maxLength={60}
          className={controlClass}
        />
        <Button
          type="button"
          variant="outline"
          className="h-11 w-11 shrink-0"
          disabled={index === 0}
          aria-label={`Move ${label} up`}
          onClick={() => onMove(-1)}
        >
          <ArrowUp className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-11 shrink-0"
          disabled={index === count - 1}
          aria-label={`Move ${label} down`}
          onClick={() => onMove(1)}
        >
          <ArrowDown className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-11 shrink-0"
          disabled={count === 1}
          aria-label={`Remove ${label}`}
          onClick={onRemove}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {visibleSuggestions.length > 0 && (
        <ul
          className="flex flex-wrap gap-2"
          aria-label={`Suggestions for ${label}`}
        >
          {visibleSuggestions.map((suggestion) => (
            <li key={suggestion.id}>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => onChange(pickIngredientKind(row, suggestion))}
              >
                {suggestion.name}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {isNewKind && (
        <Select
          value={row.categoryId ?? NO_CATEGORY}
          onValueChange={(value) =>
            onChange({
              ...row,
              categoryId: value === NO_CATEGORY ? null : value,
            })
          }
        >
          <SelectTrigger
            className="w-full data-[size=default]:h-11"
            aria-label={`Category for ${label}`}
          >
            <SelectValue placeholder="Category (optional)" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_CATEGORY}>{OTHER_ITEMS_LABEL}</SelectItem>
            {categories.map((category) => (
              <SelectItem
                key={category.id}
                value={category.id}
              >
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      <div className="flex gap-2">
        <Input
          value={row.quantityText}
          onChange={(event) =>
            onChange({ ...row, quantityText: event.target.value })
          }
          inputMode="decimal"
          placeholder="Amount (optional)"
          aria-label={`Amount of ${label}`}
          aria-invalid={quantityInvalid}
          aria-describedby={
            quantityInvalid ? `${row.key}-amount-error` : undefined
          }
          className={controlClass}
        />
        <Select
          value={row.unit}
          onValueChange={(value) =>
            onChange({ ...row, unit: value as QuantityUnit })
          }
        >
          <SelectTrigger
            className="w-28 data-[size=default]:h-11"
            aria-label={`Unit of ${label}`}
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
      </div>
      {quantityInvalid && (
        <p
          id={`${row.key}-amount-error`}
          className="text-destructive text-sm"
        >
          Amount must be a number above zero, up to 100,000, with at most 3
          decimals.
        </p>
      )}
      <Input
        value={row.note}
        onChange={(event) => onChange({ ...row, note: event.target.value })}
        placeholder="Note, e.g. finely chopped"
        aria-label={`Note for ${label}`}
        maxLength={200}
        className={controlClass}
      />
    </li>
  );
}
