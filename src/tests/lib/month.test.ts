import { parseMonth } from '@/lib/month';
import { describe, expect, it } from 'vitest';

const now = new Date('2026-12-02T03:00:00.000Z');

describe('parseMonth', () => {
  it('reads ?month= as a whole UTC month, inclusive to the last millisecond', () => {
    const month = parseMonth('2026-02', now);
    expect(month.key).toBe('2026-02');
    expect(month.from.toISOString()).toBe('2026-02-01T00:00:00.000Z');
    expect(month.to.toISOString()).toBe('2026-02-28T23:59:59.999Z');
    expect(month.label).toBe('February 2026');
  });

  it('steps across years', () => {
    expect(parseMonth('2026-12', now).next).toBe('2027-01');
    expect(parseMonth('2026-01', now).previous).toBe('2025-12');
  });

  it('falls back to the current month for a missing or bad value', () => {
    for (const param of [undefined, '', '2026-13', '26-01', 'x']) {
      expect(parseMonth(param, now).key).toBe('2026-12');
    }
  });
});
