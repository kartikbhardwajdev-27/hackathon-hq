"use client";

import { X } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useId, useRef } from "react";
import { Button } from "./button";

/** A native dialog: it traps focus and closes with Escape without extra code. */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[min(90dvh,48rem)] w-[min(36rem,calc(100vw-2rem))] overflow-auto rounded-panel border border-line bg-surface p-0 text-ink"
    >
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-line border-b bg-surface py-2 pr-2 pl-5">
        <h2 id={titleId} className="font-bold text-lg">
          {title}
        </h2>
        <Button variant="quiet" aria-label="Close" onClick={onClose} className="px-3">
          <X className="size-5" />
        </Button>
      </header>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

/** A form inside a dialog, with its save and cancel buttons. */
export function FormDialog({
  title,
  submitLabel,
  busy,
  onSubmit,
  onClose,
  onDelete,
  children,
}: {
  title: string;
  submitLabel: string;
  busy: boolean;
  onSubmit: (form: FormData) => void;
  onClose: () => void;
  onDelete?: () => void;
  children: ReactNode;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(new FormData(event.currentTarget));
  }
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-2">{children}</div>
        <footer className="flex flex-wrap justify-end gap-2">
          {onDelete && (
            <Button
              variant="quiet"
              className="mr-auto text-late"
              onClick={onDelete}
              disabled={busy}
            >
              Delete
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy}>
            {submitLabel}
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}

/** Asks before something that cannot be undone, or that affects other people. */
export function ConfirmDialog({
  title,
  confirmLabel,
  busy,
  danger = true,
  onConfirm,
  onClose,
  children,
}: {
  title: string;
  confirmLabel: string;
  busy: boolean;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="flex flex-col gap-5">
        <div>{children}</div>
        <footer className="flex flex-wrap justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={danger ? "danger" : "primary"} busy={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </footer>
      </div>
    </Dialog>
  );
}
