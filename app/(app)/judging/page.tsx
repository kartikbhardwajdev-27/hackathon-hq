"use client";

import { ExternalLink } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Loaded } from "@/components/ui/load-state";
import { Badge, EmptyState, Notice, PageHeader, Panel } from "@/components/ui/panel";
import { type JudgedTeam, useMyJudging, useSaveScores } from "@/modules/judging/api";

const POINTS = Array.from({ length: 11 }, (_, points) => points);

export default function JudgingPage() {
  const judging = useMyJudging();
  const [scoring, setScoring] = useState<string>();
  return (
    <>
      <PageHeader title="Judging">Score every criterion from 0 to 10.</PageHeader>
      <Loaded query={judging}>
        {({ open, criteria, teams }) => {
          const list = criteria ?? [];
          const isDone = (team: JudgedTeam) => list.every((name) => name in team.scores);
          const current = teams.find((team) => team.team_id === scoring);
          return (
            <>
              {!open && (
                <Notice title="Judging is not open">
                  You can look at the projects now and score them when organisers open judging.
                </Notice>
              )}
              <Panel
                title={`Your projects (${teams.filter(isDone).length} of ${teams.length} scored)`}
                flush
              >
                {teams.length ? (
                  <ul className="divide-y divide-line">
                    {teams.map((team) => (
                      <li
                        key={team.team_id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="break-words font-bold">{team.title}</p>
                          <p className="text-muted text-sm">
                            {[team.team, team.room, team.track].filter(Boolean).join(", ")}
                          </p>
                          <p className="mt-1 flex flex-wrap gap-4 text-sm">
                            <ProjectLink href={team.repo_url}>Code</ProjectLink>
                            {team.demo_url && <ProjectLink href={team.demo_url}>Demo</ProjectLink>}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {isDone(team) && (
                            <Badge tone="ok">
                              {list.reduce((sum, name) => sum + team.scores[name], 0)} of{" "}
                              {list.length * 10}
                            </Badge>
                          )}
                          {open && (
                            <Button
                              variant={isDone(team) ? "secondary" : "primary"}
                              onClick={() => setScoring(team.team_id)}
                            >
                              {isDone(team) ? "Change" : "Score"}
                            </Button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="No projects are assigned to you yet">
                    Organisers assign them after submissions close.
                  </EmptyState>
                )}
              </Panel>
              {current && (
                <ScoreDialog
                  key={current.team_id}
                  team={current}
                  criteria={list}
                  onClose={() => setScoring(undefined)}
                />
              )}
            </>
          );
        }}
      </Loaded>
    </>
  );
}

function ProjectLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex min-h-8 items-center gap-1 font-semibold underline underline-offset-4"
    >
      {children} <ExternalLink className="size-4" aria-hidden />
    </a>
  );
}

function ScoreDialog({
  team,
  criteria,
  onClose,
}: {
  team: JudgedTeam;
  criteria: string[];
  onClose: () => void;
}) {
  const save = useSaveScores();
  const [points, setPoints] = useState<Record<string, number>>(team.scores);
  const complete = criteria.every((name) => name in points);
  const total = criteria.reduce((sum, name) => sum + (points[name] ?? 0), 0);

  function submit(event: FormEvent) {
    event.preventDefault();
    const chosen = Object.fromEntries(criteria.map((name) => [name, points[name]]));
    save.mutate({ team: team.team_id, points: chosen }, { onSuccess: onClose });
  }
  return (
    <Dialog title={`${team.title}, ${team.team}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-6">
        {criteria.map((name) => (
          <PointsPicker
            key={name}
            name={name}
            value={points[name]}
            onChange={(value) => setPoints((current) => ({ ...current, [name]: value }))}
          />
        ))}
        <footer className="flex items-center justify-between gap-3 border-line border-t pt-4">
          <p>
            Total <strong className="figures text-2xl">{total}</strong> of {criteria.length * 10}
          </p>
          <Button type="submit" variant="primary" disabled={!complete} busy={save.isPending}>
            Save scores
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}

function PointsPicker({
  name,
  value,
  onChange,
}: {
  name: string;
  value: number | undefined;
  onChange: (value: number) => void;
}) {
  const group = useId();
  return (
    <fieldset>
      <legend className="mb-2 flex w-full justify-between font-bold">
        {name}
        <span className="tabular text-muted">{value === undefined ? "Not scored" : value}</span>
      </legend>
      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-11">
        {POINTS.map((points) => (
          <label
            key={points}
            className="tabular grid h-11 cursor-pointer place-items-center rounded-control border border-line font-semibold has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-surface has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-marigold"
          >
            <input
              type="radio"
              name={group}
              className="sr-only"
              checked={value === points}
              onChange={() => onChange(points)}
            />
            {points}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
