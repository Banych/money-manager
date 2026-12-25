import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// No `dotenv/config` here: the local .env points at `nonprod`, the database
// every preview shares. `src/tests/setup.ts` replaces both connection
// variables before any test file loads.
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // tsconfig's `"jsx": "preserve"` is for Next; without this, a test that
  // imports a .tsx component fails to parse (Vite 8 transforms with oxc).
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    environment: 'node',
    include: ['src/tests/**/*.test.ts'],
    setupFiles: ['src/tests/setup.ts'],
  },
});
