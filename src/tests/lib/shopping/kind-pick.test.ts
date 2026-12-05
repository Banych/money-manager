import type { KindSuggestion } from '@/lib/shopping/client';
import { pickKind } from '@/lib/shopping/kind-pick';
import { describe, expect, it } from 'vitest';

const milk: KindSuggestion = { id: 'k1', name: 'Milk', categoryId: 'c1' };
const millet: KindSuggestion = { id: 'k2', name: 'Millet', categoryId: null };

const settled = (name: string, suggestions: KindSuggestion[]) =>
  pickKind({ name, typed: name, picked: null, suggestions, isFetching: false });

describe('pickKind', () => {
  it('treats an exact match in any case as the kind', () => {
    const pick = settled('milk', [milk, millet]);

    expect(pick.kind?.id).toBe('k1');
    expect(pick.isNewKind).toBe(false);
    expect(pick.visibleSuggestions).toEqual([]);
  });

  it('prefers the picked kind', () => {
    const pick = pickKind({
      name: 'Mil',
      typed: 'Mil',
      picked: millet,
      suggestions: [milk],
      isFetching: false,
    });

    expect(pick.kind).toBe(millet);
    expect(pick.isNewKind).toBe(false);
    expect(pick.visibleSuggestions).toEqual([]);
  });

  it('calls a name new only once the suggestions for exactly that text are in', () => {
    const base = { name: 'Oat milk', picked: null, suggestions: [milk] };

    expect(
      pickKind({ ...base, typed: 'Oat mil', isFetching: false }).isNewKind
    ).toBe(false);
    expect(
      pickKind({ ...base, typed: 'Oat milk', isFetching: true }).isNewKind
    ).toBe(false);
    expect(
      pickKind({ ...base, typed: 'Oat milk', isFetching: false }).isNewKind
    ).toBe(true);
  });

  it('never calls an empty name new', () => {
    const pick = settled('   ', [milk]);

    expect(pick.normalized).toBe('');
    expect(pick.isNewKind).toBe(false);
    expect(pick.visibleSuggestions).toEqual([]);
  });

  it('normalises the typed name', () => {
    expect(settled('  oat   milk ', []).normalized).toBe('oat milk');
  });

  it('offers the suggestions, in order, for a name that matches none', () => {
    expect(settled('Mi', [milk, millet]).visibleSuggestions).toEqual([
      milk,
      millet,
    ]);
  });

  it('shows at most 10 suggestions', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      id: `k${i}`,
      name: `Mi${i}`,
      categoryId: null,
    }));

    expect(settled('Mi', many).visibleSuggestions).toHaveLength(10);
  });
});
