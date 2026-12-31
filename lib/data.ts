"use client";

import { useMutation } from "@tanstack/react-query";
import { AppError, unwrap } from "./errors";
import { queryClient } from "./query";
import { supabase } from "./supabase";
import { showToast } from "./toast";

/** Calls a database function. Each one checks who is calling. */
export async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  return unwrap(await supabase().rpc(name, args)) as T;
}

/**
 * An action the person takes: it runs, refreshes the named queries, and confirms.
 * Errors are shown by the query client, so screens do not handle them again.
 */
export function useAction<TInput = void, TResult = unknown>(
  action: (input: TInput) => Promise<TResult>,
  options: { refresh: string[]; done?: string | ((result: TResult) => string) },
) {
  return useMutation({
    mutationFn: action,
    onSuccess: async (result) => {
      const { done } = options;
      if (done) showToast(typeof done === "function" ? done(result) : done);
      await Promise.all(
        options.refresh.map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
    },
  });
}

type AdminTable =
  | "announcements"
  | "checkpoints"
  | "duty_shifts"
  | "event_settings"
  | "participants"
  | "rooms"
  | "schedule_items"
  | "teams";

type Row = Record<string, unknown> & { id?: string | boolean };

/** Adds a row, or changes it if it has an id. Only admins pass the database's rules. */
export function useSaveRow(table: AdminTable, options: { refresh: string[]; done: string }) {
  return useAction(async ({ id, ...values }: Row) => {
    const query = supabase().from(table);
    const saved = unwrap(
      await (id === undefined
        ? query.insert(values).select("id")
        : query.update(values).eq("id", id).select("id")),
    );
    if (!saved?.length) throw new AppError("This no longer exists, or you cannot change it.");
  }, options);
}

export function useDeleteRow(table: AdminTable, options: { refresh: string[]; done: string }) {
  return useAction(async (id: string) => {
    unwrap(await supabase().from(table).delete().eq("id", id));
  }, options);
}

/** Reads one field of a submitted form as trimmed text, or null if it is empty. */
export function text(form: FormData, name: string): string | null {
  const value = form.get(name);
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
