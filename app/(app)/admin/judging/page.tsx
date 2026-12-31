"use client";

import { Download } from "lucide-react";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Loaded } from "@/components/ui/load-state";
import { EmptyState, Notice, PageHeader, Panel } from "@/components/ui/panel";
import { downloadCsv } from "@/lib/csv";
import { text } from "@/lib/data";
import { useSaveSettings, useSettings } from "@/modules/event/settings";
import { type Result, useAssignJudges, useResults, withRanks } from "@/modules/judging/api";
import { useStaff } from "@/modules/people/api";

export default function AdminJudgingPage() {
  const results = useResults();
  return (
    <>
      <PageHeader title="Judging">
        Share out the projects, open judging, and watch the results come in.
      </PageHeader>
      <OpenOrClose />
      <Loaded query={results}>
        {(list) => (
          <>
            <Assign results={list} />
            <Results results={list} />
          </>
        )}
      </Loaded>
    </>
  );
}

function OpenOrClose() {
  const settings = useSettings();
  const save = useSaveSettings("Judging updated");
  if (!settings.data) return null;
  const open = settings.data.judging_open;
  return (
    <Notice
      tone={open ? "ok" : "neutral"}
      title={open ? "Judging is open" : "Judging is closed"}
      action={
        <Button
          variant={open ? "secondary" : "primary"}
          busy={save.isPending}
          onClick={() => save.mutate({ exists: true, judging_open: !open })}
        >
          {open ? "Close judging" : "Open judging"}
        </Button>
      }
    >
      {open
        ? "Judges can save and change scores."
        : "Judges can see their projects, but not score."}
    </Notice>
  );
}

function Assign({ results }: { results: Result[] }) {
  const staff = useStaff();
  const assign = useAssignJudges();
  const judges =
    staff.data?.filter((person) => person.role === "judge" && person.user_id).length ?? 0;
  const started = results.some((result) => result.scored > 0);
  if (!results.length || started) return null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    assign.mutate(Number(text(new FormData(event.currentTarget), "judges")));
  }
  return (
    <Panel title="Share out projects">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <TextField
            key={judges}
            label="Judges per project"
            name="judges"
            type="number"
            min={1}
            max={Math.max(1, judges)}
            defaultValue={Math.min(3, Math.max(1, judges))}
            required
          />
        </div>
        <Button type="submit" busy={assign.isPending} disabled={!judges}>
          Share out {results.length} projects
        </Button>
        <p className="basis-full text-muted text-sm">
          {judges} judges have signed in. Do this after submissions close. It is locked once the
          first score is saved.
        </p>
      </form>
    </Panel>
  );
}

function Results({ results }: { results: Result[] }) {
  const ranked = withRanks(results);
  const finished = results.filter((result) => result.judges > 0 && result.scored >= result.judges);
  return (
    <Panel
      title={`Results (${finished.length} of ${results.length} fully scored)`}
      flush
      action={
        results.length > 0 && (
          <Button
            size="small"
            icon={<Download className="size-4" />}
            onClick={() =>
              downloadCsv(
                "judging-results.csv",
                ranked.map((row) => ({
                  Rank: row.rank,
                  Project: row.title,
                  Team: row.team,
                  Track: row.track,
                  Average: row.average,
                  "Judges finished": `${row.scored} of ${row.judges}`,
                })),
              )
            }
          >
            Download
          </Button>
        )
      }
    >
      {ranked.length ? (
        <div className="overflow-x-auto">
          <table className="tabular w-full text-left">
            <thead className="border-line border-b text-muted text-sm">
              <tr>
                <th className="px-4 py-2 font-semibold">Rank</th>
                <th className="px-4 py-2 font-semibold">Project</th>
                <th className="px-4 py-2 text-right font-semibold">Average</th>
                <th className="px-4 py-2 text-right font-semibold">Judges</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ranked.map((row) => (
                <tr key={row.team_id}>
                  <td className="px-4 py-2.5 font-bold text-lg">{row.rank ?? ""}</td>
                  <td className="px-4 py-2.5">
                    <span className="block font-semibold">{row.title}</span>
                    <span className="block text-muted text-sm">
                      {[row.team, row.track].filter(Boolean).join(", ")}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-bold">
                    {row.average ?? "Not scored"}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {row.scored} of {row.judges}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No projects submitted yet">
          They appear here as soon as teams submit them.
        </EmptyState>
      )}
    </Panel>
  );
}
