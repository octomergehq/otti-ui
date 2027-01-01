/**
 * What the rows of a list read of their branches, from the branches that the list's answer describes (`getSessionList`): one
 * object per branch, the same while the branch is unchanged (list-stability.ts).
 */
import { useCallback, useMemo } from "react";
import { listedBranchRow, UNKNOWN_BRANCH_ROW, type BranchRowState } from "./branch-state";
import type { SessionListResponse } from "./list-data";
import { derivedOnce, useStableById } from "./list-stability";
import type { BranchFacts } from "./rows-context";

type ListedBranch = SessionListResponse["branches"][number];
const keyOf = (projectId: string, branchName: string) => `${projectId}\u0000${branchName}`;

/** A listed branch's facts, once per response object (which keeps its identity while unchanged). */
const FACTS = new WeakMap<ListedBranch, BranchFacts>();
const factsOf = (branch: ListedBranch): BranchFacts =>
  derivedOnce(FACTS, branch, (listed) => ({
    sessions: listed.sessions,
    busy: listed.busy,
    archiving: listed.archiving,
    state: listed.state,
    branch: { id: listed.branchId, deletion: listed.deletion, primaryBranch: listed.primaryBranch },
  }));
/** A branch the response doesn't describe (none of its sessions is listed). */
const NO_FACTS: BranchFacts = { sessions: null, busy: 0, archiving: false, state: null };

/** The facts of the branches of an answer, by project and name. */
export function useListedBranches(data: Pick<SessionListResponse, "branches"> | undefined): (projectId: string, branchName: string) => BranchFacts {
  const branches = useStableById(data?.branches ?? [], (branch) => keyOf(branch.projectId, branch.branchName));
  const byKey = useMemo(() => new Map(branches.map((branch) => [keyOf(branch.projectId, branch.branchName), factsOf(branch)])), [branches]);
  return useCallback((projectId, branchName) => byKey.get(keyOf(projectId, branchName)) ?? NO_FACTS, [byKey]);
}

/** The branch a row shows (its git mark, its menu's branch group), once per facts object. */
const ROWS = new WeakMap<BranchFacts, BranchRowState>();
export const branchRowOf = (branchName: string, facts: BranchFacts) => derivedOnce(ROWS, facts, (known) => listedBranchRow(branchName, known) ?? UNKNOWN_BRANCH_ROW);
