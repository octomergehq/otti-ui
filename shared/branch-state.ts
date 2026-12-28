import { z } from "zod";
import { BUILT_IN_HOST_KIND_LOOKUP, type HostKindLookup } from "./git-host-kinds";
import { workItemRefOf, workItemShortLabel, type WorkItem } from "./work-items";

/**
 * A branch's state as the server stores it: whether it is the project's
 * primary branch, whether its own commits reached the primary branch, its own
 * work (commits past the primary branch, uncommitted files), how it stands
 * against the remote's branch of that name, and its review. The server
 * computes it when heads change and sends it through the change feed; no view
 * asks a git host for it.
 *
 * The core speaks neutral words: a review is a host's request to merge a
 * branch (a pull request, a merge request, a change), with the host's own
 * noun and label. `provider` names the git host provider that found it;
 * nothing here branches on a provider.
 */

export const BRANCH_REVIEW_STATES = ["draft", "open", "merged", "closed"] as const;
export type BranchReviewState = (typeof BRANCH_REVIEW_STATES)[number];
/** Who says the review is the branch's, most trusted first: the git host's
 * provider found it; a session of the branch attached its link as a work item
 * with the pull-request icon; or it was reported from outside (later,
 * `r5dctl review set`). */
export const BRANCH_REVIEW_SOURCES = ["provider", "session", "reported"] as const;
export type BranchReviewSource = (typeof BRANCH_REVIEW_SOURCES)[number];

/** The one review record of a branch. `state` is null
 * for a review r5d only knows by its link; `head` is the commit the provider
 * last saw it at; `checkedAt` is when it was last looked for. */
export const branchReviewSchema = z.object({
  source: z.enum(BRANCH_REVIEW_SOURCES),
  provider: z.string().nullable(),
  noun: z.string(),
  label: z.string(),
  url: z.string(),
  title: z.string().nullable(),
  state: z.enum(BRANCH_REVIEW_STATES).nullable(),
  target: z.string().nullable(),
  head: z.string().nullable(),
  checkedAt: z.string().nullable(),
});
export type BranchReview = z.infer<typeof branchReviewSchema>;

/**
 * A branch against the remote's branch of the same name:
 * - `missing`: the remote has no such branch;
 * - `in_step`: the same head;
 * - `ahead`, `behind`, `diverged`: commits one side has that the other lacks,
 *   counted in the server's copy of the project's history, which fetches
 *   commits pushed from outside r5d from the remote without file contents;
 * - `new_commits`: the remote's head is a commit the server's copy doesn't
 *   have and no fetch brought (not yet, or the remote can't leave file
 *   contents out of a fetch). The remote has commits the branch lacks;
 *   nothing is counted, neither behind nor not pushed (`ahead` and `behind`
 *   are null), until a Pull brings them. The header says "New commits on the
 *   remote"; Details in a chat's menu "The remote has commits this branch
 *   doesn't have. Pull to get them; if the branch has commits of its own, merge or rebase
 *   in its checkout instead." (`NEW_COMMITS_WORDS`);
 * - `unknown`: the remote's heads were not read yet, or every read so far
 *   failed, or the branch could not be compared (no history in storage yet,
 *   a failed comparison).
 */
export const BRANCH_REMOTE_STATES = ["missing", "in_step", "ahead", "behind", "diverged", "new_commits", "unknown"] as const;
export type BranchRemoteState = (typeof BRANCH_REMOTE_STATES)[number];
/** `checkedAt`: when the remote's heads were last read successfully;
 * `error`: why the latest read failed, while it did (the state is then the
 * one the last successful read gave). */
export const branchRemoteSchema = z.object({
  state: z.enum(BRANCH_REMOTE_STATES),
  ahead: z.number().int().nonnegative().nullable(),
  behind: z.number().int().nonnegative().nullable(),
  checkedAt: z.string().nullable(),
  error: z.string().nullable(),
});
export type BranchRemote = z.infer<typeof branchRemoteSchema>;

/**
 * A branch's stored state. `merged`: its own commits (those after the commit
 * it was created from) reached the primary branch; null while unknown, and
 * for the primary branch itself. `ownWork.commits`: commits past the primary
 * branch; `ownWork.uncommitted`: its checkout's synchronized files differ
 * from its head (`git status` is not clean); each null while unknown.
 * `remote` is null for a project without a remote. `computedAt` is when the
 * heads were last compared.
 */
export const branchStateSchema = z.object({
  primary: z.boolean(),
  merged: z.boolean().nullable(),
  ownWork: z.object({ commits: z.number().int().nonnegative().nullable(), uncommitted: z.boolean().nullable() }),
  remote: branchRemoteSchema.nullable(),
  review: branchReviewSchema.nullable(),
  computedAt: z.string().nullable(),
});
export type BranchState = z.infer<typeof branchStateSchema>;

/** Where a branch is in its life: `creating` (a creation in progress),
 * `archiving` and `deleting` (accepted, not finished), `deletion_failed`
 * (a deletion that stopped; retrying resumes it), `archived`, else `live`. */
export const BRANCH_LIFECYCLES = ["live", "creating", "archiving", "archived", "deleting", "deletion_failed"] as const;
export type BranchLifecycle = (typeof BRANCH_LIFECYCLES)[number];
export const branchLifecycleSchema = z.enum(BRANCH_LIFECYCLES);

/** The review a session's work items name: its last item with the
 * pull-request icon, on any host (a link counts by its icon). r5d doesn't know
 * its state. Where the URL's host has a kind (the host rules, `kindOf`: the
 * owner's), the review has the host's noun and label (a GitLab merge request
 * is `!12`); otherwise it is a "review" with the item's own short label. */
export function linkedReviewOf(items: readonly WorkItem[], kindOf: HostKindLookup = BUILT_IN_HOST_KIND_LOOKUP): Omit<BranchReview, "checkedAt"> | null {
  const item = [...items].reverse().find((entry) => entry.icon === "pull-request");
  if (!item) return null;
  const ref = workItemRefOf(item.url, kindOf);
  const review = ref?.type === "review" ? ref : null;
  return {
    source: "session",
    provider: null,
    noun: review?.noun ?? "review",
    label: review?.shortLabel ?? workItemShortLabel(item),
    url: item.url,
    title: item.title ?? null,
    state: null,
    target: null,
    head: null,
  };
}

/** The number in a review's label (`418` of `#418`, `12` of `!12`), or null. */
export function reviewLabelNumber(label: string): string | null {
  return /^[#!]([1-9][0-9]{0,9})$/.exec(label)?.[1] ?? null;
}

/** Whether `next` says something other than `previous`: anything but when
 * it was checked. Field by field: a record read back from the database has
 * its keys in another order. */
export function sameReview(previous: BranchReview | null | undefined, next: BranchReview | null | undefined): boolean {
  if (!previous || !next) return !previous && !next;
  const fields = ["source", "provider", "noun", "label", "url", "title", "state", "target", "head"] as const;
  return fields.every((field) => (previous[field] ?? null) === (next[field] ?? null));
}

const SOURCE_RANK: Record<BranchReviewSource, number> = { provider: 0, session: 1, reported: 2 };
/** Of several records of the same branch name (members' projects for one
 * repository, a team branch), the one to show: the most trusted source, then
 * the one checked most recently. */
export function preferredReview(records: ReadonlyArray<BranchReview | null | undefined>): BranchReview | null {
  return records
    .filter((record): record is BranchReview => !!record)
    .sort((left, right) => SOURCE_RANK[left.source] - SOURCE_RANK[right.source] || (right.checkedAt ?? "").localeCompare(left.checkedAt ?? ""))[0] ?? null;
}

/**
 * A branch's review as `branch.review_request` and the team integration API
 * carry it: the review record, with the fields integrations have always read.
 * `number` is the label's number, `status` the state
 * without its draft flag (`draft`), both null for a review known only by its
 * link; `targetBranch` and `headSha` repeat `target` and `head`.
 */
export const integrationReviewSchema = branchReviewSchema.extend({
  number: z.string().nullable(),
  status: z.enum(["open", "merged", "closed"]).nullable(),
  draft: z.boolean().nullable(),
  sourceBranch: z.string(),
  targetBranch: z.string().nullable(),
  headSha: z.string().nullable(),
});
export type IntegrationReview = z.infer<typeof integrationReviewSchema>;

export function integrationReviewOf(review: BranchReview, branchName: string): IntegrationReview {
  return {
    ...review,
    number: reviewLabelNumber(review.label),
    status: review.state === null ? null : review.state === "draft" ? "open" : review.state,
    draft: review.state === null ? null : review.state === "draft",
    sourceBranch: branchName,
    targetBranch: review.target,
    headSha: review.head,
  };
}

