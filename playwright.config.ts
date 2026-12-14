import { defineConfig, devices } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { e2eSetup } from './e2e/support/target';

/**
 * End-to-end suite: `yarn build`, then `yarn test:e2e`. It starts its own
 * `next start` on port 3100 against the shared test database and signs in
 * by a minted session cookie (`e2e/global-setup.ts`). Every check of the
 * target is `e2eSetup()`, run here before anything starts.
 *
 * The env file is `.env` in this checkout, or the path in `E2E_ENV_FILE`
 * (a worktree has none of its own: point it at the main checkout's).
 * On a local database instead: `yarn e2e:local-db`, then
 * `yarn test:e2e:local` (`E2E_LOCAL_DB=1`, `.env.e2e-local`).
 */
const PORT = 3100;
export const BASE_URL = `http://localhost:${PORT}`;
export const ENV_FILE = resolve(process.env.E2E_ENV_FILE ?? '.env');
export const STORAGE_STATE = resolve('e2e/.auth/user.json');

const setup = e2eSetup({
  envText: existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : undefined,
  env: process.env,
  baseURL: BASE_URL,
});

export default defineConfig({
  testDir: 'e2e',
  // One worker: the tests share one database and one list.
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  // The phone and the shared database are slow; a page can take seconds.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: BASE_URL,
    storageState: STORAGE_STATE,
    trace: 'retain-on-failure',
    // A chromium other than the build this Playwright pins: a Claude Code
    // cloud image carries its own at /opt/pw-browsers/chromium.
    launchOptions: process.env.E2E_CHROMIUM_PATH
      ? { executablePath: process.env.E2E_CHROMIUM_PATH }
      : {},
  },
  projects: [{ name: 'phone', use: { ...devices['Pixel 7'] } }],
  webServer: {
    command: `yarn start -p ${PORT}`,
    url: `${BASE_URL}/auth/signin`,
    // Never another server already on the port: it could hold any database.
    reuseExistingServer: false,
    timeout: 180_000,
    env: setup.serverEnv,
  },
});
