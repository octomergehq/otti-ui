import { useQueries } from "@tanstack/react-query";
import { api, client } from "@/api/client";
import type { ArchivedBranchRow } from "./archive-model";

/** A project's branch list, live and archived, under the key the sidebar and the change feed use. */
export function useProjectBranchList(projectId: string | undefined, enabled = true) {
  return api.getProjectBranches.useQuery({
    queryKey: ["getProjectBranches", projectId ?? ""],
    queryData: { params: { projectId: projectId ?? "" } },
    enabled: enabled && !!projectId,
  });
}

/**
 * The archived branch of this name: null when the branch is live or there
 * is none, undefined while the branch list loads. Every
 * page of a branch asks, so an archived one shows its banner and offers
 * nothing that needs a checkout.
 */
export function useArchivedBranch(projectId: string | undefined, branchName: string | undefined): ArchivedBranchRow | null | undefined {
  const query = useProjectBranchList(projectId, !!branchName);
  if (!projectId || !branchName) return null;
  if (!query.data) return query.isError ? null : undefined;
  return query.data.payload.archived?.find((branch) => branch.branchName === branchName) ?? null;
}

type BranchList = Awaited<ReturnType<typeof client.getProjectBranches>>["payload"];

/** The primary branch as the server decides it (`primaryBranch`: the remote's default branch, else `main` while the
 * project has it, else its oldest branch); for a project archived whole, which has no live branch, the same rule
 * among its archived branches. */
export const primaryBranchOf = (payload: BranchList): string | undefined =>
  payload.primaryBranch ?? (payload.archived?.find((branch) => branch.branchName === "main") ?? payload.archived?.[0])?.branchName;

/**
 * A project's primary branch (archived only with its project), from its branch list. Undefined while it loads,
 * or when the project has no branch at all.
 */
export function usePrimaryBranch(projectId: string | undefined, enabled = true): string | undefined {
  const query = useProjectBranchList(projectId, enabled);
  return query.data?.status === 200 ? primaryBranchOf(query.data.payload) : undefined;
}

/** The primary branches of several projects, by project id; a project still loading is missing. */
export function usePrimaryBranches(projectIds: readonly string[]): ReadonlyMap<string, string> {
  const queries = useQueries({
    queries: projectIds.map((projectId) => ({
      queryKey: ["getProjectBranches", projectId],
      queryFn: () => client.getProjectBranches({ params: { projectId } }),
    })),
  });
  return new Map(projectIds.flatMap((projectId, index) => {
    const data = queries[index]?.data;
    const primary = data?.status === 200 ? primaryBranchOf(data.payload) : undefined;
    return primary ? [[projectId, primary] as const] : [];
  }));
}

/** The signed-in user's id, for "archived by you". */
export function useCurrentUserId(): string | null {
  const query = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  return query.data?.status === 200 ? query.data.payload.id : null;
}
