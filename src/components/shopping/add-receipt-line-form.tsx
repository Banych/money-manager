'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAddLine } from '@/hooks/useShoppingTrips';
import { normalizeName } from '@/lib/shopping/names';
import { parsePriceInput } from '@/lib/shopping/receipt-form';
import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';

/** "+ Add line": something bought that was not on the list. */
export default function AddReceiptLineForm({
  tripId,
  onTypingChange,
}: {
  tripId: string;
  /** Whether something is typed here but not added, for Done. */
  onTypingChange: (typing: boolean) => void;
}) {
  const [kindText, setKindText] = useState('');
  const [brand, setBrand] = useState('');
  const [priceText, setPriceText] = useState('');
  const { mutate: addLine, isPending } = useAddLine(tripId);

  const kindName = normalizeName(kindText);
  const price = parsePriceInput(priceText);
  const priceInvalid = price !== undefined && Number.isNaN(price);
  const canAdd = kindName !== '' && !priceInvalid && !isPending;
  const typing =
    kindText.trim() !== '' || brand.trim() !== '' || priceText.trim() !== '';
  useEffect(() => onTypingChange(typing), [typing, onTypingChange]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canAdd) return;
    addLine(
      {
        kindName,
        ...(normalizeName(brand) ? { brand, name: null } : {}),
        ...(price !== undefined ? { price } : {}),
      },
      {
        onSuccess: () => {
          setKindText('');
          setBrand('');
          setPriceText('');
        },
      }
    );
  };

  return (
    <form
      onSubmit={submit}
      aria-label="Add a line"
      className="space-y-2 rounded-lg border bg-white p-3"
    >
      <p className="text-sm font-medium text-gray-700">Not on the list</p>
      <Input
        value={kindText}
        onChange={(event) => setKindText(event.target.value)}
        placeholder="Item, e.g. chocolate"
        aria-label="Item not on the list"
        maxLength={60}
        className="h-11"
      />
      <div className="flex gap-2">
        <Input
          value={brand}
          onChange={(event) => setBrand(event.target.value)}
          placeholder="Brand"
          aria-label="Brand of the new line"
          maxLength={60}
          className="h-11"
        />
        <Input
          value={priceText}
          onChange={(event) => setPriceText(event.target.value)}
          inputMode="decimal"
          placeholder="Price"
          aria-label="Price of the new line"
          aria-invalid={priceInvalid}
          className="h-11 w-28"
        />
        <Button
          type="submit"
          className="h-11 shrink-0"
          disabled={!canAdd}
          aria-label="Add line"
        >
          <Plus className="h-5 w-5" />
        </Button>
      </div>
    </form>
  );
}
