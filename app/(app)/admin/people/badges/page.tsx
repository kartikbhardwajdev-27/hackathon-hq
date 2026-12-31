"use client";

import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/field";
import { Loaded } from "@/components/ui/load-state";
import { EmptyState, PageHeader, Panel } from "@/components/ui/panel";
import { QrCode } from "@/components/ui/qr-code";
import { AppError } from "@/lib/errors";
import { useRooms } from "@/modules/rooms/api";
import { accessToken } from "@/modules/session/session";

type PrintedBadge = {
  id: string;
  full_name: string;
  team: string | null;
  room: string | null;
  pass: string;
};
const NO_ROOM = "none";

export default function BadgesPage() {
  const rooms = useRooms();
  const [room, setRoom] = useState("");
  const badges = useQuery({
    queryKey: ["badges", room],
    enabled: room !== "",
    queryFn: async () => {
      const response = await fetch("/api/pass/badges", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${await accessToken()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ room: room === NO_ROOM ? null : room }),
      });
      if (!response.ok) throw new AppError("The badges could not be made. Try again.");
      return ((await response.json()) as { badges: PrintedBadge[] }).badges;
    },
  });
  return (
    <>
      <div className="flex flex-col gap-5 print:hidden">
        <PageHeader
          title="Print badges"
          action={
            <Button
              variant="primary"
              icon={<Printer className="size-4" />}
              disabled={!badges.data?.length}
              onClick={() => window.print()}
            >
              Print
            </Button>
          }
        >
          A printed badge is faster at the gate than finding a phone, and works when a phone is
          dead. Print one room at a time, on A4, with 10 badges on a page.
        </PageHeader>
        <SelectField label="Room" value={room} onChange={(event) => setRoom(event.target.value)}>
          <option value="" disabled>
            Choose a room
          </option>
          {rooms.data?.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
          <option value={NO_ROOM}>People without a room</option>
        </SelectField>
      </div>
      {room && (
        <Loaded query={badges}>
          {(list) =>
            list.length ? (
              <ul className="grid gap-3 sm:grid-cols-2 print:grid-cols-2 print:gap-0">
                {list.map((badge) => (
                  <li
                    key={badge.id}
                    className="flex h-[54mm] break-inside-avoid items-center gap-4 border border-line bg-white p-4 text-[#172038]"
                  >
                    <div className="w-[38mm] shrink-0">
                      <QrCode value={badge.pass} label={`Pass for ${badge.full_name}`} />
                    </div>
                    <div className="min-w-0">
                      <p className="break-words font-extrabold text-xl leading-tight">
                        {badge.full_name}
                      </p>
                      <p className="break-words">{badge.team ?? "No team"}</p>
                      <p className="font-semibold">{badge.room}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <Panel flush>
                <EmptyState title="Nobody to print here" />
              </Panel>
            )
          }
        </Loaded>
      )}
    </>
  );
}
