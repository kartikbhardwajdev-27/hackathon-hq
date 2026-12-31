"use client";

import { useQuery } from "@tanstack/react-query";
import { rpc, useAction } from "@/lib/data";
import { EVERY } from "@/lib/query";

export type JudgedTeam = {
  team_id: string;
  team: string;
  track: string | null;
  room: string | null;
  title: string;
  repo_url: string;
  demo_url: string | null;
  scores: Record<string, number>;
};
export type MyJudging = { open: boolean | null; criteria: string[] | null; teams: JudgedTeam[] };
export type Result = {
  team_id: string;
  team: string;
  track: string | null;
  title: string;
  judges: number;
  scored: number;
  average: number | null;
};

export const useMyJudging = () =>
  useQuery({
    queryKey: ["my-judging"],
    refetchInterval: EVERY.minute,
    queryFn: () => rpc<MyJudging>("my_judging"),
  });

export const useResults = () =>
  useQuery({
    queryKey: ["results"],
    refetchInterval: EVERY.minute,
    queryFn: () => rpc<Result[]>("judging_results"),
  });

export const useSaveScores = () =>
  useAction(
    (input: { team: string; points: Record<string, number> }) => rpc("save_scores", input),
    { refresh: ["my-judging"], done: "Scores saved" },
  );

export const useAssignJudges = () =>
  useAction((judges_per_team: number) => rpc<number>("assign_judges", { judges_per_team }), {
    refresh: ["results"],
    done: "Projects shared out between judges",
  });

/** Teams with the same average share a rank. */
export function withRanks(results: Result[]): (Result & { rank: number | null })[] {
  return results.map((result) => ({
    ...result,
    rank:
      result.average === null
        ? null
        : 1 + results.filter((other) => (other.average ?? -1) > (result.average ?? -1)).length,
  }));
}
