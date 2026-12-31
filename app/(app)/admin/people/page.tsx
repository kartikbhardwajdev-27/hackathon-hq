"use client";

import { Download, Printer, Search, Upload } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/dialog";
import { Segmented, TextField } from "@/components/ui/field";
import { Loaded } from "@/components/ui/load-state";
import { Badge, EmptyState, PageHeader, Panel } from "@/components/ui/panel";
import { downloadCsv } from "@/lib/csv";
import { rpc, text, useAction, useDeleteRow } from "@/lib/data";
import { plural } from "@/lib/plural";
import { formatDayTime } from "@/lib/time";
import { importPeople, PAGE_SIZE, type PersonRow, usePeople } from "@/modules/people/api";
import { ImportDialog } from "@/modules/people/import-dialog";
import { StaffPanel } from "@/modules/people/staff-panel";

type AttendanceRow = {
  full_name: string;
  email: string;
  phone: string | null;
  college: string | null;
  team: string | null;
  room: string | null;
  first_entry: string | null;
  last_exit: string | null;
  meals: number;
  rest_minutes: number;
  submitted: boolean;
};

const useDownloadAttendance = () =>
  useAction(
    async () => {
      const rows = await rpc<AttendanceRow[]>("admin_attendance");
      downloadCsv(
        "attendance.csv",
        rows.map((row) => ({
          Name: row.full_name,
          Email: row.email,
          Phone: row.phone,
          College: row.college,
          Team: row.team,
          Room: row.room,
          "First entry": row.first_entry && formatDayTime(row.first_entry),
          "Last exit": row.last_exit && formatDayTime(row.last_exit),
          Meals: row.meals,
          "Rest (minutes)": row.rest_minutes,
          "Project submitted": row.submitted ? "Yes" : "No",
        })),
      );
    },
    { refresh: [], done: "Attendance downloaded" },
  );

export default function PeoplePage() {
  const [view, setView] = useState<"participants" | "staff">("participants");
  const [importing, setImporting] = useState(false);
  const download = useDownloadAttendance();
  return (
    <>
      <PageHeader
        title="People"
        action={
          view === "participants" && (
            <>
              <Link prefetch={false} href="/admin/people/badges" className={buttonClass()}>
                <Printer className="size-4" aria-hidden /> Print badges
              </Link>
              <Button
                icon={<Download className="size-4" />}
                busy={download.isPending}
                onClick={() => download.mutate()}
              >
                Attendance
              </Button>
              <Button
                variant="primary"
                icon={<Upload className="size-4" />}
                onClick={() => setImporting(true)}
              >
                Import
              </Button>
            </>
          )
        }
      />
      <Segmented
        label="List"
        value={view}
        onChange={setView}
        options={[
          { value: "participants", label: "Participants" },
          { value: "staff", label: "Staff" },
        ]}
      />
      {view === "participants" ? (
        <Participants onImport={() => setImporting(true)} />
      ) : (
        <StaffPanel />
      )}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </>
  );
}

function Participants({ onImport }: { onImport: () => void }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<PersonRow | "new">();
  const people = usePeople(search, page);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(text(new FormData(event.currentTarget), "search") ?? "");
    setPage(0);
  }
  return (
    <>
      <form onSubmit={submit} className="flex items-end gap-2">
        <div className="flex-1">
          <TextField label="Search by name, email, team or phone" name="search" type="search" />
        </div>
        <Button type="submit" icon={<Search className="size-4" />} busy={people.isFetching}>
          Search
        </Button>
      </form>
      <Loaded query={people}>
        {({ total, rows }) => (
          <Panel
            title={plural(total, "person", "people")}
            flush
            action={
              <Button size="small" onClick={() => setEditing("new")}>
                Add one person
              </Button>
            }
          >
            {rows.length ? (
              <PeopleTable rows={rows} onSelect={setEditing} />
            ) : search ? (
              <EmptyState title="No match">Try part of a name, or a phone number.</EmptyState>
            ) : (
              <EmptyState
                title="No participants yet"
                action={
                  <Button variant="primary" onClick={onImport}>
                    Import participants
                  </Button>
                }
              >
                Import the registration sheet to create people and teams together.
              </EmptyState>
            )}
            {total > PAGE_SIZE && (
              <footer className="flex items-center justify-between border-line border-t px-4 py-3">
                <Button size="small" disabled={page === 0} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                <span className="tabular text-muted text-sm">
                  {page * PAGE_SIZE + 1} to {page * PAGE_SIZE + rows.length} of {total}
                </span>
                <Button
                  size="small"
                  disabled={(page + 1) * PAGE_SIZE >= total}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </Button>
              </footer>
            )}
          </Panel>
        )}
      </Loaded>
      {editing && (
        <PersonDialog
          person={editing === "new" ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </>
  );
}

function PeopleTable({
  rows,
  onSelect,
}: {
  rows: PersonRow[];
  onSelect: (row: PersonRow) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead className="border-line border-b text-muted text-sm">
          <tr>
            <th className="px-4 py-2 font-semibold">Name</th>
            <th className="hidden px-4 py-2 font-semibold sm:table-cell">Team</th>
            <th className="hidden px-4 py-2 font-semibold md:table-cell">Room</th>
            <th className="px-4 py-2 font-semibold">Status</th>
            <th className="px-4 py-2">
              <span className="sr-only">Edit</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="px-4 py-2.5">
                <span className="block font-semibold">{row.full_name}</span>
                <span className="block break-all text-muted text-sm">{row.email}</span>
                <span className="block text-sm sm:hidden">{row.team ?? "No team"}</span>
              </td>
              <td className="hidden px-4 py-2.5 sm:table-cell">{row.team ?? "No team"}</td>
              <td className="hidden px-4 py-2.5 md:table-cell">{row.room ?? "Not allotted"}</td>
              <td className="px-4 py-2.5">
                {row.gate === "in" ? (
                  <Badge tone="ok">Inside</Badge>
                ) : row.gate === "out" ? (
                  <Badge tone="out">Outside</Badge>
                ) : (
                  <Badge>{row.logged_in ? "Signed in" : "Not arrived"}</Badge>
                )}
              </td>
              <td className="px-4 py-2.5 text-right">
                <Button
                  size="small"
                  aria-label={`Edit ${row.full_name}`}
                  onClick={() => onSelect(row)}
                >
                  Edit
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const PEOPLE_KEYS = ["people", "overview", "room-plan"];

function PersonDialog({ person, onClose }: { person?: PersonRow; onClose: () => void }) {
  const remove = useDeleteRow("participants", {
    refresh: PEOPLE_KEYS,
    done: "Participant deleted",
  });
  const [confirming, setConfirming] = useState(false);
  // The import does the same work for one person as for 1500: it finds or creates the team.
  const save = useAction(
    async (form: FormData) => {
      const result = await importPeople(
        [
          {
            full_name: text(form, "full_name") ?? "",
            email: person?.email ?? text(form, "email") ?? "",
            phone: text(form, "phone") ?? "",
            college: text(form, "college") ?? "",
            team: text(form, "team") ?? "",
            track: text(form, "track") ?? "",
          },
        ],
        () => {},
      );
      if (result.errors[0]) throw new Error(result.errors[0].reason);
    },
    { refresh: PEOPLE_KEYS, done: "Participant saved" },
  );
  if (confirming && person) {
    return (
      <FormDialog
        title={`Delete ${person.full_name}?`}
        submitLabel="Delete participant"
        busy={remove.isPending}
        onClose={() => setConfirming(false)}
        onSubmit={() => remove.mutate(person.id, { onSuccess: onClose })}
      >
        <p className="sm:col-span-2">
          Their attendance and rest records are deleted too. This cannot be undone.
        </p>
      </FormDialog>
    );
  }
  return (
    <FormDialog
      title={person ? `Edit ${person.full_name}` : "Add a participant"}
      submitLabel="Save"
      busy={save.isPending}
      onClose={onClose}
      onDelete={person && (() => setConfirming(true))}
      onSubmit={(form) => save.mutate(form, { onSuccess: onClose })}
    >
      <TextField
        label="Name"
        name="full_name"
        defaultValue={person?.full_name}
        maxLength={120}
        required
      />
      <TextField
        label="Phone"
        name="phone"
        type="tel"
        defaultValue={person?.phone ?? ""}
        maxLength={30}
      />
      <TextField
        wide
        label="Google account email"
        name="email"
        type="email"
        defaultValue={person?.email}
        disabled={Boolean(person)}
        required
      />
      <TextField
        label="Team"
        name="team"
        defaultValue={person?.team ?? ""}
        maxLength={80}
        hint="A new name creates a new team."
      />
      <TextField label="Track" name="track" defaultValue={person?.track ?? ""} maxLength={80} />
      <TextField
        wide
        label="College"
        name="college"
        defaultValue={person?.college ?? ""}
        maxLength={160}
      />
    </FormDialog>
  );
}
