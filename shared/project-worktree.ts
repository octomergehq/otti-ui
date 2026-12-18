/**
 * How a new linked worktree's working tree starts relative to its source
 * checkout. `carry` materializes the source's Git-visible working state,
 * uncommitted changes included (`git switch -c` semantics); `clean` checks out
 * the source branch's current commit and nothing else. Both cut the new branch
 * from the source's commit at creation time.
 */
export const PROJECT_WORKTREE_WORKING_TREE_MODES = ["carry", "clean"] as const;

export type ProjectWorktreeWorkingTreeMode = (typeof PROJECT_WORKTREE_WORKING_TREE_MODES)[number];

export function isProjectWorktreeWorkingTreeMode(value: unknown): value is ProjectWorktreeWorkingTreeMode {
  return PROJECT_WORKTREE_WORKING_TREE_MODES.includes(value as ProjectWorktreeWorkingTreeMode);
}
