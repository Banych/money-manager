'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ProductCategoryJson } from '@/lib/queries/shopping';
import { setKindCategory, shoppingKeys } from '@/lib/shopping/client';
import { OTHER_ITEMS_LABEL } from '@/lib/shopping/list-view';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

/** Radix Select has no item for '' (its "no value"), so "none" gets a token. */
const NO_CATEGORY = '__none__';

/**
 * A kind's category, changeable here: a kind made without one (on the list
 * or a receipt) gets its section later. Saves on pick.
 */
export default function KindCategoryPicker({
  kindId,
  categoryId,
  categories,
}: {
  kindId: string;
  categoryId: string | null;
  categories: ProductCategoryJson[];
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [value, setValue] = useState(categoryId ?? NO_CATEGORY);
  const [saving, setSaving] = useState(false);

  const save = async (next: string) => {
    const previous = value;
    setValue(next);
    setSaving(true);
    try {
      await setKindCategory(kindId, next === NO_CATEGORY ? null : next);
      // The list groups by it, and the suggestions carry it.
      void queryClient.invalidateQueries({ queryKey: shoppingKeys.list() });
      void queryClient.invalidateQueries({
        queryKey: shoppingKeys.allKinds(),
      });
      toast.success('Category saved.');
      router.refresh();
    } catch (error) {
      setValue(previous);
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Select
      value={value}
      onValueChange={save}
      disabled={saving}
    >
      <SelectTrigger
        className="w-full data-[size=default]:h-11"
        aria-label="Category"
      >
        <SelectValue />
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
  );
}
