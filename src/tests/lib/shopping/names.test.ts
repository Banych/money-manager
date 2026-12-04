import { normalizeName } from '@/lib/shopping/names';
import { describe, expect, it } from 'vitest';

describe('normalizeName', () => {
  it('trims and collapses runs of spaces', () => {
    expect(normalizeName('  Chicken   wings ')).toBe('Chicken wings');
  });

  it('collapses tabs and newlines too', () => {
    expect(normalizeName('Chicken\t\n wings')).toBe('Chicken wings');
  });

  it('keeps the case', () => {
    expect(normalizeName('cHiCkEn')).toBe('cHiCkEn');
  });
});
