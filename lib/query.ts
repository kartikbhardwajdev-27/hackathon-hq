"use client";

import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { MutationCache, QueryClient } from "@tanstack/react-query";
import { HOUR, MINUTE } from "./time";
import { showToast } from "./toast";

/** Add to a query's meta to keep its last answer on the phone for offline use. */
export const KEEP_OFFLINE = { offline: true };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 48 * HOUR,
      retry: 2,
      networkMode: "always",
    },
    mutations: { networkMode: "always" },
  },
  // Every failed action tells the person why, without each screen repeating it.
  mutationCache: new MutationCache({
    onError: (error) => showToast(error.message, "late"),
  }),
});

const noStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

export const persistOptions = {
  persister: createSyncStoragePersister({
    storage: typeof window === "undefined" ? noStorage : window.localStorage,
    key: "hackathon-hq-offline",
    throttleTime: 1000,
  }),
  maxAge: 48 * HOUR,
  buster: "1",
  dehydrateOptions: {
    shouldDehydrateQuery: (query: { state: { status: string }; meta?: Record<string, unknown> }) =>
      query.state.status === "success" && query.meta?.offline === true,
  },
};

export const EVERY = { twentySeconds: 20_000, minute: MINUTE };
