"use client";

import { useQuery } from "@tanstack/react-query";
import { rpc, useAction } from "@/lib/data";
import { EVERY } from "@/lib/query";
import type { OpenTicket } from "@/modules/help/api";

export type Person = {
  id: string;
  full_name: string;
  phone: string | null;
  team: string;
  gate: { direction: "in" | "out"; at: string } | null;
  rest: {
    id: string;
    started_at: string;
    due_at: string;
    alarmed_at: string | null;
    override_reason: string | null;
  } | null;
  blocked: string | null; // why this person cannot rest now
  allowed_at: string | null;
};

export type RoomBoard = {
  id: string;
  name: string;
  building: string | null;
  capacity: number;
  on_duty: string[];
  max_rest_minutes: number | null;
  break_limit_minutes: number | null;
  people: Person[];
  tickets: OpenTicket[];
};

/** The room this coordinator is on duty in, or any room for an admin. */
export function useRoomBoard(room: string | null) {
  return useQuery({
    queryKey: ["room-board", room],
    refetchInterval: EVERY.twentySeconds,
    queryFn: () => rpc<RoomBoard | null>("room_board", { room }),
  });
}

const refresh = ["room-board", "overview"];

export const useStartRest = () =>
  useAction(
    (input: { person: string; override_reason?: string }) => rpc<string>("start_rest", input),
    { refresh, done: "Rest started" },
  );
export const useEndRest = () =>
  useAction((rest: string) => rpc("end_rest", { rest }), { refresh, done: "Rest ended" });
export const useAlarmTeam = () =>
  useAction((rest: string) => rpc("alarm_team", { rest }), {
    refresh,
    done: "Alarm sent. Open apps ring within about 2 minutes.",
  });
