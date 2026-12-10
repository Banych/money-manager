'use client';

import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

type ErrorPageProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

/**
 * Shown when a page below the root layout throws, on the server or in the
 * browser. The message stays generic: a server error's text never reaches the
 * browser in production, only its digest, which matches the server log.
 */
export default function ErrorPage({ error, reset }: ErrorPageProps) {
  const router = useRouter();
  const [isRetrying, startTransition] = useTransition();

  // reset() alone re-renders only what is already in the browser; refreshing
  // first fetches the server components again, so a server error can recover.
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="text-muted-foreground">
        The page could not be loaded. Your data is safe; try again, or go back
        to the dashboard.
      </p>
      {error.digest && (
        <p className="text-xs text-muted-foreground">
          Error reference: {error.digest}
        </p>
      )}
      <div className="flex gap-3">
        <Button
          onClick={retry}
          disabled={isRetrying}
        >
          {isRetrying ? 'Retrying...' : 'Try again'}
        </Button>
        <Button
          variant="outline"
          asChild
        >
          <Link href="/dashboard">Go to dashboard</Link>
        </Button>
      </div>
    </main>
  );
}
