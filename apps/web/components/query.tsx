"use client";

/**
 * One data-fetching layer (phase 0.10): TanStack Query with shared cache defaults.
 * Pages move to it one by one; /data is the first. Defaults: data is fresh for 30s, kept 5 minutes,
 * one retry, no refetch on window focus (executives switch tabs a lot; numbers do not change that fast).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, gcTime: 300_000, retry: 1, refetchOnWindowFocus: false } },
  }));
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export const qk = {
  datasets: ["datasets"] as const,
  dataset: (id: string) => ["dataset", id] as const,
};
