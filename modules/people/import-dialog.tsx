"use client";

import { type ChangeEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/panel";
import { readCsv } from "@/lib/csv";
import { plural } from "@/lib/plural";
import { type ImportResult, type ImportRow, toImportRows, useImportPeople } from "./api";

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<ImportRow[]>();
  const [problem, setProblem] = useState<string>();
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ImportResult>();
  const importPeople = useImportPeople(setProgress);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setRows(undefined);
    setProblem(undefined);
    if (!file) return;
    const people = toImportRows(readCsv(await file.text()));
    if (!people.length) setProblem("This file has no rows.");
    else if (!people.some((row) => row.full_name) || !people.some((row) => row.email)) {
      setProblem("This file needs a Name column and an Email column.");
    } else setRows(people);
  }

  if (result) {
    return (
      <Dialog title="Import finished" onClose={onClose}>
        <div className="flex flex-col gap-4">
          <p>
            {plural(result.added, "person", "people")} added and {result.updated} updated.
          </p>
          {result.errors.length > 0 && (
            <Notice
              tone="out"
              title={`${plural(result.errors.length, "row was", "rows were")} skipped`}
            >
              <p>
                Fix them in the sheet and import it again. People already added are only updated.
              </p>
              <ul className="mt-2 max-h-60 overflow-auto">
                {result.errors.map((error) => (
                  <li key={error.line} className="tabular">
                    {/* The first row of the sheet holds the column names. */}
                    Row {error.line + 1}: {error.reason}
                    {error.email && ` (${error.email})`}
                  </li>
                ))}
              </ul>
            </Notice>
          )}
          <Button variant="primary" className="self-end" onClick={onClose}>
            Done
          </Button>
        </div>
      </Dialog>
    );
  }

  const teams = new Set(rows?.map((row) => row.team.toLowerCase()).filter(Boolean)).size;
  return (
    <Dialog title="Import participants" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p>
          Choose the registration sheet, saved as CSV. It needs the columns <strong>Name</strong>{" "}
          and <strong>Email</strong>. <strong>Team</strong>, <strong>Phone</strong>,{" "}
          <strong>College</strong> and <strong>Track</strong> are optional.
        </p>
        <p className="text-muted text-sm">
          The email must be the Google account the person will sign in with. Importing the same
          sheet again updates people instead of adding them twice.
        </p>
        <input
          type="file"
          accept=".csv,text/csv"
          aria-label="Registration sheet"
          onChange={choose}
          className="w-full rounded-control border border-line p-2 file:mr-3 file:min-h-9 file:rounded-control file:border-0 file:bg-sunk file:px-3 file:font-semibold file:text-ink"
        />
        {problem && <Notice tone="late" title={problem} />}
        {rows && (
          <Notice
            tone="ok"
            title={`${plural(rows.length, "person", "people")} in ${plural(teams, "team")} found`}
          >
            First row: {rows[0].full_name}, {rows[0].email}
            {rows[0].team && `, team ${rows[0].team}`}
          </Notice>
        )}
        <footer className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!rows}
            busy={importPeople.isPending}
            onClick={() => rows && importPeople.mutate(rows, { onSuccess: setResult })}
          >
            {importPeople.isPending
              ? `Importing, ${progress} of ${rows?.length}`
              : "Import participants"}
          </Button>
        </footer>
      </div>
    </Dialog>
  );
}
