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
import { useAddListItem, useKindSuggestions } from '@/hooks/useShoppingList';
import { useProducts } from '@/hooks/useShoppingTrips';
import type {
  ProductCategoryJson,
  ShoppingListItemJson,
} from '@/lib/queries/shopping';
import type { KindSuggestion } from '@/lib/shopping/client';
import {
  clearSubmitted,
  parseQuantityInput,
  previewCategory,
  UNIT_OPTIONS,
} from '@/lib/shopping/list-view';
import { normalizeName } from '@/lib/shopping/names';
import { cn } from '@/lib/utils';
import { ChevronDown, Loader2, Plus } from 'lucide-react';
import { useDebouncedValue } from '@mantine/hooks';
import { useRef, useState } from 'react';

/** Radix Select has no item for '' (its "no value"), so "none" gets a token. */
const NO_CATEGORY = '__none__';

const controlClass = 'h-11';

interface AddListItemFormProps {
  categories: ProductCategoryJson[];
  userId: string;
  /** The list as shown, for the category of a kind typed without signal. */
  items: ShoppingListItemJson[];
}

/**
 * Adds an item: a kind picked from suggestions or typed new (then with an
 * optional category), and optionally a quantity, unit and note. What was
 * typed stays when the server refuses, so nothing has to be typed twice.
 */
export default function AddListItemForm({
  categories,
  userId,
  items,
}: AddListItemFormProps) {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<KindSuggestion | null>(null);
  // A specific product of the picked kind, optional (spec flow 1).
  const [productId, setProductId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState(NO_CATEGORY);
  const [showMore, setShowMore] = useState(false);
  // A brand (and variant) typed for a product not known yet.
  const [brandText, setBrandText] = useState('');
  const [variantText, setVariantText] = useState('');
  const [quantityText, setQuantityText] = useState('');
  const [unit, setUnit] = useState<QuantityUnit>('PCS');
  const [note, setNote] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);

  const { mutate: addItem, isPending } = useAddListItem(userId);
  // One suggestion request per pause in typing, not per key.
  const [typed] = useDebouncedValue(name, 200);
  const { data: suggestions = [], isFetching } = useKindSuggestions(
    picked ? '' : typed
  );

  const normalized = normalizeName(name);
  const exactMatch = suggestions.find(
    (kind) => kind.name.toLowerCase() === normalized.toLowerCase()
  );
  const kind = picked ?? exactMatch ?? null;
  // Only once the suggestions for exactly this text are in: before that an
  // existing kind would briefly look new and offer a category it ignores.
  const suggestionsSettled = picked !== null || (typed === name && !isFetching);
  const isNewKind = normalized !== '' && !kind && suggestionsSettled;
  const { data: products = [] } = useProducts(kind?.id ?? null);
  const namedProducts = products.filter((p) => p.brand || p.name);
  const chosenProduct = namedProducts.find((p) => p.id === productId);
  const typedBrand = normalizeName(brandText);
  const typedVariant = normalizeName(variantText);
  const typedProduct = typedBrand !== '' || typedVariant !== '';
  const quantity = parseQuantityInput(quantityText);
  const quantityInvalid = quantity !== undefined && Number.isNaN(quantity);
  const canSubmit = normalized !== '' && !quantityInvalid && !isPending;

  // The fields as they are now, for clearing after an add that may answer
  // after the user has started typing the next item.
  const latest = useRef({
    name,
    quantityText,
    note,
    brandText,
    variantText,
  });
  latest.current = { name, quantityText, note, brandText, variantText };

  /** After an add: clears what was sent, keeping anything typed since. */
  const clearAfterAdd = (sent: typeof latest.current) => {
    const next = clearSubmitted(latest.current, sent);
    setName(next.name);
    setQuantityText(next.quantityText);
    setNote(next.note);
    setBrandText(next.brandText);
    setVariantText(next.variantText);
    if (next.name === '') {
      setPicked(null);
      setProductId(null);
      setCategoryId(NO_CATEGORY);
    }
    nameRef.current?.focus();
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    const sent = { name, quantityText, note, brandText, variantText };
    addItem(
      {
        // One id per submit: a retry after a lost answer is then recognised
        // by the server instead of adding the item twice.
        clientId: crypto.randomUUID(),
        preview: {
          kindName: kind?.name ?? normalized,
          // So an add waiting without signal sits in its section.
          category: previewCategory({
            kindCategoryId: kind ? kind.categoryId : undefined,
            chosenCategoryId: categoryId === NO_CATEGORY ? null : categoryId,
            name: normalized,
            items,
            categories,
          }),
          product: typedProduct
            ? { brand: typedBrand || null, name: typedVariant || null }
            : chosenProduct
              ? { brand: chosenProduct.brand, name: chosenProduct.name }
              : null,
        },
        ...(kind
          ? { kindId: kind.id }
          : {
              kindName: normalized,
              ...(categoryId !== NO_CATEGORY ? { categoryId } : {}),
            }),
        ...(typedProduct
          ? { brand: typedBrand, name: typedVariant }
          : chosenProduct
            ? { productId: chosenProduct.id }
            : {}),
        ...(quantity !== undefined ? { quantity, unit } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      },
      { onSuccess: () => clearAfterAdd(sent) }
    );
  };

  // Hidden while the field is empty: the debounced text still holds the last
  // item for a moment after an add.
  const visibleSuggestions =
    picked || exactMatch || normalized === '' ? [] : suggestions.slice(0, 10);

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-lg border bg-white p-3"
      aria-label="Add to the list"
    >
      <div className="flex gap-2">
        <Input
          ref={nameRef}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setPicked(null);
            setProductId(null);
            // A brand typed for one item is not another item's.
            setBrandText('');
            setVariantText('');
          }}
          placeholder="Add an item, e.g. milk"
          aria-label="Item"
          autoComplete="off"
          enterKeyHint="done"
          maxLength={60}
          className={controlClass}
        />
        <Button
          type="submit"
          disabled={!canSubmit}
          className={cn(controlClass, 'shrink-0')}
          aria-label="Add"
        >
          {isPending ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <Plus className="h-5 w-5" />
          )}
        </Button>
      </div>

      {visibleSuggestions.length > 0 && (
        <ul
          className="flex flex-wrap gap-2"
          aria-label="Suggestions"
        >
          {visibleSuggestions.map((suggestion) => (
            <li key={suggestion.id}>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => {
                  setPicked(suggestion);
                  setName(suggestion.name);
                  setBrandText('');
                  setVariantText('');
                  nameRef.current?.focus();
                }}
              >
                {suggestion.name}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {namedProducts.length > 0 && (
        <div
          className="flex flex-wrap gap-2"
          role="radiogroup"
          aria-label="Which one"
        >
          {[
            { id: null, label: 'Any' },
            ...namedProducts.map((p) => ({
              id: p.id,
              label: [p.brand, p.name].filter(Boolean).join(' · '),
            })),
          ].map((option) => {
            // "Any" is not the choice once a brand is typed below.
            const checked =
              productId === option.id && !(option.id === null && typedProduct);
            return (
              <Button
                key={option.id ?? 'any'}
                type="button"
                role="radio"
                aria-checked={checked}
                variant={checked ? 'default' : 'outline'}
                className="h-11"
                onClick={() => {
                  setProductId(option.id);
                  setBrandText('');
                  setVariantText('');
                }}
              >
                {option.label}
              </Button>
            );
          })}
        </div>
      )}

      {isNewKind && (
        <Select
          value={categoryId}
          onValueChange={setCategoryId}
        >
          <SelectTrigger
            className="w-full data-[size=default]:h-11"
            aria-label="Category for the new item"
          >
            <SelectValue placeholder="Category (optional)" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_CATEGORY}>No category</SelectItem>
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

      <button
        type="button"
        className="flex min-h-11 items-center gap-1 text-sm text-gray-600"
        aria-expanded={showMore}
        onClick={() => setShowMore((open) => !open)}
      >
        <ChevronDown
          className={cn(
            'h-4 w-4 transition-transform',
            showMore && 'rotate-180'
          )}
        />
        Brand, quantity and note
      </button>

      {quantityInvalid && (
        <p className="text-destructive text-sm">
          Quantity must be a number above zero, up to 100,000, with at most 3
          decimals.
        </p>
      )}

      {showMore && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Input
              value={brandText}
              onChange={(event) => {
                setBrandText(event.target.value);
                setProductId(null);
              }}
              placeholder="Brand, e.g. a new one"
              aria-label="Brand"
              maxLength={60}
              className={controlClass}
            />
            <Input
              value={variantText}
              onChange={(event) => {
                setVariantText(event.target.value);
                setProductId(null);
              }}
              placeholder="e.g. marinated"
              aria-label="Variant"
              maxLength={60}
              className={controlClass}
            />
          </div>
          <div className="flex gap-2">
            <Input
              value={quantityText}
              onChange={(event) => setQuantityText(event.target.value)}
              inputMode="decimal"
              placeholder="Quantity"
              aria-label="Quantity"
              aria-invalid={quantityInvalid}
              className={controlClass}
            />
            <Select
              value={unit}
              onValueChange={(value) => setUnit(value as QuantityUnit)}
            >
              <SelectTrigger
                className="w-28 data-[size=default]:h-11"
                aria-label="Unit"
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
          <Input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Note, e.g. the big pack"
            aria-label="Note"
            maxLength={200}
            className={controlClass}
          />
        </div>
      )}
    </form>
  );
}
