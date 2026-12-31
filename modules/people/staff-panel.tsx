"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/field";
import { Loaded } from "@/components/ui/load-state";
import { Badge, Panel } from "@/components/ui/panel";
import { text } from "@/lib/data";
import {
  STAFF_ROLES,
  type StaffMember,
  type StaffRole,
  useRemoveStaff,
  useSetStaff,
  useStaff,
} from "./api";

export function StaffPanel() {
  const staff = useStaff();
  const [editing, setEditing] = useState<StaffMember | "new">();
  return (
    <Loaded query={staff}>
      {(members) => (
        <>
          {(Object.keys(STAFF_ROLES) as StaffRole[]).map((role) => {
            const list = members.filter((member) => member.role === role);
            if (!list.length) return null;
            return (
              <Panel key={role} title={`${STAFF_ROLES[role]} (${list.length})`} flush>
                <ul className="divide-y divide-line">
                  {list.map((member) => (
                    <li
                      key={member.email}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold">{member.full_name}</p>
                        <p className="break-all text-muted text-sm">{member.email}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {!member.user_id && <Badge tone="out">Not signed in yet</Badge>}
                        <Button size="small" onClick={() => setEditing(member)}>
                          Edit
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </Panel>
            );
          })}
          <Button variant="primary" className="self-start" onClick={() => setEditing("new")}>
            Add staff
          </Button>
          {editing && (
            <StaffDialog
              member={editing === "new" ? undefined : editing}
              onClose={() => setEditing(undefined)}
            />
          )}
        </>
      )}
    </Loaded>
  );
}

function StaffDialog({ member, onClose }: { member?: StaffMember; onClose: () => void }) {
  const save = useSetStaff();
  const remove = useRemoveStaff();
  return (
    <FormDialog
      title={member ? `Edit ${member.full_name}` : "Add staff"}
      submitLabel="Save"
      busy={save.isPending || remove.isPending}
      onClose={onClose}
      onDelete={member && (() => remove.mutate(member.email, { onSuccess: onClose }))}
      onSubmit={(form) =>
        save.mutate(
          {
            staff_name: text(form, "name") ?? "",
            staff_email: member?.email ?? text(form, "email") ?? "",
            staff_role: text(form, "role") ?? "",
          },
          { onSuccess: onClose },
        )
      }
    >
      <TextField
        label="Name"
        name="name"
        defaultValue={member?.full_name}
        maxLength={120}
        required
      />
      <SelectField label="Role" name="role" defaultValue={member?.role ?? "coordinator"}>
        {Object.entries(STAFF_ROLES).map(([role, label]) => (
          <option key={role} value={role}>
            {label}
          </option>
        ))}
      </SelectField>
      <TextField
        wide
        label="Google account email"
        name="email"
        type="email"
        defaultValue={member?.email}
        disabled={Boolean(member)}
        hint="They get this role when they sign in with this account."
        required
      />
    </FormDialog>
  );
}
