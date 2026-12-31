"use client";

import { useQuery } from "@tanstack/react-query";
import { Camera as CameraIcon, CloudUpload, Search } from "lucide-react";
import { type FormEvent, useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Segmented, SelectField, TextField } from "@/components/ui/field";
import { Loaded } from "@/components/ui/load-state";
import { Badge, EmptyState, Notice, PageHeader, Panel } from "@/components/ui/panel";
import { useWakeLock } from "@/lib/alarm";
import { rpc, text } from "@/lib/data";
import { plural } from "@/lib/plural";
import { HOUR, MINUTE, useNow } from "@/lib/time";
import { Camera } from "@/modules/attendance/camera";
import { type Checkpoint, useCheckpoints } from "@/modules/attendance/checkpoints";
import { clearRejectedScans, type Direction } from "@/modules/attendance/scan-queue";
import { type Outcome, useScanner } from "@/modules/attendance/use-scanner";
import { useMyDuty } from "@/modules/duty/api";
import { useProfile } from "@/modules/session/session";

export default function ScanPage() {
  const profile = useProfile();
  return profile.role === "admin" ? <AdminScan /> : <VolunteerScan />;
}

function AdminScan() {
  const checkpoints = useCheckpoints();
  return (
    <>
      <PageHeader title="Scan" />
      <Loaded query={checkpoints}>
        {(list) =>
          list.length ? (
            <Scanner checkpoints={list} />
          ) : (
            <Panel flush>
              <EmptyState title="There are no checkpoints yet">
                Add a gate or a meal on the Duty screen first.
              </EmptyState>
            </Panel>
          )
        }
      </Loaded>
    </>
  );
}

function VolunteerScan() {
  const duty = useMyDuty();
  const now = useNow();
  return (
    <>
      <PageHeader title="Scan" />
      <Loaded query={duty}>
        {({ shifts }) => {
          // The same window that the database accepts.
          const current = shifts.filter(
            (shift) =>
              shift.mine &&
              shift.checkpoint_id &&
              now >= Date.parse(shift.starts_at) - 15 * MINUTE &&
              now <= Date.parse(shift.ends_at) + HOUR,
          );
          const checkpoints = new Map(
            current.map((shift) => [
              shift.checkpoint_id,
              {
                id: shift.checkpoint_id,
                name: shift.post,
                kind: shift.checkpoint_kind,
              } as Checkpoint,
            ]),
          );
          return checkpoints.size ? (
            <Scanner checkpoints={[...checkpoints.values()]} />
          ) : (
            <Panel flush>
              <EmptyState title="You have no checkpoint right now">
                Scanning opens 15 minutes before your shift starts. Your shifts are on the Duty
                screen.
              </EmptyState>
            </Panel>
          );
        }}
      </Loaded>
    </>
  );
}

function Scanner({ checkpoints }: { checkpoints: Checkpoint[] }) {
  const profile = useProfile();
  const scanner = useScanner(profile.id);
  const [checkpointId, setCheckpointId] = useState(checkpoints[0].id);
  const [direction, setDirection] = useState<Direction>("in");
  const [cameraOn, setCameraOn] = useState(false);
  const checkpoint = checkpoints.find((item) => item.id === checkpointId) ?? checkpoints[0];
  useWakeLock(cameraOn);

  const { scanCode } = scanner;
  const onCode = useCallback(
    (code: string) => void scanCode(code, checkpoint, direction),
    [scanCode, checkpoint, direction],
  );

  return (
    <>
      {checkpoints.length > 1 ? (
        <SelectField
          label="Checkpoint"
          value={checkpoint.id}
          onChange={(event) => setCheckpointId(event.target.value)}
        >
          {checkpoints.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </SelectField>
      ) : (
        <p>
          Checkpoint: <strong>{checkpoint.name}</strong>
        </p>
      )}
      {checkpoint.kind === "gate" && (
        <Segmented
          label="Direction"
          value={direction}
          onChange={setDirection}
          options={[
            { value: "in", label: "Going in" },
            { value: "out", label: "Going out" },
          ]}
        />
      )}
      <Result outcome={scanner.outcome} />
      {cameraOn ? (
        <Camera onCode={onCode} />
      ) : (
        <Button
          variant="primary"
          size="large"
          icon={<CameraIcon className="size-6" />}
          onClick={() => setCameraOn(true)}
        >
          Start scanning
        </Button>
      )}
      <Pending
        waiting={scanner.waiting}
        rejected={scanner.rejected}
        onCleared={scanner.refreshCounts}
      />
      <FindByName onPick={(id) => scanner.record(id, checkpoint, direction)} />
    </>
  );
}

const RESULT_COLOUR: Record<Outcome["tone"], string> = {
  ok: "bg-ok text-surface",
  out: "bg-marigold text-[#172038]",
  late: "bg-late text-surface",
  neutral: "bg-board text-on-board",
};

/** Large and coloured, so it can be read at arm's length in a moving queue. */
function Result({ outcome }: { outcome?: Outcome }) {
  return (
    <div role="status" aria-live="assertive" className="empty:-mt-5">
      {outcome && (
        <div className={`rounded-panel px-5 py-4 ${RESULT_COLOUR[outcome.tone]}`}>
          <p className="font-extrabold text-2xl leading-tight">{outcome.title}</p>
          <p className="text-lg">{outcome.detail}</p>
        </div>
      )}
    </div>
  );
}

function Pending({
  waiting,
  rejected,
  onCleared,
}: {
  waiting: number;
  rejected: number;
  onCleared: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <p className="flex items-center gap-2 text-muted">
        <CloudUpload className="size-5" aria-hidden />
        {waiting ? `${plural(waiting, "scan")} waiting to be sent` : "Every scan is sent"}
      </p>
      {rejected > 0 && (
        <Notice
          tone="out"
          title={`${plural(rejected, "scan was", "scans were")} not accepted`}
          action={
            <Button size="small" onClick={() => setAsking(true)}>
              Clear
            </Button>
          }
        >
          They were made outside your duty, or the person is not registered. Tell an organiser.
        </Notice>
      )}
      {asking && (
        <ConfirmDialog
          title="Clear these scans?"
          confirmLabel="Clear scans"
          busy={false}
          onClose={() => setAsking(false)}
          onConfirm={async () => {
            await clearRejectedScans();
            await onCleared();
            setAsking(false);
          }}
        >
          <p>They are removed from this phone and cannot be recovered.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

type Found = { id: string; full_name: string; team: string | null; college: string | null };

function FindByName({ onPick }: { onPick: (id: string) => Promise<void> }) {
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState<string>();
  const people = useQuery({
    queryKey: ["find-participant", search],
    enabled: search.length >= 3,
    queryFn: () => rpc<Found[]>("find_participant", { search }),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(text(new FormData(event.currentTarget), "search") ?? "");
  }
  return (
    <Panel title="No phone or pass?">
      <form onSubmit={submit} className="flex items-end gap-2">
        <div className="flex-1">
          <TextField label="Find by name" name="search" minLength={3} required autoComplete="off" />
        </div>
        <Button type="submit" icon={<Search className="size-4" />} busy={people.isFetching}>
          Find
        </Button>
      </form>
      {search && (
        <div className="mt-4">
          <Loaded query={people}>
            {(found) =>
              found.length ? (
                <ul className="divide-y divide-line border-line border-y">
                  {found.map((person) => (
                    <li key={person.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="font-semibold">{person.full_name}</p>
                        <p className="text-muted text-sm">
                          {[person.team, person.college].filter(Boolean).join(", ")}
                        </p>
                      </div>
                      <Button
                        size="small"
                        busy={saving === person.id}
                        onClick={async () => {
                          setSaving(person.id);
                          await onPick(person.id);
                          setSaving(undefined);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                      >
                        Record
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  <Badge tone="out">No match</Badge> Check the spelling, or send them to the
                  registration desk.
                </p>
              )
            }
          </Loaded>
        </div>
      )}
      <p className="mt-3 text-muted text-sm">Ask for a college ID before recording by name.</p>
    </Panel>
  );
}
