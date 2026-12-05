/**
 * The redesign's colours that code needs (spec
 * docs/superpowers/specs/2026-12-05-ui-redesign-design.md). Look them up
 * through `categoryColor()` and `aisleColor()` in `src/lib/colors.ts`.
 */

/** Keyed by the exact `DEFAULT_CATEGORIES.EXPENSE` names. */
export const EXPENSE_CATEGORY_COLORS: Record<string, string> = {
  'Food & Groceries': '#FF8A5B',
  Transportation: '#22B8CF',
  Entertainment: '#FFC93C',
  'Bills & Utilities': '#8E7CFF',
  Shopping: '#FF5C8A',
  Healthcare: '#2BB673',
  Education: '#A3C93A',
  Other: '#A9A3B8',
};

/** Every income category, whatever its name. */
export const INCOME_COLOR = '#1A8A4A';

/** Any category or aisle the tables do not know. */
export const FALLBACK_COLOR = '#A9A3B8';

/** Keyed by the seeded aisle (product category) names, lower-cased. */
export const AISLE_COLORS: Record<string, string> = {
  'fruit & veg': '#2BB673',
  'meat & fish': '#FF5C8A',
  'dairy & eggs': '#3BA7FF',
  bakery: '#FFC93C',
  pantry: '#FF8A5B',
  frozen: '#22B8CF',
  drinks: '#8E7CFF',
  household: '#A3C93A',
  other: '#A9A3B8',
};
