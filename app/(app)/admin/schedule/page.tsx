"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/field";
import { Loaded } from "@/components/ui/load-state";
import { EmptyState, PageHeader, Panel } from "@/components/ui/panel";
import { text, useAction, useDeleteRow, useSaveRow } from "@/lib/data";
import { unwrap } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import { fromLocalInput, HOUR, toLocalInput, useNow } from "@/lib/time";
import type { ScheduleItem, ScheduleKind } from "@/modules/event/feed";
import { KIND_LABEL, ScheduleList } from "@/modules/event/schedule-list";
import { type Settings, useSchedule, useSettings } from "@/modules/event/settings";
import { scheduleTemplate } from "@/modules/event/template";

const KEYS = ["schedule", "feed"];

export default function SchedulePage() {
  const settings = useSettings();
  const schedule = useSchedule();
  const now = useNow();
  const [editing, setEditing] = useState<ScheduleItem | "new">();
  const useTemplate = useAction(
    async (event: Settings) => {
      unwrap(await supabase().from("schedule_items").insert(scheduleTemplate(event)));
    },
    { refresh: KEYS, done: "Schedule added. Change any item to fit your plan." },
  );

  const event = settings.data;
  return (
    <>
      <PageHeader
        title="Schedule"
        action={
          event && (
            <Button variant="primary" onClick={() => setEditing("new")}>
              Add item
            </Button>
          )
        }
      >
        Changes reach phones within about 2 minutes.
      </PageHeader>
      <Loaded query={settings}>
        {() => (
          <Loaded query={schedule}>
            {(items) => (
              <Panel flush>
                {!event ? (
                  <EmptyState
                    title="Set the event times first"
                    action={
                      <Link
                        prefetch={false}
                        href="/admin/settings"
                        className={buttonClass("primary")}
                      >
                        Open settings
                      </Link>
                    }
                  />
                ) : items.length ? (
                  <ScheduleList items={items} now={now} onSelect={setEditing} />
                ) : (
                  <EmptyState
                    title="The schedule is empty"
                    action={
                      <Button
                        busy={useTemplate.isPending}
                        onClick={() => useTemplate.mutate(event)}
                      >
                        Start with a standard plan
                      </Button>
                    }
                  >
                    The standard plan has ceremonies, hacking rounds, meals and judging, fitted to
                    your event times. You can change every item.
                  </EmptyState>
                )}
              </Panel>
            )}
          </Loaded>
        )}
      </Loaded>
      {editing && event && (
        <ItemDialog
          item={editing === "new" ? undefined : editing}
          defaultStart={schedule.data?.at(-1)?.ends_at ?? event.starts_at}
          onClose={() => setEditing(undefined)}
        />
      )}
    </>
  );
}

function ItemDialog({
  item,
  defaultStart,
  onClose,
}: {
  item?: ScheduleItem;
  defaultStart: string;
  onClose: () => void;
}) {
  const save = useSaveRow("schedule_items", { refresh: KEYS, done: "Schedule saved" });
  const remove = useDeleteRow("schedule_items", { refresh: KEYS, done: "Item deleted" });
  return (
    <FormDialog
      title={item ? `Edit ${item.title}` : "Add to schedule"}
      submitLabel="Save"
      busy={save.isPending || remove.isPending}
      onClose={onClose}
      onDelete={item && (() => remove.mutate(item.id, { onSuccess: onClose }))}
      onSubmit={(form) =>
        save.mutate(
          {
            id: item?.id,
            title: text(form, "title"),
            kind: text(form, "kind"),
            location: text(form, "location"),
            starts_at: fromLocalInput(text(form, "starts_at") ?? ""),
            ends_at: fromLocalInput(text(form, "ends_at") ?? ""),
          },
          { onSuccess: onClose },
        )
      }
    >
      <TextField
        wide
        label="Title"
        name="title"
        defaultValue={item?.title}
        maxLength={120}
        required
      />
      <SelectField label="Kind" name="kind" defaultValue={item?.kind ?? "hacking"}>
        {(Object.keys(KIND_LABEL) as ScheduleKind[]).map((kind) => (
          <option key={kind} value={kind}>
            {KIND_LABEL[kind]}
          </option>
        ))}
      </SelectField>
      <TextField
        label="Place (optional)"
        name="location"
        defaultValue={item?.location ?? ""}
        maxLength={120}
      />
      <TextField
        label="Starts"
        name="starts_at"
        type="datetime-local"
        defaultValue={toLocalInput(item?.starts_at ?? defaultStart)}
        required
      />
      <TextField
        label="Ends"
        name="ends_at"
        type="datetime-local"
        defaultValue={toLocalInput(item?.ends_at ?? Date.parse(defaultStart) + HOUR)}
        required
      />
    </FormDialog>
  );
}
