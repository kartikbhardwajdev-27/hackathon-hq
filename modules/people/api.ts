"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { rpc, useAction } from "@/lib/data";
import type { Role } from "@/modules/session/session";

export type PersonRow = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  college: string | null;
  team: string | null;
  track: string | null;
  room: string | null;
  logged_in: boolean;
  gate: "in" | "out" | null;
};
export type StaffRole = Exclude<Role, "participant">;
export type StaffMember = {
  email: string;
  full_name: string;
  role: StaffRole;
  user_id: string | null; // null until they log in
};

export const STAFF_ROLES: Record<StaffRole, string> = {
  admin: "Admin",
  coordinator: "Coordinator or mentor",
  volunteer: "Volunteer",
  judge: "Judge",
};

export const PAGE_SIZE = 50;

export const usePeople = (search: string, page: number) =>
  useQuery({
    queryKey: ["people", search, page],
    placeholderData: keepPreviousData,
    queryFn: () => rpc<{ total: number; rows: PersonRow[] }>("admin_people", { search, page }),
  });

export const useStaff = () =>
  useQuery({ queryKey: ["staff"], queryFn: () => rpc<StaffMember[]>("list_staff") });

const refresh = ["people", "staff", "overview", "room-plan", "admin-duty"];

export const useSetStaff = () =>
  useAction(
    (input: { staff_name: string; staff_email: string; staff_role: string }) =>
      rpc("set_staff", input),
    { refresh, done: "Staff list saved" },
  );
export const useRemoveStaff = () =>
  useAction((staff_email: string) => rpc("remove_staff", { staff_email }), {
    refresh,
    done: "Removed from staff",
  });

export type ImportRow = {
  full_name: string;
  email: string;
  phone: string;
  college: string;
  team: string;
  track: string;
};
export type ImportResult = {
  added: number;
  updated: number;
  errors: { line: number; email: string | null; reason: string }[];
};

const IMPORT_BATCH = 500;

/** Sends people in batches. Line numbers in errors refer to the whole list. */
export async function importPeople(
  people: ImportRow[],
  onProgress: (done: number) => void,
): Promise<ImportResult> {
  const total: ImportResult = { added: 0, updated: 0, errors: [] };
  for (let start = 0; start < people.length; start += IMPORT_BATCH) {
    const batch = people.slice(start, start + IMPORT_BATCH);
    const result = await rpc<ImportResult>("import_participants", { people: batch });
    total.added += result.added;
    total.updated += result.updated;
    total.errors.push(...result.errors.map((error) => ({ ...error, line: error.line + start })));
    onProgress(start + batch.length);
  }
  return total;
}

export const useImportPeople = (onProgress: (done: number) => void) =>
  useAction((people: ImportRow[]) => importPeople(people, onProgress), {
    refresh,
    done: (result) => `${result.added} added, ${result.updated} updated`,
  });

const COLUMN_NAMES: Record<keyof ImportRow, string[]> = {
  full_name: ["fullname", "name", "participantname", "studentname"],
  email: ["email", "emailaddress", "emailid", "gmail"],
  phone: ["phone", "phonenumber", "mobile", "mobilenumber", "contact", "contactnumber"],
  college: ["college", "collegename", "university", "institute", "institution"],
  team: ["team", "teamname"],
  track: ["track", "theme", "domain"],
};

/** Matches the columns of a registration sheet to ours, whatever order they are in. */
export function toImportRows(rows: Record<string, string>[]): ImportRow[] {
  const headers = Object.keys(rows[0] ?? {});
  const columns = Object.entries(COLUMN_NAMES).map(
    ([field, names]) => [field, names.find((name) => headers.includes(name))] as const,
  );
  return rows.map(
    (row) =>
      Object.fromEntries(
        columns.map(([field, header]) => [field, header ? (row[header] ?? "") : ""]),
      ) as ImportRow,
  );
}
