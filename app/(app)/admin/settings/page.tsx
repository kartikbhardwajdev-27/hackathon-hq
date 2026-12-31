"use client";

import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextArea, TextField } from "@/components/ui/field";
import { Loaded } from "@/components/ui/load-state";
import { PageHeader, Panel } from "@/components/ui/panel";
import { text } from "@/lib/data";
import { fromLocalInput, toLocalInput } from "@/lib/time";
import { type Settings, useSaveSettings, useSettings } from "@/modules/event/settings";

type NumberRule = {
  name: keyof Settings;
  label: string;
  hint: string;
  fallback: number;
  min: number;
  max: number;
};

const REST_RULES: NumberRule[] = [
  {
    name: "first_rest_after_minutes",
    label: "First rest allowed after (minutes)",
    hint: "Counted from the start of the event.",
    fallback: 180,
    min: 0,
    max: 1440,
  },
  {
    name: "max_rest_minutes",
    label: "Longest rest (minutes)",
    hint: "The coordinator is alerted when it is over.",
    fallback: 120,
    min: 15,
    max: 480,
  },
  {
    name: "rest_gap_minutes",
    label: "Gap before the next rest (minutes)",
    hint: "Counted from the end of the last rest.",
    fallback: 180,
    min: 0,
    max: 1440,
  },
  {
    name: "escalate_after_minutes",
    label: "Tell organisers after (minutes)",
    hint: "If an overdue rest is still open.",
    fallback: 15,
    min: 1,
    max: 120,
  },
  {
    name: "min_team_awake",
    label: "Teammates who must stay awake",
    hint: "0 turns this rule off.",
    fallback: 0,
    min: 0,
    max: 10,
  },
  {
    name: "break_limit_minutes",
    label: "Longest break outside (minutes)",
    hint: "Longer breaks show in red.",
    fallback: 30,
    min: 5,
    max: 480,
  },
];

export default function SettingsPage() {
  const settings = useSettings();
  return (
    <>
      <PageHeader title="Settings">
        New rules apply at once. A rest that has already started keeps its original limit.
      </PageHeader>
      <Loaded query={settings}>
        {(saved) => <SettingsForm key={saved ? "saved" : "new"} saved={saved} />}
      </Loaded>
    </>
  );
}

function SettingsForm({ saved }: { saved: Settings | null }) {
  const save = useSaveSettings();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const time = (name: string) => fromLocalInput(text(form, name) ?? "");
    const numbers = Object.fromEntries(
      [...REST_RULES.map((rule) => rule.name), "feed_seconds"].map((name) => [
        name,
        Number(text(form, name)),
      ]),
    );
    save.mutate({
      exists: saved !== null,
      name: text(form, "name") ?? "",
      starts_at: time("starts_at"),
      ends_at: time("ends_at"),
      submissions_close_at: time("submissions_close_at"),
      judging_criteria: (text(form, "judging_criteria") ?? "")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
      ...numbers,
    });
  }

  const at = (value?: string) => (value ? toLocalInput(value) : "");
  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <Panel title="Event">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            wide
            label="Event name"
            name="name"
            defaultValue={saved?.name ?? "CodeZen Hackathon"}
            maxLength={80}
            required
          />
          <TextField
            label="Starts"
            name="starts_at"
            type="datetime-local"
            defaultValue={at(saved?.starts_at)}
            required
          />
          <TextField
            label="Ends"
            name="ends_at"
            type="datetime-local"
            defaultValue={at(saved?.ends_at)}
            required
          />
          <TextField
            label="Submissions close"
            name="submissions_close_at"
            type="datetime-local"
            defaultValue={at(saved?.submissions_close_at)}
            hint="Must be between the start and the end."
            required
          />
        </div>
      </Panel>
      <Panel title="Rest and breaks">
        <div className="grid gap-4 sm:grid-cols-2">
          {REST_RULES.map((rule) => (
            <TextField
              key={rule.name}
              label={rule.label}
              hint={rule.hint}
              name={rule.name}
              type="number"
              min={rule.min}
              max={rule.max}
              defaultValue={Number(saved?.[rule.name] ?? rule.fallback)}
              required
            />
          ))}
        </div>
      </Panel>
      <Panel title="Judging">
        <TextArea
          label="Criteria, one on each line"
          name="judging_criteria"
          rows={5}
          defaultValue={(
            saved?.judging_criteria ?? ["Innovation", "Execution", "Impact", "Presentation"]
          ).join("\n")}
          hint="Each is scored from 0 to 10. Do not change these after judging starts."
          required
        />
      </Panel>
      <Panel title="Phones">
        <TextField
          label="Check for updates every (seconds)"
          name="feed_seconds"
          type="number"
          min={15}
          max={600}
          defaultValue={saved?.feed_seconds ?? 90}
          hint="Raise this during the event if the free Vercel limit is getting close. Every phone slows down within a few minutes."
          required
        />
      </Panel>
      <Button
        type="submit"
        variant="primary"
        size="large"
        className="self-start"
        busy={save.isPending}
      >
        Save settings
      </Button>
    </form>
  );
}
