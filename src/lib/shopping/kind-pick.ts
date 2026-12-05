import type { KindSuggestion } from '@/lib/shopping/client';
import { normalizeName } from '@/lib/shopping/names';

/** What a kind field shows for the text typed into it. */
export interface KindPick {
  /** The typed name, normalised. */
  normalized: string;
  /** The picked kind, else a suggestion matching the name in any case. */
  kind: KindSuggestion | null;
  /** Whether the name is a new kind (the field then asks its category). */
  isNewKind: boolean;
  /** The suggestions to offer, at most 10. */
  visibleSuggestions: KindSuggestion[];
}

/**
 * The kind picker's rules, shared by the list's add form and a recipe's
 * ingredient row. `typed` is the debounced text the suggestions were asked
 * for, and `isFetching` whether they are still loading.
 */
export function pickKind({
  name,
  typed,
  picked,
  suggestions,
  isFetching,
}: {
  name: string;
  typed: string;
  picked: KindSuggestion | null;
  suggestions: KindSuggestion[];
  isFetching: boolean;
}): KindPick {
  const normalized = normalizeName(name);
  const exactMatch = suggestions.find(
    (kind) => kind.name.toLowerCase() === normalized.toLowerCase()
  );
  const kind = picked ?? exactMatch ?? null;
  // Only once the suggestions for exactly this text are in: before that an
  // existing kind would briefly look new and offer a category it ignores.
  const suggestionsSettled = picked !== null || (typed === name && !isFetching);
  const isNewKind = normalized !== '' && !kind && suggestionsSettled;
  // Hidden while the field is empty: the debounced text still holds the last
  // item for a moment after an add.
  const visibleSuggestions =
    picked || exactMatch || normalized === '' ? [] : suggestions.slice(0, 10);
  return { normalized, kind, isNewKind, visibleSuggestions };
}
