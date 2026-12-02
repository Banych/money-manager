import { QueryClient } from '@tanstack/react-query';

/** The app's React Query client; one per browser tab (see Providers). */
export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        // With SSR, we usually want to set some default staleTime
        // above 0 to avoid refetching immediately on the client
        staleTime: 60 * 1000, // 1 minute
        retry: 2,
        // Two people write to the same household: refetch on returning to
        // the app even when a query's staleTime says its data is fresh,
        // or one partner's entry stays hidden from the other for minutes.
        refetchOnWindowFocus: 'always',
      },
      mutations: {
        retry: 1,
      },
    },
  });
