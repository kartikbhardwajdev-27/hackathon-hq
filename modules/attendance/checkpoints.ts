"use client";

import { useQuery } from "@tanstack/react-query";
import { unwrap } from "@/lib/errors";
import { supabase } from "@/lib/supabase";

export type CheckpointKind = "gate" | "meal" | "activity";
export type Checkpoint = { id: string; name: string; kind: CheckpointKind };

export const CHECKPOINT_LABEL: Record<CheckpointKind, string> = {
  gate: "Gate, in and out",
  meal: "Meal, once per person",
  activity: "Activity",
};

/** Every checkpoint. Only admins can read this list. */
export const useCheckpoints = (enabled = true) =>
  useQuery({
    queryKey: ["checkpoints"],
    enabled,
    queryFn: async () =>
      (unwrap(await supabase().from("checkpoints").select("id, name, kind").order("name")) ??
        []) as Checkpoint[],
  });
