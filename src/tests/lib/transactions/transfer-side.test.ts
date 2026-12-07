import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  isTransferSide,
  notTransferInSide,
  notTransferSide,
} from '@/lib/transactions/transfer-side';

describe('transfer-side conditions', () => {
  it('is the pair of null back relations', () => {
    expect(notTransferSide).toEqual({
      transferOut: { is: null },
      transferIn: { is: null },
    });
  });

  it('isTransferSide negates it', () => {
    expect(isTransferSide).toEqual({ NOT: notTransferSide });
  });

  it('leaves out only the in side, so a transfer counts once', () => {
    expect(notTransferInSide).toEqual({ transferIn: { is: null } });
  });

  it('imports no db', () => {
    const text = readFileSync('src/lib/transactions/transfer-side.ts', 'utf8');
    expect(text).not.toContain('@/lib/db');
  });
});
