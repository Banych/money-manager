import { afterEach, describe, expect, it, vi } from 'vitest';

import { internalError } from '@/lib/shopping/errors';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('internalError', () => {
  it('logs in production too and answers a bare 500', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('connection lost');

    const response = internalError(error, 'adding an item');

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Internal Server Error' });
    expect(logged).toHaveBeenCalledWith('Error adding an item:', error);
  });
});
