import { isReportMonth, monthsEndingWith, parseMonth } from '@/lib/month';
import { describe, expect, it } from 'vitest';

const now = new Date('2026-12-02T03:00:00.000Z');

describe('parseMonth', () => {
  it('reads ?month= as a whole UTC month, inclusive to the last millisecond', () => {
    const month = parseMonth('2026-02', now, 'UTC');
    expect(month.key).toBe('2026-02');
    expect(month.from.toISOString()).toBe('2026-02-01T00:00:00.000Z');
    expect(month.to.toISOString()).toBe('2026-02-28T23:59:59.999Z');
    expect(month.label).toBe('February 2026');
    expect(month.shortLabel).toBe('Feb');
    expect(parseMonth('2026-09', now, 'UTC').shortLabel).toBe('Sep');
    expect(month.current).toBe(false);
  });

  it("bounds the month in the phone's zone", () => {
    const month = parseMonth('2026-12', now, 'Europe/Berlin');
    expect(month.from.toISOString()).toBe('2026-11-30T23:00:00.000Z');
    expect(month.to.toISOString()).toBe('2026-12-31T22:59:59.999Z');
    expect(month.current).toBe(true);
  });

  it('crosses a clock change at the offset of each end', () => {
    const march = parseMonth('2026-03', now, 'Europe/Berlin');
    expect(march.from.toISOString()).toBe('2026-02-28T23:00:00.000Z');
    expect(march.to.toISOString()).toBe('2026-03-31T21:59:59.999Z');
  });

  it("takes the current month from the zone's calendar, not UTC's", () => {
    // 23:30 UTC on 30 November is already 1 December in Berlin.
    const late = new Date('2026-11-30T23:30:00.000Z');
    expect(parseMonth(undefined, late, 'UTC').key).toBe('2026-11');
    expect(parseMonth(undefined, late, 'Europe/Berlin').key).toBe('2026-12');
  });

  it('steps across years', () => {
    expect(parseMonth('2026-12', now, 'UTC').next).toBe('2027-01');
    expect(parseMonth('2026-01', now, 'UTC').previous).toBe('2025-12');
  });

  it('falls back to the current month for a missing or bad value', () => {
    for (const param of [undefined, '', '2026-13', '26-01', 'x', '0099-01']) {
      expect(parseMonth(param, now, 'UTC').key).toBe('2026-12');
    }
  });
});

describe('monthsEndingWith', () => {
  it('lists six months back across a year, oldest first', () => {
    expect(
      monthsEndingWith(parseMonth('2026-02', now, 'UTC'), 6, now, 'UTC').map(
        (m) => m.key
      )
    ).toEqual([
      '2025-09',
      '2025-10',
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
    ]);
  });

  it('keeps months before 1970 as themselves, not the current month', () => {
    const months = monthsEndingWith(
      parseMonth('1970-02', now, 'UTC'),
      6,
      now,
      'UTC'
    );
    expect(months.map((m) => m.key)).toEqual([
      '1969-09',
      '1969-10',
      '1969-11',
      '1969-12',
      '1970-01',
      '1970-02',
    ]);
    expect(months[0].from.toISOString()).toBe('1969-09-01T00:00:00.000Z');
  });
});

describe('hasPrevious', () => {
  it('is false only on the first month the report accepts', () => {
    expect(parseMonth('1970-01', now, 'UTC').hasPrevious).toBe(false);
    expect(parseMonth('1970-02', now, 'UTC').hasPrevious).toBe(true);
    expect(parseMonth('9999-12', now, 'UTC').hasNext).toBe(false);
  });
});

describe('hasNext', () => {
  it('offers the next month only before the month in progress', () => {
    expect(parseMonth('2026-11', now, 'UTC').hasNext).toBe(true);
    expect(parseMonth('2025-12', now, 'UTC').hasNext).toBe(true);
    expect(parseMonth('2026-12', now, 'UTC').hasNext).toBe(false);
    expect(parseMonth('2027-03', now, 'UTC').hasNext).toBe(false);
  });

  it("takes the month in progress from the phone's zone", () => {
    // 23:30 UTC on 30 November is already 1 December in Berlin.
    const late = new Date('2026-11-30T23:30:00.000Z');
    expect(parseMonth('2026-11', late, 'UTC').hasNext).toBe(false);
    expect(parseMonth('2026-11', late, 'Europe/Berlin').hasNext).toBe(true);
  });
});

describe('isReportMonth', () => {
  it('accepts the months parseMonth opens as themselves', () => {
    expect(isReportMonth('1970-01')).toBe(true);
    expect(isReportMonth('2026-12')).toBe(true);
    expect(isReportMonth('1969-12')).toBe(false);
    expect(isReportMonth('2026-13')).toBe(false);
  });
});
