"use client";

import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Badge } from "@/components/ui/panel";
import { formatAgo, useNow } from "@/lib/time";
import { type OpenTicket, useUpdateTicket } from "./api";

export function TicketList({ tickets, showRoom }: { tickets: OpenTicket[]; showRoom?: boolean }) {
  const now = useNow();
  const update = useUpdateTicket();
  return (
    <ul className="divide-y divide-line">
      {tickets.map((ticket) => {
        const busy = update.isPending && update.variables.id === ticket.id;
        return (
          <li
            key={ticket.id}
            className={cx(
              "flex flex-wrap items-center justify-between gap-3 px-4 py-3",
              ticket.is_emergency && "bg-late-soft",
            )}
          >
            <div className="min-w-0 flex-1 basis-64">
              <p className="break-words font-semibold">
                {ticket.is_emergency && <span className="text-late">Emergency: </span>}
                {ticket.message}
              </p>
              <p className="text-muted text-sm">
                {ticket.team}
                {showRoom && ticket.room && `, ${ticket.room}`}
                {now > 0 && `, ${formatAgo(now - Date.parse(ticket.created_at))}`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {ticket.assigned_to ? (
                <Badge>With {ticket.assigned_to}</Badge>
              ) : (
                <Button
                  size="small"
                  busy={busy && update.variables.status === "assigned"}
                  onClick={() => update.mutate({ id: ticket.id, status: "assigned" })}
                >
                  Take it
                </Button>
              )}
              <Button
                size="small"
                busy={busy && update.variables.status === "resolved"}
                onClick={() => update.mutate({ id: ticket.id, status: "resolved" })}
              >
                Resolve
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
