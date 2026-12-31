"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { buttonClass } from "@/components/ui/button";
import { Loaded, Loading } from "@/components/ui/load-state";
import { EmptyState, PageHeader, Panel } from "@/components/ui/panel";
import { useRoomBoard } from "@/modules/rests/api";
import { RoomView } from "@/modules/rests/room-view";
import { useProfile } from "@/modules/session/session";

export default function RoomPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Room />
    </Suspense>
  );
}

function Room() {
  const isAdmin = useProfile().role === "admin";
  const room = useSearchParams().get("id");
  const board = useRoomBoard(isAdmin ? room : null);
  return (
    <>
      {isAdmin && (
        <Link
          prefetch={false}
          href="/admin"
          className="inline-flex items-center gap-2 self-start font-semibold underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden /> Overview
        </Link>
      )}
      <Loaded query={board}>
        {(data) =>
          data ? (
            <RoomView board={data} onDuty={!isAdmin} />
          ) : (
            <>
              <PageHeader title={isAdmin ? "Room" : "My room"} />
              <Panel flush>
                {isAdmin ? (
                  <EmptyState title="Choose a room from the overview" />
                ) : (
                  <EmptyState
                    title="You are not on duty right now"
                    action={
                      <Link prefetch={false} href="/duty" className={buttonClass("primary")}>
                        Open my duty
                      </Link>
                    }
                  >
                    Your room opens here after you check in to your shift.
                  </EmptyState>
                )}
              </Panel>
            </>
          )
        }
      </Loaded>
    </>
  );
}
