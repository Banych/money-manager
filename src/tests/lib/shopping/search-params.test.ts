import { firstParam } from '@/lib/shopping/search-params';
import { describe, expect, it } from 'vitest';

describe('firstParam', () => {
  it('reads a repeated query parameter as its first value', () => {
    expect(firstParam(['a', 'b'])).toBe('a');
    expect(firstParam('a')).toBe('a');
    expect(firstParam(undefined)).toBe('');
    expect(firstParam([])).toBe('');
  });
});
