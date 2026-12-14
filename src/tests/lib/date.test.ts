import { describe, expect, it } from 'vitest';

import { formatDateTime, formatShort } from '@/lib/date';

describe('formatShort', () => {
  // Midday UTC: the same calendar day in any zone the tests run in.
  it('prints the day without a leading zero and a three-letter month', () => {
    expect(formatShort('2026-12-04T12:00:00Z')).toBe('4 Dec');
    expect(formatShort('2026-09-14T12:00:00Z')).toBe('14 Sep');
  });
});

describe('formatDateTime in a zone', () => {
  it('prints the time in the given zone', () => {
    expect(formatDateTime('2026-12-06T23:30:00Z', 'Europe/Berlin')).toBe(
      '2026-12-07 00:30'
    );
    expect(formatDateTime('2026-12-06T23:30:00Z', 'UTC')).toBe(
      '2026-12-06 23:30'
    );
  });

  it('prints across a clock change in the zone', () =>
    expect(formatDateTime('2026-03-29T01:30:00Z', 'Europe/Berlin')).toBe(
      '2026-03-29 03:30'
    ));
});
