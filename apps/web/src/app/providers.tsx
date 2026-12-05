'use client';

import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { persistQueryClient } from '@tanstack/react-query-persist-client';
import { type ReactNode, useEffect, useState } from 'react';
import { ServiceWorkerRegister } from '@/components/sw-register';
import { ApiRequestError } from '@/lib/api';

/** Queries kept on the device so "Today" opens without network. */
const PERSISTED = new Set(['me', 'day', 'week', 'exercises', 'team', 'plan']);

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 24 * 60 * 60 * 1000,
        // Retry only when it may help: not on 4xx answers of the API.
        retry: (count, error) =>
          count < 2 && !(error instanceof ApiRequestError && error.status < 500),
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);

  useEffect(() => {
    let storage: Storage | undefined;
    try {
      storage = window.localStorage;
    } catch {
      return;
    }
    const [unsubscribe] = persistQueryClient({
      queryClient: client,
      persister: createSyncStoragePersister({ storage, key: 'cp.query-cache' }),
      maxAge: 7 * 24 * 60 * 60 * 1000,
      buster: 'v1',
      dehydrateOptions: {
        shouldDehydrateQuery: (q) =>
          q.state.status === 'success' && PERSISTED.has(String(q.queryKey[0])),
      },
    });
    return unsubscribe;
  }, [client]);

  return (
    <QueryClientProvider client={client}>
      <ServiceWorkerRegister />
      {children}
    </QueryClientProvider>
  );
}
