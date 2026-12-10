import { z } from 'zod';

const CLIENT_ID_MESSAGE = 'Client id must be 1 to 64 characters';

/**
 * An id a phone makes for a write, so a resend of it is recognised. Its own
 * module because the shopping and transaction validators both use it, and
 * the shopping one already imports the transaction one.
 */
export const clientId = z
  .string()
  .min(1, CLIENT_ID_MESSAGE)
  .max(64, CLIENT_ID_MESSAGE);
