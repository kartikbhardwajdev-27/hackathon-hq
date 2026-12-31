"use client";

import { Loaded } from "@/components/ui/load-state";
import { EmptyState, PageHeader, Panel } from "@/components/ui/panel";
import { useHelpDesk } from "@/modules/help/api";
import { TicketList } from "@/modules/help/ticket-list";

export default function HelpDeskPage() {
  const tickets = useHelpDesk();
  return (
    <>
      <PageHeader title="Help desk">
        Open requests from every room. The coordinator on duty sees the ones from their own room.
      </PageHeader>
      <Loaded query={tickets}>
        {(list) => (
          <Panel title={`Open requests (${list.length})`} flush>
            {list.length ? (
              <TicketList tickets={list} showRoom />
            ) : (
              <EmptyState title="No open requests">New ones appear here by themselves.</EmptyState>
            )}
          </Panel>
        )}
      </Loaded>
    </>
  );
}
