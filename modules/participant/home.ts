"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { AppError, unwrap } from "@/lib/errors";
import { EVERY, KEEP_OFFLINE, queryClient } from "@/lib/query";
import { supabase } from "@/lib/supabase";
import { accessToken, useSession } from "@/modules/session/session";

export type Ticket = {
  id: string;
  message: string;
  is_emergency: boolean;
  status: "open" | "assigned" | "resolved";
  created_at: string;
};

export type Home = {
  id: string;
  full_name: string;
  inside: boolean | null; // null until the first gate scan
  team: { id: string; name: string; track: string | null; members: string[] } | null;
  room: { name: string; building: string | null } | null;
  submission: {
    title: string;
    repo_url: string;
    demo_url: string | null;
    updated_at: string;
  } | null;
  rest: {
    current: { started_at: string; due_at: string } | null;
    blocked: string | null;
    allowed_at: string | null;
    history: { started_at: string; ended_at: string }[];
  };
  rest_rules: { max_rest_minutes: number; rest_gap_minutes: number } | null;
  tickets: Ticket[];
};

/** Everything about the signed-in participant. Null if they are not registered. */
export function useHome(options: { live?: boolean } = {}) {
  const session = useSession();
  const profile = session.status === "signed-in" ? session.profile : undefined;
  return useQuery({
    queryKey: ["home", profile?.id],
    enabled: profile?.role === "participant",
    meta: KEEP_OFFLINE,
    staleTime: EVERY.minute,
    refetchInterval: options.live ? EVERY.minute : false,
    queryFn: async () => unwrap(await supabase().rpc("my_home")) as Home | null,
  });
}

const refreshHome = () => queryClient.invalidateQueries({ queryKey: ["home"] });

/** The signed QR pass. It is made once by the server and then kept on the phone. */
export function usePass(participantId: string | undefined) {
  return useQuery({
    queryKey: ["pass", participantId],
    enabled: Boolean(participantId),
    meta: KEEP_OFFLINE,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: async () => {
      const response = await fetch("/api/pass", {
        headers: { Authorization: `Bearer ${await accessToken()}` },
      });
      if (!response.ok) throw new AppError("Your pass could not be loaded. Try again.");
      return ((await response.json()) as { pass: string }).pass;
    },
  });
}

export type SubmissionInput = { title: string; repo_url: string; demo_url: string | null };

export function useSaveSubmission(teamId: string) {
  return useMutation({
    mutationFn: async (input: SubmissionInput) => {
      const saved = unwrap(
        await supabase()
          .from("submissions")
          .upsert({ team_id: teamId, ...input, updated_at: new Date().toISOString() })
          .select("team_id"),
      );
      // The database returns nothing, instead of an error, when the deadline has passed.
      if (!saved?.length) throw new AppError("Submissions are closed, so this was not saved.");
    },
    onSuccess: refreshHome,
  });
}

export function useAskForHelp(teamId: string) {
  return useMutation({
    mutationFn: async (input: { message: string; is_emergency: boolean }) => {
      unwrap(
        await supabase()
          .from("help_tickets")
          .insert({ team_id: teamId, ...input }),
      );
    },
    onSuccess: refreshHome,
  });
}
