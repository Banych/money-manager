import { signInErrorMessage } from '@/lib/sign-in-error';
import { describe, expect, it } from 'vitest';

describe('signInErrorMessage', () => {
  it('names a refused account', () => {
    expect(signInErrorMessage('AccessDenied')).toBe(
      'This Google account is not allowed to use this app.'
    );
  });

  it('shows a generic message for any other error', () => {
    expect(signInErrorMessage('OAuthCallback')).toBe(
      'Sign-in did not work. Try again.'
    );
  });

  it('shows nothing without an error', () => {
    expect(signInErrorMessage(null)).toBeNull();
    expect(signInErrorMessage('')).toBeNull();
  });
});
