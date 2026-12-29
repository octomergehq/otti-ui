/**
 * The processes running on the user's workers or, for a team's own project, on the team's, counted by session and by
 * project branch, for what shows them: a row's menu while it is open (a branch whose process runs isn't deleted) and its Details. The list itself doesn't read them,
 * so the change feed's `processRuns` family, which moves whenever a worker's snapshot does, refreshes nothing while
 * neither shows. The counts are plain objects in a `select`, so a snapshot that moved without changing them keeps
 * their reference and re-renders nothing (structural sharing).
 */
import { useQuery } from "@tanstack/react-query";
import type { client } from "@/api/client";
import { accountOf } from "@/app/account-scope";
import { useProjectTeam } from "@/app/project/project-team";

type ProcessRuns = Awaited<ReturnType<typeof client.getActiveProcessRuns>>;
type ActiveProcess = { sessionId: string; stale?: boolean; target: { type: "project"; projectId: string; branchName: string } | { type: "workspace" } };

/** `staleBySession`: those of `bySession` whose worker isn't reporting now, so that they may have ended since. */
export type ProcessCounts = { bySession: Readonly<Record<string, number>>; staleBySession: Readonly<Record<string, number>>; byBranch: Readonly<Record<string, number>> };

const NONE: ProcessCounts = { bySession: {}, staleBySession: {}, byBranch: {} };

/** The key of a project's branch in `byBranch`. */
export const branchProcessKey = (projectId: string, branchName: string) => `${projectId}\u0000${branchName}`;

function countProcesses(data: ProcessRuns): ProcessCounts {
  if (data.status !== 200) return NONE;
  const bySession: Record<string, number> = {};
  const staleBySession: Record<string, number> = {};
  const byBranch: Record<string, number> = {};
  for (const process of data.payload.processes as ActiveProcess[]) {
    bySession[process.sessionId] = (bySession[process.sessionId] ?? 0) + 1;
    if (process.stale) staleBySession[process.sessionId] = (staleBySession[process.sessionId] ?? 0) + 1;
    if (process.target.type === "project") {
      const key = branchProcessKey(process.target.projectId, process.target.branchName);
      byBranch[key] = (byBranch[key] ?? 0) + 1;
    }
  }
  return { bySession, staleBySession, byBranch };
}

/** The counts of the account that has the project, while the caller is mounted: the query the branch page and the team page
 * read too. Null: a chat without a project, which is the user's own. */
export function useProcessCounts(projectId: string | null, enabled = true): ProcessCounts {
  const { client, key } = accountOf(useProjectTeam(projectId));
  const query = useQuery({
    queryKey: key(["getActiveProcessRuns", "sidebar"]),
    queryFn: () => client.getActiveProcessRuns({ query: {} }),
    select: countProcesses,
    enabled,
  });
  return query.data ?? NONE;
}
