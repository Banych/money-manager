import { describe, expect, it, vi } from 'vitest';

import {
  signOutAndClear,
  signOutRefused,
  waitingChangesMessage,
  type SignOutSteps,
} from '@/lib/sign-out';

function steps(overrides: Partial<SignOutSteps> = {}) {
  const order: string[] = [];
  const s = {
    waiting: vi.fn(() => 0),
    confirm: vi.fn(() => true),
    signOut: vi.fn(async () => {
      order.push('signOut');
      return { url: 'http://localhost:3000/dashboard' };
    }),
    clear: vi.fn(() => {
      order.push('clear');
    }),
    navigate: vi.fn((url: string) => {
      order.push(`navigate ${url}`);
    }),
    failed: vi.fn(() => {
      order.push('failed');
    }),
    ...overrides,
  };
  return { s, order };
}

describe('signOutAndClear', () => {
  it('signs out, then clears the queue, then navigates', async () => {
    const { s, order } = steps();
    await expect(signOutAndClear(s)).resolves.toBe('signed-out');
    expect(order).toEqual([
      'signOut',
      'clear',
      'navigate http://localhost:3000/dashboard',
    ]);
    expect(s.confirm).not.toHaveBeenCalled();
  });

  it('asks first when changes wait, and does nothing on cancel', async () => {
    const { s, order } = steps({
      waiting: vi.fn(() => 2),
      confirm: vi.fn(() => false),
    });
    await expect(signOutAndClear(s)).resolves.toBe('cancelled');
    expect(s.confirm).toHaveBeenCalledWith(waitingChangesMessage(2));
    expect(order).toEqual([]);
  });

  it('signs out after a confirm when changes wait', async () => {
    const { s, order } = steps({ waiting: vi.fn(() => 1) });
    await expect(signOutAndClear(s)).resolves.toBe('signed-out');
    expect(s.confirm).toHaveBeenCalledOnce();
    expect(order.slice(0, 2)).toEqual(['signOut', 'clear']);
  });

  it('keeps the queue when the sign-out request fails', async () => {
    const { s, order } = steps({
      waiting: vi.fn(() => 1),
      signOut: vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    });
    await expect(signOutAndClear(s)).resolves.toBe('failed');
    expect(s.clear).not.toHaveBeenCalled();
    expect(s.navigate).not.toHaveBeenCalled();
    expect(order).toEqual(['failed']);
  });

  it('keeps the queue when next-auth refuses the sign-out', async () => {
    const { s } = steps({
      waiting: vi.fn(() => 1),
      signOut: vi.fn(async () => ({
        url: 'http://localhost:3000/api/auth/signout?csrf=true',
      })),
    });
    await expect(signOutAndClear(s)).resolves.toBe('failed');
    expect(s.clear).not.toHaveBeenCalled();
    expect(s.navigate).not.toHaveBeenCalled();
    expect(s.failed).toHaveBeenCalledOnce();
  });
});

it('keeps the queue when the answer has no url', async () => {
  const { s } = steps({
    signOut: vi.fn(async () => ({}) as { url: string }),
  });
  await expect(signOutAndClear(s)).resolves.toBe('failed');
  expect(s.clear).not.toHaveBeenCalled();
});

describe('signOutRefused', () => {
  it("reads next-auth's refusal", () => {
    expect(
      signOutRefused('http://localhost:3000/api/auth/signout?csrf=true')
    ).toBe(true);
  });

  it('accepts the redirect after a sign-out that went through', () => {
    expect(signOutRefused('http://localhost:3000/dashboard')).toBe(false);
    expect(signOutRefused('http://localhost:3000/auth/signin')).toBe(false);
    expect(signOutRefused('/auth/signin')).toBe(false);
  });
});

describe('waitingChangesMessage', () => {
  it('counts one and several', () => {
    expect(waitingChangesMessage(1)).toBe(
      '1 change made without signal has not been sent yet. Sign out and drop it?'
    );
    expect(waitingChangesMessage(3)).toBe(
      '3 changes made without signal have not been sent yet. Sign out and drop them?'
    );
  });
});
