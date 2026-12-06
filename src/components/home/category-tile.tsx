import type { TransactionType } from '@/generated/prisma';
import { categoryTile } from '@/lib/colors';

/** A category's letter on its colour; the name sits beside it, never colour alone. */
export default function CategoryTile({
  category,
  type,
}: {
  category: string | null;
  type: TransactionType;
}) {
  const tile = categoryTile(category, type);
  return (
    <span
      aria-hidden
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg font-bold"
      style={{ backgroundColor: tile.background, color: tile.foreground }}
    >
      {tile.letter}
    </span>
  );
}
