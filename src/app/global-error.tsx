'use client';

import { archivo } from '@/lib/fonts';
import './globals.css';

type GlobalErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

/**
 * Shown when the root layout itself throws, so it replaces the whole document
 * and cannot use the layout's navigation or providers. It sets the font
 * variable on its own <html>, as the layout does, or the text falls to
 * Tailwind's default sans stack.
 */
export default function GlobalError({ error, reset }: GlobalErrorProps) {
  return (
    <html
      lang="en"
      className={archivo.variable}
    >
      <body className="font-sans antialiased">
        <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
          <h1 className="text-2xl font-semibold">Something went wrong</h1>
          <p>
            Money Manager could not load. Your data is safe; try again in a
            moment.
          </p>
          {error.digest && (
            <p className="text-xs opacity-70">
              Error reference: {error.digest}
            </p>
          )}
          <button
            type="button"
            onClick={reset}
            className="rounded-md bg-primary px-4 py-2 text-primary-foreground"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
