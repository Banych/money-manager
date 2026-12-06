import { describe, expect, it } from 'vitest';

import { signedPercent } from '@/lib/percent';

describe('signedPercent', () => {
  it('signs a rise with a plus', () =>
    expect(signedPercent(12.34)).toBe('+12.3%'));

  it('signs a fall with a true minus', () =>
    expect(signedPercent(-100)).toBe('−100.0%'));

  it('puts no sign on zero or what rounds to it', () => {
    expect(signedPercent(0)).toBe('0.0%');
    expect(signedPercent(-0.04)).toBe('0.0%');
  });

  it('takes whole percents for the report', () =>
    expect(signedPercent(7, 0)).toBe('+7%'));
});
