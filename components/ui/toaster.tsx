"use client";

import { X } from "lucide-react";
import { dismissToast, useToasts } from "@/lib/toast";
import { cx } from "./cx";

const EDGE = { ok: "border-l-ok", out: "border-l-marigold", late: "border-l-late" };

export function Toaster() {
  const toasts = useToasts();
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-24 z-50 flex flex-col items-center gap-2 lg:bottom-6"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cx(
            "pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 rounded-control border border-line border-l-[6px] bg-surface py-1 pr-1 pl-4 shadow-lg",
            EDGE[toast.tone],
          )}
        >
          <p className="py-2 font-medium">{toast.message}</p>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => dismissToast(toast.id)}
            className="grid size-11 shrink-0 place-items-center rounded-control hover:bg-sunk"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
