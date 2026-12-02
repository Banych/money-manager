import { createQueryClient } from '@/lib/query-client';
import { describe, expect, it } from 'vitest';

describe('createQueryClient', () => {
  it('refetches on window focus even while data is fresh', () => {
    // The list hooks keep data fresh for 5 minutes; with a plain `true` a
    // partner's new entry would not show on returning to the app.
    const { queries } = createQueryClient().getDefaultOptions();
    expect(queries?.refetchOnWindowFocus).toBe('always');
  });
});
