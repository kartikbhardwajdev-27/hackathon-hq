"use client";

import { useQuery } from "@tanstack/react-query";
import { rpc, useAction } from "@/lib/data";
import { unwrap } from "@/lib/errors";
import { EVERY } from "@/lib/query";
import { supabase } from "@/lib/supabase";
import { useProfile } from "@/modules/session/session";

export type OpenTicket = {
  id: string;
  message: string;
  is_emergency: boolean;
  status: "open" | "assigned";
  created_at: string;
  team: string;
  room: string | null;
  assigned_to: string | null;
};

export const useHelpDesk = () =>
  useQuery({
    queryKey: ["help-desk"],
    refetchInterval: EVERY.twentySeconds,
    queryFn: () => rpc<OpenTicket[]>("help_desk"),
  });

/** Take a request, or mark it as resolved. */
export function useUpdateTicket() {
  const profile = useProfile();
  return useAction(
    async (input: { id: string; status: "assigned" | "resolved" }) => {
      unwrap(
        await supabase()
          .from("help_tickets")
          .update({ status: input.status, assigned_to: profile.id })
          .eq("id", input.id),
      );
      return input.status;
    },
    {
      refresh: ["help-desk", "room-board", "overview"],
      done: (status) => (status === "resolved" ? "Request resolved" : "You took this request"),
    },
  );
}
