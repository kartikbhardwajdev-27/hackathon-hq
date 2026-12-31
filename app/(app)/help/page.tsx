"use client";

import { Siren } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/dialog";
import { TextArea } from "@/components/ui/field";
import { Badge, EmptyState, PageHeader, Panel } from "@/components/ui/panel";
import { text } from "@/lib/data";
import { formatDayTime } from "@/lib/time";
import { showToast } from "@/lib/toast";
import { type Home, type Ticket, useAskForHelp } from "@/modules/participant/home";
import { Registered } from "@/modules/participant/registered";

const STATUS: Record<Ticket["status"], { label: string; tone: "out" | "rest" | "ok" }> = {
  open: { label: "Waiting", tone: "out" },
  assigned: { label: "Someone is on it", tone: "rest" },
  resolved: { label: "Resolved", tone: "ok" },
};

export default function HelpPage() {
  return <Registered live>{(home) => <HelpView home={home} />}</Registered>;
}

function HelpView({ home }: { home: Home }) {
  if (!home.team) {
    return (
      <Panel flush>
        <EmptyState title="Join a team to use the help desk">
          Until then, go to the registration desk for help.
        </EmptyState>
      </Panel>
    );
  }
  return <TeamHelp teamId={home.team.id} tickets={home.tickets} />;
}

function TeamHelp({ teamId, tickets }: { teamId: string; tickets: Ticket[] }) {
  const [emergency, setEmergency] = useState(false);
  const ask = useAskForHelp(teamId);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = text(new FormData(form), "message");
    if (!message) return;
    ask.mutate(
      { message, is_emergency: false },
      {
        onSuccess: () => {
          form.reset();
          showToast("Request sent to your room coordinator");
        },
      },
    );
  }

  return (
    <>
      <PageHeader title="Help" />
      <Button
        variant="danger"
        size="large"
        icon={<Siren className="size-6" />}
        onClick={() => setEmergency(true)}
      >
        Report an emergency
      </Button>
      <Panel title="Ask your room coordinator">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <TextArea
            label="What do you need?"
            name="message"
            maxLength={500}
            placeholder="For example: the power socket at our table does not work"
            required
          />
          <Button
            type="submit"
            variant="primary"
            className="self-start"
            busy={ask.isPending && !emergency}
          >
            Send request
          </Button>
        </form>
      </Panel>
      {tickets.length > 0 && (
        <Panel title="Your team's requests" flush>
          <ul className="divide-y divide-line">
            {tickets.map((ticket) => (
              <li key={ticket.id} className="flex items-start justify-between gap-4 px-4 py-3">
                <div className="min-w-0">
                  <p className="break-words font-medium">
                    {ticket.is_emergency && <strong className="text-late">Emergency: </strong>}
                    {ticket.message}
                  </p>
                  <p className="text-muted text-sm">{formatDayTime(ticket.created_at)}</p>
                </div>
                <Badge tone={STATUS[ticket.status].tone}>{STATUS[ticket.status].label}</Badge>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {emergency && (
        <FormDialog
          title="Report an emergency"
          submitLabel="Send emergency alert"
          busy={ask.isPending}
          onClose={() => setEmergency(false)}
          onSubmit={(form) =>
            ask.mutate(
              { message: text(form, "message") ?? "Emergency", is_emergency: true },
              {
                onSuccess: () => {
                  setEmergency(false);
                  showToast("Alert sent to your coordinator and all organisers");
                },
              },
            )
          }
        >
          <p className="sm:col-span-2">
            If someone is in danger, call the nearest staff member first. In India, call 112 for
            police, fire or ambulance.
          </p>
          <TextArea
            wide
            label="What happened, and where?"
            name="message"
            maxLength={500}
            autoFocus
            required
          />
        </FormDialog>
      )}
    </>
  );
}
