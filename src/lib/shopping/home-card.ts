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
 * Counts the unticked rows once per kind name (ticked ones are already in a
 * basket). The line names what the most recently added dish still needs,
 * else the first open kinds; `null` when nothing is left to get.
 */
export function summarizeShoppingCard(rows: ShoppingCardRow[]): {
  count: number;
  line: string | null;
} {
  const open = rows.filter((row) => !row.checked);
  const kinds = distinctKinds(open);
  if (kinds.length === 0) return { count: 0, line: null };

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
      line: `${recipe.name} needs ${nameList(needs)}`,
    };
  }
  return { count: kinds.length, line: nameList(kinds) };
}
