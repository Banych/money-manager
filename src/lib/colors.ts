import {
  AISLE_COLORS,
  EXPENSE_CATEGORY_COLORS,
  FALLBACK_COLOR,
  INCOME_COLOR,
} from '@/constants/colors';
import type { TransactionType } from '@/generated/prisma';

/** The tile of an entry with no category. */
export const NO_CATEGORY_LETTER = '–';

/** A transaction category's colour; income is always the income green. */
export function categoryColor(
  category: string | null | undefined,
  type: TransactionType
): string {
  if (type === 'INCOME') return INCOME_COLOR;
  return (category && EXPENSE_CATEGORY_COLORS[category]) || FALLBACK_COLOR;
}

/**
 * A category tile: the category's letter on its colour, in readable text. An
 * entry with no category gets a dash: a "?" read as an error (issue 221).
 */
export function categoryTile(
  category: string | null | undefined,
  type: TransactionType
): { letter: string; background: string; foreground: '#000000' | '#FFFFFF' } {
  const background = categoryColor(category, type);
  return {
    letter: category?.trim().charAt(0).toUpperCase() || NO_CATEGORY_LETTER,
    background,
    foreground: readableTextOn(background),
  };
}

/** A shopping aisle's colour, matched by name ignoring case and spaces. */
export function aisleColor(name: string | null | undefined): string {
  const key = name?.trim().toLowerCase();
  return (key && AISLE_COLORS[key]) || FALLBACK_COLOR;
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.1 relative luminance of a `#RRGGBB` colour. */
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((n >> 16) & 255) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255)
  );
}

/** WCAG contrast ratio between two `#RRGGBB` colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Black or white, whichever reads better on the background. */
export function readableTextOn(background: string): '#000000' | '#FFFFFF' {
  return contrastRatio(background, '#000000') >=
    contrastRatio(background, '#FFFFFF')
    ? '#000000'
    : '#FFFFFF';
}
