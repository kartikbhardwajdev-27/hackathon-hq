"use client";

import { useSyncExternalStore } from "react";

export type ToastTone = "ok" | "late" | "out";
export type Toast = { id: number; message: string; tone: ToastTone };

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const NONE: Toast[] = [];

function update(next: Toast[]) {
  toasts = next;
  for (const listener of listeners) listener();
}

export function dismissToast(id: number) {
  update(toasts.filter((toast) => toast.id !== id));
}

export function showToast(message: string, tone: ToastTone = "ok") {
  const id = nextId++;
  // The same message twice in a row is shown once.
  update([...toasts.filter((toast) => toast.message !== message), { id, message, tone }].slice(-3));
  setTimeout(() => dismissToast(id), tone === "ok" ? 4000 : 8000);
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toasts,
    () => NONE,
  );
}
