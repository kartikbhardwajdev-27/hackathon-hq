"use client";

import { ExternalLink } from "lucide-react";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { EmptyState, Notice, PageHeader, Panel } from "@/components/ui/panel";
import { text } from "@/lib/data";
import { formatDayTime, formatDuration, useNow } from "@/lib/time";
import { showToast } from "@/lib/toast";
import { useFeed } from "@/modules/event/feed";
import { type Home, useSaveSubmission } from "@/modules/participant/home";
import { Registered } from "@/modules/participant/registered";

export default function TeamPage() {
  return <Registered>{(home) => <TeamView home={home} />}</Registered>;
}

function TeamView({ home }: { home: Home }) {
  const { team, room } = home;
  if (!team) {
    return (
      <Panel flush>
        <EmptyState title="You are not in a team yet">
          Go to the registration desk to join or create a team.
        </EmptyState>
      </Panel>
    );
  }
  return (
    <>
      <PageHeader title={team.name}>{team.track ?? undefined}</PageHeader>
      <Panel title="Room">
        {room ? (
          <p>
            <strong className="text-xl">{room.name}</strong>
            {room.building && `, ${room.building}`}
          </p>
        ) : (
          <p>Your room is not allotted yet. It will appear here.</p>
        )}
      </Panel>
      <Panel title={`Members (${team.members.length})`} flush>
        <ul className="divide-y divide-line">
          {team.members.map((name, index) => (
            // Two members can share a name, so the position is part of the key.
            <li key={`${name}-${index}`} className="px-4 py-3 font-medium">
              {name}
            </li>
          ))}
        </ul>
      </Panel>
      <Submission home={home} teamId={team.id} />
    </>
  );
}

function Submission({ home, teamId }: { home: Home; teamId: string }) {
  const { data: feed } = useFeed();
  const now = useNow();
  const save = useSaveSubmission(teamId);
  const event = feed?.event;
  const saved = home.submission;
  const closesAt = event ? Date.parse(event.submissions_close_at) : 0;
  const open = Boolean(event && now >= Date.parse(event.starts_at) && now <= closesAt);

  function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    const form = new FormData(formEvent.currentTarget);
    save.mutate(
      {
        title: text(form, "title") ?? "",
        repo_url: text(form, "repo_url") ?? "",
        demo_url: text(form, "demo_url"),
      },
      { onSuccess: () => showToast("Project saved") },
    );
  }

  return (
    <Panel title="Project submission">
      <div className="flex flex-col gap-4">
        {event && now > 0 && (
          <Notice
            tone={open ? (closesAt - now < 3_600_000 ? "late" : "neutral") : "neutral"}
            title={
              open
                ? `Closes in ${formatDuration(closesAt - now)}`
                : now < Date.parse(event.starts_at)
                  ? "Opens when the hackathon starts"
                  : "Submissions are closed"
            }
          >
            {open && `${formatDayTime(closesAt)}. You can change it until then.`}
          </Notice>
        )}
        {open ? (
          <form
            key={saved?.updated_at ?? "new"}
            onSubmit={submit}
            className="grid gap-4 sm:grid-cols-2"
          >
            <TextField
              wide
              label="Project name"
              name="title"
              maxLength={120}
              defaultValue={saved?.title}
              required
            />
            <TextField
              label="Code link"
              name="repo_url"
              type="url"
              pattern="https://.*"
              placeholder="https://github.com/team/project"
              maxLength={500}
              defaultValue={saved?.repo_url}
              hint="Must start with https://"
              required
            />
            <TextField
              label="Demo link (optional)"
              name="demo_url"
              type="url"
              pattern="https://.*"
              placeholder="https://"
              maxLength={500}
              defaultValue={saved?.demo_url ?? ""}
            />
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
              <Button type="submit" variant="primary" busy={save.isPending}>
                {saved ? "Save changes" : "Submit project"}
              </Button>
              {saved && (
                <p className="text-muted text-sm">Last saved {formatDayTime(saved.updated_at)}</p>
              )}
            </div>
          </form>
        ) : (
          saved && (
            <p>
              <strong>{saved.title}</strong>{" "}
              <a
                href={saved.repo_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 underline"
              >
                Open code <ExternalLink className="size-4" aria-hidden />
              </a>
            </p>
          )
        )}
      </div>
    </Panel>
  );
}
