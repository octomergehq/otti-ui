import type { LiveBranchRow } from "@/app/archive/archive-model";
import { fullyMerged, mergedBranch, type BranchGitMark, type BranchRowState } from "@/app/sidebar/branch-state";
import { relativeTime } from "@/app/teams/team-ui";
import { gitExceptions } from "./branch-git";

export type GitFilterTag =
  | "primary"
  | "unpushed"
  | "behind"
  | "uncommitted"
  | "no-remote"
  | "merged"
  | "gone"
  | "deletion-failed";

export type ReviewFilterState = "open" | "draft" | "merged" | "closed" | "linked" | "none";

export const REVIEW_ORDER: Record<ReviewFilterState, number> = {
  open: 0,
  draft: 1,
  linked: 2,
  merged: 3,
  closed: 4,
  none: 5,
};

export const countSessions = (count: number) => `${count} ${count === 1 ? "session" : "sessions"}`;

export const timestamp = (value: string | null | undefined) => {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
};

export function computeGitTags(row: { primary: boolean; live: LiveBranchRow | undefined; state: BranchRowState }): {
  tags: GitFilterTag[];
  sortKey: string;
} {
  const tags: GitFilterTag[] = [];
  const { state } = row;
  const git = state.git;
  if (row.primary) tags.push("primary");
  if (!row.live) tags.push("gone");
  if (state.lifecycle === "deletion-failed") tags.push("deletion-failed");
  if (git?.remote) {
    const exceptions = gitExceptions(git, undefined, relativeTime);
    for (const ex of exceptions) {
      if (ex.kind === "not-pushed") tags.push("unpushed");
      else if (ex.kind === "behind" || ex.kind === "new-commits") tags.push("behind");
      else if (ex.kind === "no-remote-branch") tags.push("no-remote");
    }
    if (git.ownWork.uncommitted === true) tags.push("uncommitted");
  }
  if (git && (mergedBranch(git) || fullyMerged(git))) tags.push("merged");

  const priority = tags.includes("deletion-failed")
    ? "0-deletion-failed"
    : tags.includes("uncommitted")
      ? "1-uncommitted"
      : tags.includes("unpushed")
        ? "2-unpushed"
        : tags.includes("behind")
          ? "3-behind"
          : tags.includes("no-remote")
            ? "4-no-remote"
            : tags.includes("primary")
              ? "5-primary"
              : tags.includes("merged")
                ? "6-merged"
                : tags.includes("gone")
                  ? "7-gone"
                  : "9-clean";
  return { tags, sortKey: priority };
}

export function columnMarkWords(mark: BranchGitMark, state: BranchRowState): string | null {
  switch (mark.kind) {
    case "deletion-failed":
      return "Deletion failed";
    case "changing":
      return state.lifecycle === "creating" ? "Creating…" : state.lifecycle === "archiving" ? "Archiving…" : "Deleting…";
    case "unmerged":
      return `Not in ${state.primaryBranch ?? "the primary branch"}`;
    case "merged":
      return "Merged";
    default:
      return null;
  }
}
