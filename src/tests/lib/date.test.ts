import { describe, expect, it } from 'vitest';

import { formatDateTime } from '@/lib/date';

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
