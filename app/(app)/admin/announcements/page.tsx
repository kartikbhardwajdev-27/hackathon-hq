"use client";

import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { TextArea, TextField } from "@/components/ui/field";
import { Loaded } from "@/components/ui/load-state";
import { EmptyState, PageHeader, Panel } from "@/components/ui/panel";
import { text, useDeleteRow, useSaveRow } from "@/lib/data";
import { unwrap } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import { formatDayTime } from "@/lib/time";
import type { Announcement } from "@/modules/event/feed";

const KEYS = ["announcements", "feed"];

export default function AnnouncementsPage() {
  const [deleting, setDeleting] = useState<Announcement>();
  const publish = useSaveRow("announcements", { refresh: KEYS, done: "Announcement published" });
  const remove = useDeleteRow("announcements", { refresh: KEYS, done: "Announcement deleted" });
  const announcements = useQuery({
    queryKey: ["announcements"],
    queryFn: async () =>
      (unwrap(
        await supabase()
          .from("announcements")
          .select("id, title, body, created_at")
          .order("created_at", { ascending: false })
          .limit(100),
      ) ?? []) as Announcement[],
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    publish.mutate(
      { title: text(values, "title"), body: text(values, "body") },
      { onSuccess: () => form.reset() },
    );
  }
  return (
    <>
      <PageHeader title="Announcements">
        Everyone sees these on the Now screen, within about 2 minutes. Anyone with the link to the
        app can read them, so do not include names or phone numbers.
      </PageHeader>
      <Panel title="New announcement">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <TextField
            label="Title"
            name="title"
            maxLength={120}
            placeholder="Dinner is ready"
            required
          />
          <TextArea
            label="Message"
            name="body"
            maxLength={1000}
            placeholder="Block C, ground floor, until 9:30 pm. Bring your pass."
            required
          />
          <Button type="submit" variant="primary" className="self-start" busy={publish.isPending}>
            Publish announcement
          </Button>
        </form>
      </Panel>
      <Loaded query={announcements}>
        {(list) => (
          <Panel title="Published" flush>
            {list.length ? (
              <ul className="divide-y divide-line">
                {list.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-4 px-4 py-3">
                    <div className="min-w-0">
                      <p className="font-bold">{item.title}</p>
                      <p className="whitespace-pre-line break-words">{item.body}</p>
                      <p className="text-muted text-sm">{formatDayTime(item.created_at)}</p>
                    </div>
                    <Button
                      size="small"
                      aria-label={`Delete ${item.title}`}
                      onClick={() => setDeleting(item)}
                    >
                      Delete
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Nothing published yet" />
            )}
          </Panel>
        )}
      </Loaded>
      {deleting && (
        <ConfirmDialog
          title="Delete this announcement?"
          confirmLabel="Delete announcement"
          busy={remove.isPending}
          onClose={() => setDeleting(undefined)}
          onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(undefined) })}
        >
          <p>“{deleting.title}” disappears from every phone within about 2 minutes.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
