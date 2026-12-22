import { getTransactionPageTitle } from '@/lib/utils';
import { describe, expect, it } from 'vitest';

describe('getTransactionPageTitle', () => {
  it('names the "+" form after its toggle, in sentence case', () => {
    expect(getTransactionPageTitle('EXPENSE')).toBe('New expense');
    expect(getTransactionPageTitle('INCOME')).toBe('New income');
    expect(getTransactionPageTitle('TRANSFER')).toBe('Move money');
    expect(getTransactionPageTitle()).toBe('New entry');
  });
});
