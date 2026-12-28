// Ranks teams by the average of each judge's total, so a team seen by three
// judges has no advantage over a team seen by two.

export type Score = { team_id: string; judge_id: string; points: number };

export function rankTeams(scores: Score[]): { team_id: string; average: number }[] {
  const totals = new Map<string, Map<string, number>>();
  for (const { team_id, judge_id, points } of scores) {
    const judges = totals.get(team_id) ?? new Map<string, number>();
    judges.set(judge_id, (judges.get(judge_id) ?? 0) + points);
    totals.set(team_id, judges);
  }
  return [...totals]
    .map(([team_id, judges]) => ({
      team_id,
      average: [...judges.values()].reduce((sum, value) => sum + value, 0) / judges.size,
    }))
    .sort((a, b) => b.average - a.average || a.team_id.localeCompare(b.team_id));
}
