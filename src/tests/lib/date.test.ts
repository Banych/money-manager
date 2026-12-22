import { describe, expect, it } from 'vitest';

import { formatShort, formatShortDateTime } from '@/lib/date';

describe('formatShort', () => {
  it('prints the day without a leading zero and a three-letter month', () => {
    expect(formatShort('2026-12-04T12:00:00Z', 'UTC')).toBe('4 Dec');
    expect(formatShort('2026-09-14T12:00:00Z', 'UTC')).toBe('14 Sep');
  });

  it('prints the day in the given zone, not the process zone', () => {
    // 23:30 in Lisbon on the 14th is already the 15th in Warsaw.
    const lateEvening = '2026-12-14T23:30:00Z';
    expect(formatShort(lateEvening, 'Europe/Lisbon')).toBe('14 Dec');
    expect(formatShort(lateEvening, 'Europe/Warsaw')).toBe('15 Dec');
    expect(formatShort(lateEvening, 'America/New_York')).toBe('14 Dec');
  });

  it('takes a Date or a millisecond count as well as a string', () => {
    expect(formatShort(new Date('2026-01-01T00:30:00Z'), 'Asia/Tokyo')).toBe(
      '1 Jan'
    );
    expect(formatShort(Date.UTC(2026, 11, 31, 23, 30), 'Asia/Tokyo')).toBe(
      '1 Jan'
    );
  });
});

describe('formatShortDateTime', () => {
  it('prints the short day and the 24-hour time in the zone', () => {
    expect(formatShortDateTime('2026-12-14T18:59:00Z', 'Europe/Lisbon')).toBe(
      '14 Dec, 18:59'
    );
    expect(formatShortDateTime('2026-12-14T23:30:00Z', 'Europe/Warsaw')).toBe(
      '15 Dec, 00:30'
    );
  });

  it('prints across a clock change in the zone', () =>
    expect(formatShortDateTime('2026-03-29T01:30:00Z', 'Europe/Berlin')).toBe(
      '29 Mar, 03:30'
    ));
});
