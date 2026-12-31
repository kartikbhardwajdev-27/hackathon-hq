"use client";

import { useQuery } from "@tanstack/react-query";
import { rpc, useAction } from "@/lib/data";
import { unwrap } from "@/lib/errors";
import { plural } from "@/lib/plural";
import { EVERY } from "@/lib/query";
import { supabase } from "@/lib/supabase";
import type { Room, RoomPlan, Team } from "./allocate";

export type RoomRow = Room & { is_active: boolean };
export type PlanInput = { teams: Team[]; rooms: Room[]; without_team: number };

export type RoomStatus = {
  id: string;
  name: string;
  building: string | null;
  capacity: number;
  allotted: number;
  inside: number;
  resting: number;
  overdue: number;
  tickets: number;
  on_duty: string | null;
  should_be_staffed: boolean;
};
export type Overview = {
  registered: number;
  logged_in: number;
  arrived: number;
  inside: number;
  outside: number;
  resting: number;
  overdue: number;
  open_tickets: number;
  emergencies: number;
  teams: number;
  submitted: number;
  long_breaks: {
    id: string;
    full_name: string;
    team: string | null;
    room: string | null;
    left_at: string;
  }[];
  rooms: RoomStatus[];
};

export const useOverview = () =>
  useQuery({
    queryKey: ["overview"],
    refetchInterval: EVERY.twentySeconds,
    queryFn: () => rpc<Overview>("admin_overview"),
  });

export const useRooms = () =>
  useQuery({
    queryKey: ["rooms"],
    queryFn: async () =>
      (unwrap(
        await supabase()
          .from("rooms")
          .select("id, name, building, capacity, is_active")
          .order("name"),
      ) ?? []) as RoomRow[],
  });

export const useRoomPlan = () =>
  useQuery({ queryKey: ["room-plan"], queryFn: () => rpc<PlanInput>("room_plan_input") });

export const ROOM_KEYS = ["rooms", "room-plan", "overview", "people"];

export const useApplyRoomPlan = () =>
  useAction(
    (assignments: RoomPlan["assignments"]) => rpc<number>("apply_room_plan", { plan: assignments }),
    { refresh: ROOM_KEYS, done: (teams) => `Room allotment saved for ${plural(teams, "team")}` },
  );
