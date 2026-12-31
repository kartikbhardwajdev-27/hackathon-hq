"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { cx } from "@/components/ui/cx";
import { Panel } from "@/components/ui/panel";
import { useAdminDuty } from "@/modules/duty/api";
import type { Overview } from "@/modules/rooms/api";
import { useSchedule, useSettings } from "./settings";

/** The order in which organisers prepare the event. It disappears when all is ready. */
export function SetupChecklist({ overview }: { overview?: Overview }) {
  const settings = useSettings();
  const schedule = useSchedule();
  const duty = useAdminDuty();
  if (!overview || settings.data === undefined || !schedule.data || !duty.data) return null;

  const allotted = overview.rooms.some((room) => room.allotted > 0);
  const steps = [
    { label: "Set the event times", href: "/admin/settings", done: settings.data !== null },
    { label: "Publish the schedule", href: "/admin/schedule", done: schedule.data.length > 0 },
    { label: "Import participants", href: "/admin/people", done: overview.registered > 0 },
    { label: "Add rooms and allot teams", href: "/admin/rooms", done: allotted },
    { label: "Make the duty rota", href: "/admin/duty", done: duty.data.length > 0 },
  ];
  if (steps.every((step) => step.done)) return null;
  return (
    <Panel title="Prepare the event" flush>
      <ol className="divide-y divide-line">
        {steps.map((step, index) => (
          <li key={step.href}>
            <Link
              prefetch={false}
              href={step.href}
              className="flex min-h-12 items-center gap-3 px-4 py-2.5 hover:bg-sunk"
            >
              <span
                className={cx(
                  "tabular grid size-7 place-items-center rounded-full font-bold text-sm",
                  step.done ? "bg-ok-soft text-ok" : "bg-marigold text-[#172038]",
                )}
              >
                {step.done ? <Check className="size-4" aria-label="Done" /> : index + 1}
              </span>
              <span className={step.done ? "text-muted" : "font-semibold"}>{step.label}</span>
            </Link>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
