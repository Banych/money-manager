import { authorName } from '@/lib/author';
import { describe, expect, it } from 'vitest';

describe('authorName', () => {
  it('uses the name when there is one', () => {
    expect(authorName({ name: 'Vlad', email: 'v@example.com' })).toBe('Vlad');
  });

  it('shows only the first word of a full name', () => {
    expect(
      authorName({ name: '  Vladislav  Banykin ', email: 'v@example.com' })
    ).toBe('Vladislav');
  });

  it('falls back to the email before the @', () => {
    expect(authorName({ name: null, email: 'partner@example.com' })).toBe(
      'partner'
    );
    expect(authorName({ name: '  ', email: 'partner@example.com' })).toBe(
      'partner'
    );
  });

  it('shows nothing without an author', () => {
    expect(authorName(undefined)).toBeNull();
    expect(authorName(null)).toBeNull();
  });
});
