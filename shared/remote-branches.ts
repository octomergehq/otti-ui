import { z } from "zod";
import { branchReviewSchema } from "./branch-state";
import { gitBranchNameProblem, shownBranchName, utf8Length } from "@ricsam/r5d-api/branch-names";

/**
 * A project's remote branches: the branches of the project's remote that r5d has no branch of, live or archived, as
 * the server last read them, with what a list of them shows: each one's head, its last commit (who, when, the first
 * line of its message), whether its commits are all in the primary branch, and its newest review where the remote's
 * provider has reviews. Continuing one adds it to r5d under its own name, so that Pull and Push go to the same branch
 * on the remote.
 */

/** How a list is filtered: branches with commits the primary branch lacks and no merged or closed review (the
 * default), branches with a review, or all of them. */
export const REMOTE_BRANCH_FILTERS = ["not_merged", "review", "all"] as const;
export type RemoteBranchFilter = (typeof REMOTE_BRANCH_FILTERS)[number];
export const remoteBranchFilterSchema = z.enum(REMOTE_BRANCH_FILTERS);

/** A branch's last commit: who made it (`author`, and `login` where the host names an account), when it was
 * committed (`date`) and the first line of its message, each null where unknown. */
export const remoteBranchCommitSchema = z.object({
  author: z.string().nullable(),
  login: z.string().nullable(),
  date: z.string().nullable(),
  message: z.string().nullable(),
});
export type RemoteBranchCommit = z.infer<typeof remoteBranchCommitSchema>;

/** A review as its provider describes it: the branch's review record (shared/branch-state.ts) but for who says so
 * and when it was checked. */
export const remoteBranchReviewSchema = branchReviewSchema.omit({ source: true, checkedAt: true });
export type RemoteBranchReview = z.infer<typeof remoteBranchReviewSchema>;

/** One remote branch as the list stores it. `commit` is null until its commit is known (an SSH or HTTPS remote's
 * commits are fetched without file contents a few at a time); `merged` is null while unknown. */
export const remoteBranchSchema = z.object({
  name: z.string(),
  head: z.string(),
  commit: remoteBranchCommitSchema.nullable(),
  merged: z.boolean().nullable(),
  review: remoteBranchReviewSchema.nullable(),
});
export type RemoteBranch = z.infer<typeof remoteBranchSchema>;

/** A remote branch as the API answers it: whether r5d accepts its name today (the UI shows no special case: a
 * refusal says why where it happens), its page on the host, where r5d knows how to link it, and whether the list
 * describes it (`described` false: one of the remote's branches past those the list describes, found by its name,
 * whose last commit r5d hasn't read). */
export const remoteBranchViewSchema = remoteBranchSchema.extend({
  nameAccepted: z.boolean(),
  url: z.string().nullable(),
  described: z.boolean(),
});
export type RemoteBranchView = z.infer<typeof remoteBranchViewSchema>;

/** The project's remote as the list names it: its provider, how messages name it ("GitHub", or the SSH or HTTPS
 * host), what its host calls a review, and the repository's page where r5d can link it. */
export const remoteBranchRemoteSchema = z.object({
  provider: z.string(),
  name: z.string(),
  reviewNoun: z.string(),
  url: z.string().nullable(),
  /** Whether the list carries reviews (a provider with them, GitHub's); elsewhere a branch's review is the link a
   * session attaches once it is in r5d. */
  reviews: z.boolean(),
});
export type RemoteBranchRemote = z.infer<typeof remoteBranchRemoteSchema>;

export const remoteBranchListSchema = z.object({
  /** Null for a project without a remote: there is nothing to list. */
  remote: remoteBranchRemoteSchema.nullable(),
  primaryBranch: z.string().nullable(),
  /** When the list was last read from the remote; null: not read yet. */
  readAt: z.string().nullable(),
  /** Why the latest read failed, while it did (the list is then the last one read), when, and when a rate limit
   * lets the remote be asked again. */
  error: z.object({ message: z.string(), at: z.string(), retryAt: z.string().nullable() }).nullable(),
  /** A read is asked for or under way: what it finds comes through the change feed. */
  reading: z.boolean(),
  /** The remote's branches r5d had no branch of at the last read, all of them, less those r5d has since; the list
   * describes `kept` of them (the newly pushed first, then the newest), and its query finds any of them by name. */
  total: z.number().int().nonnegative(),
  kept: z.number().int().nonnegative(),
  /** Of the kept branches r5d still has no branch of: those not merged (the default filter), those with a review,
   * and all of them. */
  counts: z.object({ notMerged: z.number().int().nonnegative(), review: z.number().int().nonnegative(), all: z.number().int().nonnegative() }),
  /** Branches whose commit is not known yet (fetched a few at a time from a remote without an API). */
  pending: z.number().int().nonnegative(),
  /** While the list hasn't read every branch's last commit: how many of the `of` branches the last read knew it of.
   * Until it has read them all, a list of more branches than it describes may not hold the newest, and its rows
   * without a commit fill in as it reads them. Null once it has read them all (or before a read said). */
  progress: z.object({ read: z.number().int().nonnegative(), of: z.number().int().nonnegative() }).nullable(),
  /** How many match the filter and the query; `branches` holds the first of them, newest first. */
  matched: z.number().int().nonnegative(),
  branches: z.array(remoteBranchViewSchema),
});
export type RemoteBranchList = z.infer<typeof remoteBranchListSchema>;

/** Where a branch continued from the remote starts: the remote's branch of a name, or a pull request's head
 * (`pull/<n>/head`, a fork's pull request), which starts a branch of another name. */
export const remoteBranchSourceSchema = z.object({
  type: z.literal("remote"),
  branchName: z.string().min(1),
  pullRequest: z.number().int().positive().optional(),
});
export type RemoteBranchSource = z.infer<typeof remoteBranchSourceSchema>;

/** Bytes of a branch name a list keeps or a lookup asks for, at most: what most file systems allow a file name, which
 * git's loose refs are. */
export const REMOTE_BRANCH_NAME_BYTES = 255;

/** Whether a branch name is one git takes as a branch (`gitBranchNameProblem`, the branch-name module every r5d
 * surface shares, `@ricsam/r5d-api/branch-names`) of at most 255 bytes: what a list keeps of a remote's heads, what a
 * lookup asks the remote for, and what a branch may start from. r5d's own rule for its branches is narrower
 * (`branchNameProblem`). */
export function plausibleGitBranchName(name: string): boolean {
  return utf8Length(name) <= REMOTE_BRANCH_NAME_BYTES && gitBranchNameProblem(name) === null;
}

/** Why a remote source can't be one, or null: a pull request's is its head's ref (`pull/<n>/head`), a branch's a name
 * git takes (`plausibleGitBranchName`; r5d's own rule applies to the new branch, not to where it starts). */
export function remoteSourceProblem(source: RemoteBranchSource): string | null {
  if (source.pullRequest !== undefined) return source.branchName === `pull/${source.pullRequest}/head` ? null : `A pull request's source branch is pull/${source.pullRequest}/head, not ${source.branchName}`;
  if (plausibleGitBranchName(source.branchName)) return null;
  const problem = gitBranchNameProblem(source.branchName) ?? `is ${utf8Length(source.branchName)} bytes long in UTF-8, over the ${REMOTE_BRANCH_NAME_BYTES} a remote's branch may have`;
  return `Source branch name ${shownBranchName(source.branchName)} ${problem}, which git doesn't accept for a branch`;
}

/** What a pasted link (or a branch name looked up) names: a branch of the project's remote, or a review of the
 * project's repository, and the branch to continue: its name in r5d, where it starts, and whether r5d has a branch
 * of that name. A fork's pull request starts a branch of another name in the project's repository (`fork`):
 * pushes go there, not to the pull request. `problem` says why there is nothing to continue. */
export const remoteBranchLinkSchema = z.object({
  kind: z.enum(["branch", "review"]),
  review: remoteBranchReviewSchema.extend({ number: z.number().int().positive(), author: z.string().nullable() }).nullable(),
  branch: z
    .object({
      name: z.string(),
      source: remoteBranchSourceSchema,
      head: z.string().nullable(),
      inR5d: z.enum(["live", "archived"]).nullable(),
      fork: z.object({ repository: z.string(), branch: z.string() }).nullable(),
      /** The list's facts of the branch, when the list holds it. */
      facts: remoteBranchViewSchema.nullable(),
    })
    .nullable(),
  problem: z.string().nullable(),
});
export type RemoteBranchLink = z.infer<typeof remoteBranchLinkSchema>;

/** Whether a review is over: merged or closed. */
export const reviewSettled = (review: RemoteBranchReview | null | undefined) => review?.state === "merged" || review?.state === "closed";

/** Whether a branch's work ended with its review: merged or closed at the branch's head (or at a head the provider
 * didn't say). A review merged or closed at an earlier commit, or one of an earlier branch of the same name (a host
 * associates reviews by the branch's name), doesn't end a branch that moved on since. */
export const reviewSettledAtHead = (branch: Pick<RemoteBranch, "head" | "review">) =>
  reviewSettled(branch.review) && (!branch.review?.head || branch.review.head === branch.head);

/** The default filter: commits the primary branch lacks (or not known yet), and no review merged or closed at the
 * branch's head (`reviewSettledAtHead`). */
export function remoteBranchNotMerged(branch: Pick<RemoteBranch, "head" | "merged" | "review">): boolean {
  return branch.merged !== true && !reviewSettledAtHead(branch);
}

export function remoteBranchMatches(branch: Pick<RemoteBranch, "head" | "merged" | "review">, filter: RemoteBranchFilter): boolean {
  return filter === "all" || (filter === "review" ? !!branch.review : remoteBranchNotMerged(branch));
}

/** Newest first where the last commit's date is known, then by name. */
export function compareRemoteBranches(left: Pick<RemoteBranch, "name" | "commit">, right: Pick<RemoteBranch, "name" | "commit">): number {
  const leftDate = left.commit?.date ? Date.parse(left.commit.date) : Number.NaN;
  const rightDate = right.commit?.date ? Date.parse(right.commit.date) : Number.NaN;
  const leftKnown = Number.isFinite(leftDate), rightKnown = Number.isFinite(rightDate);
  if (leftKnown && rightKnown && leftDate !== rightDate) return rightDate - leftDate;
  if (leftKnown !== rightKnown) return leftKnown ? -1 : 1;
  return left.name < right.name ? -1 : left.name > right.name ? 1 : 0;
}

/** Names a fork's work often comes from: a pull request from one is named after its title instead. */
const DEFAULT_LIKE = new Set(["main", "master", "trunk", "develop", "development", "dev", "default", "patch-1"]);
const FORK_BRANCH_MAX = 45;

/**
 * The name r5d proposes for a branch started from a fork's pull request: `pr/<number>-<words>`, the
 * words those of the fork's branch (`fix-typo` → `pr/412-fix-typo`), or of the pull request's title where the fork
 * worked on a default-like branch, lowercase letters and digits joined by hyphens, at most 45 characters, so it is a
 * name the web gives new branches.
 */
export function forkBranchName(number: number, forkBranch: string, title: string | null): string {
  const words = (value: string) =>
    value.slice(0, 200).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const own = forkBranch.split("/").at(-1) ?? forkBranch;
  const chosen = DEFAULT_LIKE.has(own.toLowerCase()) || !words(own).length ? words(title ?? "") : words(own);
  const base = `pr/${number}`;
  let name = base;
  for (const word of chosen) {
    const next = `${name}-${word}`;
    if (next.length > FORK_BRANCH_MAX) break;
    name = next;
  }
  return name;
}

/** The fields a list keeps of a text: one line, at most `max` characters. */
export function clippedLine(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const line = value.split("\n", 1)[0]!.replace(/\s+/g, " ").trim();
  if (!line) return null;
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}
