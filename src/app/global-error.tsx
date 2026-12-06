'use client';

import './globals.css';

type GlobalErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

/**
 * Shown when the root layout itself throws, so it replaces the whole document
 * and cannot use the layout's navigation, providers or fonts.
 */
export default function GlobalError({ error, reset }: GlobalErrorProps) {
  return (
    <html lang="en">
      <body className="antialiased">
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
            className="bg-primary text-primary-foreground rounded-md px-4 py-2"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
