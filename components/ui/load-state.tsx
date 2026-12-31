"use client";

import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Button, Spinner } from "./button";
import { Notice } from "./panel";

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <p role="status" className="flex items-center gap-3 py-10 text-muted">
      <Spinner /> {label}
    </p>
  );
}

/**
 * Shows a query's data, or its loading and error states. If a refresh fails, the
 * last data stays on screen with a warning, because old numbers beat no numbers.
 */
export function Loaded<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
}) {
  if (query.data === undefined) {
    if (!query.isError) return <Loading />;
    return (
      <Notice
        tone="late"
        title={query.error.message}
        action={
          <Button size="small" onClick={() => query.refetch()} busy={query.isFetching}>
            Try again
          </Button>
        }
      />
    );
  }
  return (
    <>
      {query.isError && (
        <Notice tone="out" title="Showing the last saved information">
          {query.error.message}
        </Notice>
      )}
      {children(query.data)}
    </>
  );
}
