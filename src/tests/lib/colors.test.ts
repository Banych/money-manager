import {
  AISLE_COLORS,
  EXPENSE_CATEGORY_COLORS,
  FALLBACK_COLOR,
  INCOME_COLOR,
} from '@/constants/colors';
import { DEFAULT_CATEGORIES } from '@/constants/categories';
import {
  aisleColor,
  categoryColor,
  categoryTile,
  contrastRatio,
  readableTextOn,
} from '@/lib/colors';
import { describe, expect, it } from 'vitest';

describe('categoryColor', () => {
  it('colours each default expense category', () => {
    for (const name of DEFAULT_CATEGORIES.EXPENSE)
      expect(EXPENSE_CATEGORY_COLORS[name]).toMatch(/^#[0-9A-F]{6}$/);
    expect(categoryColor('Food & Groceries', 'EXPENSE')).toBe('#FF8A5B');
    expect(categoryColor('Bills & Utilities', 'EXPENSE')).toBe('#8E7CFF');
  });

  it('gives income categories the income green', () => {
    expect(categoryColor('Salary', 'INCOME')).toBe('#1A8A4A');
    expect(categoryColor('Food & Groceries', 'INCOME')).toBe('#1A8A4A');
  });

  it('falls back to grey for unknown or missing expense categories', () => {
    expect(categoryColor('Pets', 'EXPENSE')).toBe('#A9A3B8');
    expect(categoryColor(null, 'EXPENSE')).toBe('#A9A3B8');
  });
});

describe('aisleColor', () => {
  it('matches aisle names regardless of case and spaces', () => {
    expect(aisleColor(' dairy & eggs ')).toBe('#3BA7FF');
    expect(aisleColor('Fruit & veg')).toBe('#2BB673');
    expect(aisleColor('Snacks')).toBe('#A9A3B8');
    expect(aisleColor(undefined)).toBe('#A9A3B8');
  });
});

describe('categoryTile', () => {
  it('gives a category tile its letter and readable text', () => {
    expect(categoryTile('Food & Groceries', 'EXPENSE')).toEqual({
      letter: 'F',
      background: '#FF8A5B',
      foreground: '#000000',
    });
    expect(categoryTile('salary', 'INCOME').background).toBe('#1A8A4A');
    expect(categoryTile('salary', 'INCOME').letter).toBe('S');
  });

  it('gives an entry with no category a dash, not a question mark', () => {
    // A "?" read as an error (issue 221).
    expect(categoryTile(null, 'EXPENSE').letter).toBe('–');
    expect(categoryTile('  ', 'EXPENSE').letter).toBe('–');
    expect(categoryTile(undefined, 'INCOME').letter).toBe('–');
  });
});

describe('contrast', () => {
  it('computes WCAG contrast', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
  });

  it('picks readable text for every palette colour', () => {
    expect(readableTextOn('#FFC93C')).toBe('#000000');
    expect(readableTextOn('#1F3BD9')).toBe('#FFFFFF');
    const all = [
      ...Object.values(EXPENSE_CATEGORY_COLORS),
      ...Object.values(AISLE_COLORS),
      INCOME_COLOR,
      FALLBACK_COLOR,
      '#1F3BD9',
    ];
    for (const c of all)
      expect(contrastRatio(c, readableTextOn(c))).toBeGreaterThanOrEqual(4.5);
  });
});
