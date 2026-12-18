/**
 * What the branch header and the branch page say of a branch's git state, from the branch's stored state (merged and
 * own work against the primary branch, the remote as the server last read it, a read that failed), which every surface
 * reads, so the header never contradicts the row or the Git page; and from the repository state the header reads for
 * the synced changes (a snapshot that may be stale). The header's Git button says it (`gitButtonState`); the Branches
 * page's Git column says its exceptions in words (`gitExceptions`): what the remote doesn't have, what it has that the
 * branch doesn't, new commits on the remote r5d couldn't count, a branch the remote doesn't have, a remote that
 * couldn't be read.
 */
import type { ChatHeaderRepositoryState } from "@/app/components/MobileChatHeader";
import { fullyMerged, mergedBranch, NEW_COMMITS_WORDS, remoteUnavailableWords, unpushedWork, type RelativeTime } from "@/app/sidebar/branch-state";
import type { BranchState } from "../../../shared/branch-state";

export type GitExceptionKind = "not-pushed" | "behind" | "new-commits" | "no-remote-branch" | "remote-unavailable" | "stale";

/** One exception the header shows: its words, its short form where the header is narrow, and what it means. */
export type GitException = {
  kind: GitExceptionKind;
  /** "2 not pushed", "3 behind", "No remote branch". */
  words: string;
  /** The number alone where the header is narrow ("2"), or nothing (the icon alone). */
  short: string | null;
  /** The tooltip and accessible name. */
  description: string;
  tone: "warn" | "muted";
};

export const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

/**
 * The git exceptions, in the header's order before its Git button and as the Branches page's Git
 * column says them: not pushed, behind, new commits on the remote, no remote branch, from the
 * stored state; then a remote whose latest read failed (the counts before it are the last good read's), with
 * why and when it was last read; then a repository snapshot that may be stale. A merged branch whose remote branch
 * is gone (hosts delete it with the merge) says nothing of it.
 */
export function gitExceptions(git: BranchState | null | undefined, repository: ChatHeaderRepositoryState | undefined, relative: RelativeTime): GitException[] {
  const exceptions: GitException[] = [];
  const remote = git?.remote;
  if (git && remote) {
    const ahead = remote.state === "ahead" || remote.state === "diverged" ? (remote.ahead ?? 0) : 0;
    const behind = remote.state === "behind" || remote.state === "diverged" ? (remote.behind ?? 0) : 0;
    if (ahead > 0)
      exceptions.push({
        kind: "not-pushed",
        words: `${ahead.toLocaleString()} not pushed`,
        short: ahead.toLocaleString(),
        description: `${plural(ahead, "commit")} ${ahead === 1 ? "isn't" : "aren't"} on the remote. Push from the Git page.`,
        tone: "warn",
      });
    if (behind > 0)
      exceptions.push({
        kind: "behind",
        words: `${behind.toLocaleString()} behind`,
        short: behind.toLocaleString(),
        description: `The remote has ${plural(behind, "commit")} this branch doesn't. ${remote.state === "diverged" ? "Merge or rebase in its checkout: the branch has commits of its own." : "Pull from the Git page."}`,
        tone: "warn",
      });
    if (remote.state === "new_commits")
      exceptions.push({ kind: "new-commits", words: "New commits on the remote", short: null, description: NEW_COMMITS_WORDS, tone: "warn" });
    if (remote.state === "missing" && !mergedBranch(git))
      exceptions.push({
        kind: "no-remote-branch",
        words: "No remote branch",
        short: null,
        description: "The remote has no branch of this name yet. Push it from the Git page.",
        tone: "warn",
      });
    if (remote.error) exceptions.push({ kind: "remote-unavailable", words: "Remote unavailable", short: null, description: remoteUnavailableWords(remote, relative), tone: "muted" });
  }
  if (repository && !repository.isLoading && repository.isStale) {
    const description = repository.error ? `Repository status may be stale: ${repository.error}` : (repository.staleReason ?? "Repository status may be stale");
    exceptions.push({ kind: "stale", words: "Stale", short: null, description, tone: "muted" });
  }
  return exceptions;
}

/**
 * What the header's Git button says of the branch: its icon; then what isn't pushed and what the
 * remote has, `↑2` and `↓3` in amber, as a row counts them; new commits on the remote that r5d couldn't count
 * are the down arrow without a number, where the count would stand, and nothing is counted beside it; then the
 * synced changes, `+148 −9`. A grey dot on the icon says that what shows may be out of date: a remote that couldn't be
 * read, or synced changes that may be stale or couldn't be read. Colour is never the only cue: the dot has
 * one meaning and one colour. A branch the remote doesn't have shows its commits past the primary branch as `↑n`,
 * and no dot: a new branch not on the remote yet is the normal start, which only the words say. Unlike a row, the
 * button counts while a session of the branch works. With nothing to say it is the icon and "Git".
 */
export type GitButtonState = {
  /** `↑n`: the commits the remote doesn't have (`unpushedWork`); 0 for none. */
  ahead: number;
  /** `↓n`: the commits the remote has that the branch doesn't (behind, diverged); 0 for none. */
  behind: number;
  /** `↓` alone: the remote has commits r5d couldn't count (`new_commits`). */
  newCommits: boolean;
  /** The synced changes; null while they load or when there are none. */
  changes: { files: number; additions: number; deletions: number } | null;
  /** The grey dot: what shows may be out of date. */
  dot: boolean;
  /** All of it in words, with the number of files: the tooltip, the accessible name and the phone menu's item. */
  words: string;
  /** The words after "Git: "; empty when there is nothing to say. */
  parts: string[];
};

export function gitButtonState(git: BranchState | null | undefined, repository: ChatHeaderRepositoryState | undefined, relative: RelativeTime): GitButtonState {
  const parts: string[] = [];
  let dot = false;
  const changes =
    repository && !repository.isLoading && !(repository.error && !repository.isStale) && repository.filesChanged > 0
      ? { files: repository.filesChanged, additions: repository.additions, deletions: repository.deletions }
      : null;
  if (changes) parts.push(`${plural(changes.files, "file")} changed, ${changes.additions.toLocaleString()} added, ${changes.deletions.toLocaleString()} removed`);
  const remote = git?.remote;
  const ahead = git ? (unpushedWork(git)?.commits ?? 0) : 0;
  const behind = remote && (remote.state === "behind" || remote.state === "diverged") ? (remote.behind ?? 0) : 0;
  const newCommits = remote?.state === "new_commits";
  if (ahead > 0) parts.push(`${plural(ahead, "commit")} not pushed`);
  if (behind > 0) parts.push(`${plural(behind, "commit")} behind the remote`);
  if (git && remote) {
    if (remote.state === "missing" && !mergedBranch(git)) parts.push("the remote has no branch of this name yet");
    if (newCommits) parts.push("new commits on the remote");
    if (remote.error) {
      parts.push(`remote unavailable: ${remote.error.replace(/\.$/, "")}, ${remote.checkedAt ? `last read ${relative(remote.checkedAt)}` : "not read yet"}`);
      dot = true;
    }
  }
  if (repository && !repository.isLoading) {
    if (repository.isStale) {
      parts.push("the synced changes may be out of date");
      dot = true;
    } else if (repository.error) {
      parts.push(`the synced changes couldn't be read: ${repository.error.replace(/\.$/, "")}`);
      dot = true;
    }
  }
  return { ahead, behind, newCommits, changes, dot, parts, words: parts.length ? `Git: ${parts.join("; ")}` : "Git" };
}

/**
 * A branch's git state in sentences, for the review popover's "none" case: against the remote, then against the
 * primary branch by its name, then the synced changes. Nothing is said that isn't known. `review` is what of it
 * concerns a review: the branch's own commits against the primary branch, which a review would hold. The header's
 * phone menu says only these beside "No pull request", since its Git item says the rest.
 */
export function gitStateSentences(input: {
  git: BranchState | null | undefined;
  hasRemote: boolean;
  primaryBranch: string | null | undefined;
  repository: ChatHeaderRepositoryState | undefined;
  relative: RelativeTime;
}): { all: string[]; review: string[] } {
  const { git, hasRemote, repository, relative } = input;
  const primary = input.primaryBranch ?? "the primary branch";
  const sentences: string[] = [];
  const review: string[] = [];
  const remote = git?.remote;
  if (!hasRemote) sentences.push("The project has no remote.");
  else if (remote) {
    if (remote.state === "missing") sentences.push("The branch isn't on the remote yet.");
    else if (remote.state === "in_step") sentences.push("The branch is pushed, in step with the remote.");
    else if (remote.state === "new_commits") sentences.push("The remote has commits this branch doesn't have.");
    else {
      if ((remote.state === "ahead" || remote.state === "diverged") && remote.ahead) sentences.push(`${plural(remote.ahead, "commit")} ${remote.ahead === 1 ? "isn't" : "aren't"} pushed.`);
      if ((remote.state === "behind" || remote.state === "diverged") && remote.behind) sentences.push(`The remote has ${plural(remote.behind, "commit")} the branch doesn't.`);
    }
    if (remote.error) sentences.push(`${remoteUnavailableWords(remote, relative)}`);
  }
  if (git && !git.primary) {
    const commits = git.ownWork.commits;
    if (fullyMerged(git)) review.push(`It is merged into ${primary}.`);
    else if (git.merged && commits) review.push(`It was merged into ${primary}, and has ${plural(commits, "commit")} since.`);
    else if (commits) review.push(`It has ${plural(commits, "commit")} that ${commits === 1 ? "isn't" : "aren't"} in ${primary}.`);
    else if (commits === 0) review.push(`It has no commits that aren't in ${primary}.`);
    sentences.push(...review);
  }
  if (repository && !repository.isLoading && !(repository.error && !repository.isStale) && repository.filesChanged > 0)
    sentences.push(`${plural(repository.filesChanged, "file")} changed, not committed: +${repository.additions.toLocaleString()} −${repository.deletions.toLocaleString()}.`);
  return { all: sentences, review };
}
