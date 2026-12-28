/**
 * What a session's row shows of its branch, as one type that the list, the
 * branch header, the branch page and the Branches page read through `useBranchRowState`: the branch's stored state
 * (the primary flag, merged into the primary branch, own work, the remote and the
 * review), which the list's query carries for its rows and the project's branch list has for every branch; and from
 * the branch list, the deletion and the creations. A chat's page and a branch's own pages read the one branch they are
 * about (`useProjectBranch`) instead of the whole list. Nothing polls any of it: the change feed's `branches` family
 * refreshes them when a branch's state changes.
 */
import { useMemo } from "react";
import { api, type client } from "@/api/client";
import type { BranchRemote, BranchReview, BranchState } from "../../../shared/branch-state";

/** Where the branch is in its life: `creating`, `archiving` and `deleting` while a request does it. */
export type BranchLifecycle = "live" | "creating" | "archiving" | "deleting" | "deletion-failed";

export type BranchRowState = {
  /** Whether the project's branch list has loaded. Until it has, its lifecycle isn't known. */
  known: boolean;
  /** The managed branch's incarnation; null where the project has no branch of that name (its sessions outlived it). */
  branchId: string | null;
  /** The project's primary branch: archived only with its project, never deleted. */
  primary: boolean;
  /** The primary branch's name, as the server has it; null while unknown. */
  primaryBranch: string | null;
  /** The branch's stored state; null while neither the list nor the branch list has given it. */
  git: BranchState | null;
  lifecycle: BranchLifecycle;
  /** The failed deletion's error, which Retry deletion… repeats. */
  deletionError: string | null;
};

/** A branch nothing is known of yet. */
export const UNKNOWN_BRANCH_ROW: BranchRowState = { known: false, branchId: null, primary: false, primaryBranch: null, git: null, lifecycle: "live", deletionError: null };

/** One branch, as its chats' pages and its own show it: its row of the branch list, its archive, and what the user's own
 * chats on it say (contract.ts). */
export type ProjectBranch = Awaited<ReturnType<typeof client.getProjectBranch>>["payload"];

/** What reads one branch: under the branch list's key, so that whatever refreshes the list refreshes it. The change feed
 * names it by itself, too, when a chat of the project starts or stops working (`chats.busy`). */
export const projectBranchQueryKey = (projectId: string, branchName: string) => ["getProjectBranches", projectId, "branch", branchName] as const;

/** One branch of a project. What shows a single branch reads this, not the project's branch list and all of its chats,
 * which grow with the project. */
export function useProjectBranch(projectId: string | null | undefined, branchName: string | null | undefined) {
  return api.getProjectBranch.useQuery({
    queryKey: [...projectBranchQueryKey(projectId ?? "", branchName ?? "")],
    queryData: { params: { projectId: projectId ?? "" }, query: { name: branchName ?? "" } },
    enabled: !!projectId && !!branchName,
  });
}

/** What is shown of a branch from its own answer (`useProjectBranch`). */
export function projectBranchRow(answer: ProjectBranch): BranchRowState {
  const { branch } = answer;
  const failed = branch?.deletion?.status === "failed";
  const git = branch?.state ?? null;
  return {
    known: true,
    branchId: branch?.id ?? null,
    primary: git?.primary ?? false,
    primaryBranch: answer.primaryBranch,
    git,
    lifecycle: failed ? "deletion-failed" : branch?.deletion ? "deleting" : branch?.lifecycle === "archiving" ? "archiving" : answer.creating ? "creating" : "live",
    deletionError: failed ? (branch?.deletion?.error ?? null) : null,
  };
}

/** A project's branch list, as every row of the project shares it; the change feed refreshes it. */
export function useProjectBranches(projectId: string | null | undefined, enabled = true) {
  return api.getProjectBranches.useQuery({
    queryKey: ["getProjectBranches", projectId ?? ""],
    queryData: { params: { projectId: projectId ?? "" } },
    enabled: enabled && !!projectId,
  });
}

/**
 * A branch as the list's query knows it (getSessionList's `branches`): its stored state, its incarnation, a deletion
 * under way or failed, an archive under way, and the project's primary branch by name. The list's rows read only
 * this, so no row asks for its project's branch list. Null where the facts don't say it (another page's facts),
 * which reads the branch list instead (`useBranchRowState`). The one thing it leaves out is a creation in
 * progress, which only the branch list knows.
 */
export function listedBranchRow(branchName: string, facts: { archiving: boolean; state: BranchState | null; branch?: { id: string | null; deletion: { status: "pending" | "failed"; error: string | null } | null; primaryBranch: string | null } }): BranchRowState | null {
  const known = facts.branch;
  if (!known) return null;
  const git = facts.state;
  const lifecycle: BranchLifecycle = known.deletion?.status === "failed" ? "deletion-failed" : known.deletion ? "deleting" : facts.archiving ? "archiving" : "live";
  return {
    known: true,
    branchId: known.id,
    primary: git?.primary ?? branchName === known.primaryBranch,
    primaryBranch: known.primaryBranch,
    git,
    lifecycle,
    deletionError: known.deletion?.status === "failed" ? known.deletion.error : null,
  };
}

/**
 * What a row shows of its branch, from the project's branch list. `archiving` and `listed` are what the list knows
 * besides it (getSessionList's `branches`): a branch whose archive is under way, and the branch's stored state, which
 * shows before the branch list has loaded and where it isn't asked for (`enabled` false).
 */
export function useBranchRowState(
  projectId: string | null | undefined,
  branchName: string | null | undefined,
  options: { archiving?: boolean; enabled?: boolean; listed?: BranchState | null } = {},
): BranchRowState {
  const enabled = (options.enabled ?? true) && !!projectId && !!branchName;
  const query = useProjectBranches(projectId, enabled);
  const payload = query.data?.status === 200 ? query.data.payload : undefined;
  const listed = options.listed ?? null;
  return useMemo(() => {
    if (!branchName) return UNKNOWN_BRANCH_ROW;
    if (!payload) return listed ? { ...UNKNOWN_BRANCH_ROW, primary: listed.primary, git: listed } : UNKNOWN_BRANCH_ROW;
    const branch = payload.branches.find((candidate) => candidate.branchName === branchName);
    const creating = payload.creations?.some((creation) => creation.branchName === branchName && creation.status === "provisioning") ?? false;
    const lifecycle: BranchLifecycle = branch?.deletion?.status === "failed"
      ? "deletion-failed"
      : branch?.deletion
        ? "deleting"
        : options.archiving
          ? "archiving"
          : creating
            ? "creating"
            : "live";
    const git = branch?.state ?? listed;
    return {
      known: true,
      branchId: branch?.id ?? null,
      primary: git?.primary ?? branchName === payload.primaryBranch,
      primaryBranch: payload.primaryBranch ?? null,
      git,
      lifecycle,
      deletionError: branch?.deletion?.status === "failed" ? (branch.deletion.error ?? null) : null,
    };
  }, [payload, branchName, listed, options.archiving]);
}

export const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
const capitalized = (noun: string) => (noun ? `${noun.charAt(0).toUpperCase()}${noun.slice(1)}` : noun);

/** A review in words: "Pull request #418, open"; "Pull request !12, linked" (r5d knows only its link). */
export function reviewWords(review: BranchReview): string {
  return `${capitalized(review.noun)} ${review.label}, ${review.state ?? "linked"}`;
}

/** The primary branch by name in words, "main"; "the primary branch" while unknown. */
const primaryName = (state: Pick<BranchRowState, "primaryBranch">) => state.primaryBranch ?? "the primary branch";

/**
 * What of the branch a project's remote doesn't have: its commits not pushed (`commits`) and its uncommitted
 * changes. Without a remote branch of its name, its commits past the primary branch, none once they reached it or
 * its review merged (a host deletes a merged review's branch). Null for a project without a remote, and where nothing
 * can be counted: the remote has commits r5d couldn't fetch (`new_commits`), or was never read.
 */
export function unpushedWork(git: BranchState): { commits: number; changes: boolean } | null {
  const remote = git.remote;
  if (!remote) return null;
  const changes = git.ownWork.uncommitted === true;
  switch (remote.state) {
    case "in_step":
    case "behind":
      return { commits: 0, changes };
    case "ahead":
    case "diverged":
      return { commits: remote.ahead ?? 0, changes };
    case "missing":
      return { commits: git.merged || git.review?.state === "merged" ? 0 : (git.ownWork.commits ?? 0), changes };
    default:
      return null;
  }
}

/** "2 commits not pushed", "Uncommitted changes, not pushed", or both; null when everything is pushed. */
export function unpushedWords(work: { commits: number; changes: boolean } | null): string | null {
  if (!work || (!work.commits && !work.changes)) return null;
  if (work.commits && work.changes) return `${plural(work.commits, "commit")} not pushed, and uncommitted changes`;
  return work.commits ? `${plural(work.commits, "commit")} not pushed` : "Uncommitted changes, not pushed";
}

/** A project without a remote: the branch's work not in the primary branch, in words; null when there is none. */
function notInPrimaryWords(state: BranchRowState, git: BranchState): string | null {
  if (git.primary) return null;
  const commits = git.ownWork.commits ?? 0, changes = git.ownWork.uncommitted === true;
  if (!commits && !changes) return null;
  const parts = [commits ? `${plural(commits, "commit")} past it` : null, changes ? "uncommitted changes" : null].filter(Boolean).join(", and ");
  return `Work not in ${primaryName(state)}: ${parts}`;
}

/** The branch's review, where a branch has one: never the primary branch's. */
export function branchReviewOf(git: BranchState | null | undefined): BranchReview | null {
  return git && !git.primary ? git.review : null;
}

/** Merged into the primary branch, with nothing of its own since. */
export function fullyMerged(git: BranchState): boolean {
  return !git.primary && git.merged === true && git.ownWork.commits === 0 && git.ownWork.uncommitted !== true;
}

/** A branch that is done: merged into the primary branch, or its review merged. */
export function mergedBranch(git: BranchState | null): boolean {
  return !!git && (fullyMerged(git) || git.review?.state === "merged");
}

/** The one mark a row has in its git place. */
export type BranchGitMark =
  | { kind: "deletion-failed"; label: string }
  | { kind: "changing"; label: string }
  /** The review: its state's icon and label, with the amber dot while something isn't pushed. */
  | { kind: "review"; review: BranchReview; dot: boolean; label: string }
  /** `↑n`: what the remote doesn't have; `commits` 0 for uncommitted changes alone. */
  | { kind: "ahead"; commits: number; label: string }
  /** The amber dot of a project without a remote: work not in the primary branch. */
  | { kind: "unmerged"; label: string }
  | { kind: "merged"; label: string };

/**
 * The git mark of a branch's rows. A failed deletion, then a branch being created,
 * archived or deleted; then the review, with the amber dot while something isn't pushed (a project without a remote:
 * while work isn't in the primary branch); without a review, `↑n` for what the remote doesn't have, the amber dot of
 * a project without a remote, or the merge. While a session of the branch works (`working`) its work in progress
 * shows no dot or `↑n`; nor do they while the remote has commits r5d can't count. Merged and own work are
 * against the project's primary branch, by its name.
 */
export function branchGitMark(state: BranchRowState, { working = false }: { working?: boolean } = {}): BranchGitMark | null {
  if (state.known) {
    if (state.lifecycle === "deletion-failed")
      return { kind: "deletion-failed", label: `Deleting the branch failed${state.deletionError ? `: ${state.deletionError}` : ""}. Retry deletion is in the chat's menu.` };
    if (state.lifecycle !== "live") return { kind: "changing", label: `The branch is being ${state.lifecycle === "creating" ? "created" : state.lifecycle === "archiving" ? "archived" : "deleted"}` };
  }
  const git = state.git;
  if (!git) return null;
  const pending = working ? null : git.remote ? unpushedWords(unpushedWork(git)) : notInPrimaryWords(state, git);
  // The primary branch has no review of its own: a link its sessions attached is a link of theirs.
  const review = git.primary ? null : git.review;
  if (review) return { kind: "review", review, dot: !!pending, label: [reviewWords(review), pending].filter(Boolean).join("; ") };
  if (pending && git.remote) return { kind: "ahead", commits: unpushedWork(git)?.commits ?? 0, label: pending };
  if (pending) return { kind: "unmerged", label: pending };
  // While the remote has commits r5d can't count, a row without a review has no git mark.
  if (fullyMerged(git) && git.remote?.state !== "new_commits") return { kind: "merged", label: `Merged into ${primaryName(state)}` };
  return null;
}

/** What a line of Details says of the branch: what decides its icon. */
export type GitLineKind = "missing" | "unpushed" | "behind" | "new-commits" | "unavailable" | "not-in-primary" | "merged";
/** One line Details says of the branch's git state; `warn` asks for attention. */
export type GitLine = { kind: GitLineKind; tone: "warn" | "muted"; text: string };

/** When something happened, in words: "5 min ago". */
export type RelativeTime = (at: string) => string;

/**
 * A teammate's row's git mark: their branch's review alone, from its owner's record, which the share that lets
 * the user read the session reads too. No amber dot, `↑n` or merge mark: what they haven't pushed or merged is about
 * their checkout, not the user's. Null without a review.
 */
export function teammateGitMark(review: BranchReview | null | undefined): BranchGitMark | null {
  return review ? { kind: "review", review, dot: false, label: reviewWords(review) } : null;
}

/** The words of a stored state's new commits on the remote, for Details and the Git page. */
export const NEW_COMMITS_WORDS = "The remote has commits this branch doesn't have. Pull to get them; if the branch has commits of its own, merge or rebase in its checkout instead.";

/**
 * A failed read of the remote in words a person can act on, with when it last succeeded: "Remote unavailable: the
 * GitHub grant was revoked. Last read 2 h ago." The error is the server's own sentence.
 */
export function remoteUnavailableWords(remote: BranchRemote, relative: RelativeTime): string {
  const why = remote.error ? `: ${remote.error.replace(/\.$/, "")}` : "";
  return `Remote unavailable${why}. ${remote.checkedAt ? `Last read ${relative(remote.checkedAt)}.` : "Not read yet."}`;
}

/**
 * What a session's Details says of its branch's git state: a branch the remote doesn't have, what isn't pushed and what
 * the remote has that the branch doesn't, a remote that couldn't be read with why and when it last was, and the merge
 * into the primary branch, unless the branch's review, which stands beside, says it (merged into that branch).
 */
export function branchGitLines(state: BranchRowState, relative: RelativeTime): GitLine[] {
  const git = state.git;
  if (!git) return [];
  const lines: GitLine[] = [];
  const remote: BranchRemote | null = git.remote;
  if (remote) {
    const work = unpushedWork(git);
    if (remote.state === "missing" && !mergedBranch(git)) lines.push({ kind: "missing", tone: "warn", text: "Not on the remote yet." });
    const unpushed = unpushedWords(work);
    if (unpushed) lines.push({ kind: "unpushed", tone: "warn", text: `${unpushed}.` });
    if ((remote.state === "behind" || remote.state === "diverged") && remote.behind)
      lines.push({
        kind: "behind",
        tone: "warn",
        text: `${remote.behind.toLocaleString()} behind: the remote has ${plural(remote.behind, "commit")} this branch doesn't have${remote.state === "diverged" ? "; with commits of its own, merge or rebase in its checkout" : ""}.`,
      });
    if (remote.state === "new_commits") lines.push({ kind: "new-commits", tone: "warn", text: NEW_COMMITS_WORDS });
    if (remote.error) lines.push({ kind: "unavailable", tone: "muted", text: remoteUnavailableWords(remote, relative) });
  } else {
    const away = notInPrimaryWords(state, git);
    if (away) lines.push({ kind: "not-in-primary", tone: "warn", text: `${away}.` });
  }
  const review = branchReviewOf(git);
  const said = review?.state === "merged" && (review.target === null || review.target === state.primaryBranch);
  if (fullyMerged(git) && !said) lines.push({ kind: "merged", tone: "muted", text: `Merged into ${primaryName(state)}.` });
  return lines;
}

/**
 * The Git page's remote line from the stored state, as the header over it has it (one record for every
 * surface): "2 not pushed · 3 behind the remote", "3 not pushed · Not on the remote yet" (a branch's commits past
 * the primary branch, as its Git button counts them), "New commits on the remote", with a read that failed and when
 * the remote was last read. Null while the state is unknown.
 */
export function remoteSummaryWords(state: BranchRowState, relative: RelativeTime): string | null {
  const remote = state.git?.remote;
  if (!state.git) return null;
  if (!remote) return "The project has no remote";
  const parts: string[] = [];
  if (remote.state === "missing") {
    const commits = unpushedWork(state.git)?.commits ?? 0;
    if (commits) parts.push(`${commits.toLocaleString()} not pushed`);
    parts.push("Not on the remote yet");
  } else if (remote.state === "in_step") parts.push("In step with the remote");
  else if (remote.state === "new_commits") parts.push("New commits on the remote");
  else if (remote.state === "unknown") {
    if (!remote.error) parts.push("The remote hasn't been read yet");
  } else {
    if (remote.ahead) parts.push(`${remote.ahead.toLocaleString()} not pushed`);
    if (remote.behind) parts.push(`${remote.behind.toLocaleString()} behind the remote`);
  }
  if (remote.error) parts.push(remoteUnavailableWords(remote, relative));
  return parts.join(" · ");
}
