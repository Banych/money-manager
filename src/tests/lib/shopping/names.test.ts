import { escapeLikePattern, normalizeName } from '@/lib/shopping/names';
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

describe('escapeLikePattern', () => {
  it('escapes the LIKE wildcards and the escape character', () => {
    expect(escapeLikePattern('Milk 3.5%')).toBe('Milk 3.5\\%');
    expect(escapeLikePattern('a_b')).toBe('a\\_b');
    expect(escapeLikePattern('a\\b')).toBe('a\\\\b');
  });

  it('leaves other text alone', () => {
    expect(escapeLikePattern('Chicken wings')).toBe('Chicken wings');
  });
});
