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
import {
  useKindSuggestions,
  useProductCategories,
} from '@/hooks/useShoppingList';
import { useAddLine, useProducts } from '@/hooks/useShoppingTrips';
import type { KindSuggestion } from '@/lib/shopping/client';
import {
  parseQuantityInput,
  UNIT_OPTIONS,
  OTHER_ITEMS_LABEL,
} from '@/lib/shopping/list-view';
import { normalizeName } from '@/lib/shopping/names';
import { parsePriceInput } from '@/lib/shopping/receipt-form';
import { useDebouncedValue } from '@mantine/hooks';
import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';

/** Radix Select has no item for '' (its "no value"), so "none" gets a token. */
const NO_CATEGORY = '__none__';

/**
 * "Not on the list": something bought that was not on the list, as a new
 * receipt line. The kind is picked from suggestions as on the list (a new
 * one asks for its category), the product from the kind's known ones or
 * typed, then quantity, unit and price, all optional but the kind.
 */
export default function AddReceiptLineForm({
  tripId,
  onTypingChange,
}: {
  tripId: string;
  /** Whether something is typed here but not added, for Done. */
  onTypingChange: (typing: boolean) => void;
}) {
  const [kindText, setKindText] = useState('');
  const [picked, setPicked] = useState<KindSuggestion | null>(null);
  const [categoryId, setCategoryId] = useState(NO_CATEGORY);
  const [brand, setBrand] = useState('');
  const [variant, setVariant] = useState('');
  const [quantityText, setQuantityText] = useState('');
  const [unit, setUnit] = useState<QuantityUnit>('PCS');
  const [priceText, setPriceText] = useState('');
  const { mutate: addLine, isPending } = useAddLine(tripId);
  const { data: categories = [] } = useProductCategories();

  const kindName = normalizeName(kindText);
  const [typed] = useDebouncedValue(kindText, 200);
  const { data: suggestions = [], isFetching } = useKindSuggestions(
    picked ? '' : typed
  );
  const exactMatch = suggestions.find(
    (kind) => kind.name.toLowerCase() === kindName.toLowerCase()
  );
  const kind = picked ?? exactMatch ?? null;
  // As on the list: only once the suggestions for this text are in.
  const settled = picked !== null || (typed === kindText && !isFetching);
  const isNewKind = kindName !== '' && !kind && settled;
  const visibleSuggestions =
    picked || exactMatch || kindName === '' ? [] : suggestions.slice(0, 6);
  const { data: products = [] } = useProducts(kind?.id ?? null);
  const named = products.filter((product) => product.brand || product.name);

  const price = parsePriceInput(priceText);
  const priceInvalid = price !== undefined && Number.isNaN(price);
  const quantity = parseQuantityInput(quantityText);
  const quantityInvalid = quantity !== undefined && Number.isNaN(quantity);
  const canAdd =
    kindName !== '' && !priceInvalid && !quantityInvalid && !isPending;
  const typing = [kindText, brand, variant, quantityText, priceText].some(
    (text) => text.trim() !== ''
  );
  useEffect(() => onTypingChange(typing), [typing, onTypingChange]);

  const reset = () => {
    setKindText('');
    setPicked(null);
    setCategoryId(NO_CATEGORY);
    setBrand('');
    setVariant('');
    setQuantityText('');
    setPriceText('');
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canAdd) return;
    const typedBrand = normalizeName(brand);
    const typedVariant = normalizeName(variant);
    addLine(
      {
        ...(kind
          ? { kindId: kind.id }
          : {
              kindName,
              ...(categoryId !== NO_CATEGORY ? { categoryId } : {}),
            }),
        ...(typedBrand || typedVariant
          ? { brand: typedBrand || null, name: typedVariant || null }
          : {}),
        ...(quantity !== undefined ? { quantity, unit } : {}),
        ...(price !== undefined ? { price } : {}),
      },
      { onSuccess: reset }
    );
  };

  return (
    <form
      onSubmit={submit}
      aria-label="Add a line"
      className="space-y-2 rounded-2xl bg-card p-3"
    >
      <p className="text-sm font-medium text-foreground">Not on the list</p>
      <Input
        value={kindText}
        onChange={(event) => {
          setKindText(event.target.value);
          setPicked(null);
          // A brand typed for one item is not another item's.
          setBrand('');
          setVariant('');
        }}
        placeholder="Item, e.g. chocolate"
        aria-label="Item not on the list"
        autoComplete="off"
        maxLength={60}
        className="h-11"
      />
      {visibleSuggestions.length > 0 && (
        <ul
          className="flex flex-wrap gap-2"
          aria-label="Suggestions for the new line"
        >
          {visibleSuggestions.map((suggestion) => (
            <li key={suggestion.id}>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => {
                  setPicked(suggestion);
                  setKindText(suggestion.name);
                  setBrand('');
                  setVariant('');
                }}
              >
                {suggestion.name}
              </Button>
            </li>
          ))}
        </ul>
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
      {named.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {named.map((product) => (
            <Button
              key={product.id}
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => {
                setBrand(product.brand ?? '');
                setVariant(product.name ?? '');
              }}
            >
              {[product.brand, product.name].filter(Boolean).join(' · ')}
            </Button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Input
          value={brand}
          onChange={(event) => setBrand(event.target.value)}
          placeholder="Brand"
          aria-label="Brand of the new line"
          maxLength={60}
          className="h-11"
        />
        <Input
          value={variant}
          onChange={(event) => setVariant(event.target.value)}
          placeholder="e.g. marinated"
          aria-label="Variant of the new line"
          maxLength={60}
          className="h-11"
        />
      </div>
      <div className="flex gap-2">
        <Input
          value={quantityText}
          onChange={(event) => setQuantityText(event.target.value)}
          inputMode="decimal"
          placeholder="Qty"
          aria-label="Quantity of the new line"
          aria-invalid={quantityInvalid}
          className="h-11 w-24"
        />
        <Select
          value={unit}
          onValueChange={(value) => setUnit(value as QuantityUnit)}
        >
          <SelectTrigger
            className="w-24 data-[size=default]:h-11"
            aria-label="Unit of the new line"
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
          value={priceText}
          onChange={(event) => setPriceText(event.target.value)}
          inputMode="decimal"
          placeholder="Price"
          aria-label="Price of the new line"
          aria-invalid={priceInvalid}
          className="h-11 min-w-0 flex-1"
        />
        <Button
          type="submit"
          className="h-11 shrink-0 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
          disabled={!canAdd}
          aria-label="Add line"
        >
          <Plus className="h-5 w-5" />
        </Button>
      </div>
      {(priceInvalid || quantityInvalid) && (
        <p className="text-sm text-destructive">
          Price: a number with at most 2 decimals. Quantity: above zero, at most
          3 decimals.
        </p>
      )}
    </form>
  );
}
