/**
 * Home's shopping card (UI redesign spec, Home and "Home's recipe line"):
 * how many things are left to get, and one line naming some of them.
 */

/** An open list row, as `getShoppingCardRows()` reads it. */
export interface ShoppingCardRow {
  kindName: string;
  checked: boolean;
  createdAt: Date;
  recipe: { id: string; name: string } | null;
}

const kindKey = (name: string) => name.trim().toLowerCase();

/** The first of each kind, by name in any case, in the order given. */
function distinctKinds(rows: ShoppingCardRow[]): string[] {
  const seen = new Map<string, string>();
  for (const row of rows) {
    const key = kindKey(row.kindName);
    if (!seen.has(key)) seen.set(key, row.kindName.trim());
  }
  return [...seen.values()];
}

/** "A", "A and B", "A, B and 3 more". */
function nameList(names: string[]): string {
  if (names.length <= 2) return names.join(' and ');
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

/**
 * Counts the unticked rows once per kind name, and the ticked ones (already
 * in someone's basket) the same way as `inBaskets`. The line names what the
 * most recently added dish still needs, else the first open kinds; `null`
 * when nothing is left to get.
 */
export function summarizeShoppingCard(rows: ShoppingCardRow[]): {
  count: number;
  inBaskets: number;
  line: string | null;
} {
  const open = rows.filter((row) => !row.checked);
  const kinds = distinctKinds(open);
  const inBaskets = distinctKinds(rows.filter((row) => row.checked)).length;
  if (kinds.length === 0) return { count: 0, inBaskets, line: null };

  let newest: ShoppingCardRow | null = null;
  for (const row of open) {
    if (row.recipe && (!newest || row.createdAt >= newest.createdAt)) {
      newest = row;
    }
  }
  if (newest?.recipe) {
    const recipe = newest.recipe;
    const needs = distinctKinds(
      open
        .filter((row) => row.recipe?.id === recipe.id)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    );
    return {
      count: kinds.length,
      inBaskets,
      line: `${recipe.name} needs ${nameList(needs)}`,
    };
  }
  return { count: kinds.length, inBaskets, line: nameList(kinds) };
}

/**
 * The card's words: "Still to buy" for the count (the list's own "4 of 27"
 * counts lines, ticked ones included, so the card says which number it is),
 * with what is already in baskets beside it.
 */
export function shoppingCardText(card: {
  count: number;
  inBaskets: number;
  line: string | null;
}): { title: string; detail: string | null } {
  const baskets = card.inBaskets > 0 ? `${card.inBaskets} in baskets` : null;
  if (card.count > 0) {
    return {
      title: baskets ? `Still to buy · ${baskets}` : 'Still to buy',
      detail: card.line,
    };
  }
  if (baskets) {
    return { title: 'Everything is in a basket', detail: baskets };
  }
  return {
    title: 'The shopping list is empty',
    detail: 'Add what you need on the Shopping tab',
  };
}
