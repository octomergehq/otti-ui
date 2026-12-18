/**
 * A branch's review as its header, its page and the project's Branches page
 * draw it: the branch's one review record, which the server keeps with its
 * stored state, and its sessions' links:
 *
 * - `provider`: a review the provider found, with its state (the record's
 *   `provider` source). It comes first: it is the most trusted.
 * - `link`: a session's work item with the pull request icon. The agent that
 *   opened a review on any host attaches its URL (`r5dctl session work-items
 *   add`); it is labelled as `shared/work-items.ts` labels it, and its state
 *   is unknown. The client knows which session linked it (the record doesn't),
 *   and also reads the open chat's and teammates' sessions; the record's own
 *   link (`session` source) stands in where the client has no sessions.
 *
 * A branch without either has none. Everything here is display data: an
 * item's URL is only ever opened as a link.
 */
import { relabelWorkItem, uniqueWorkItems, workItemRefOf, workItemShortLabel, type WorkItem } from "../../../shared/work-items";
import type { BranchReview } from "../../../shared/branch-state";
import { GIT_PROVIDER_DESCRIPTORS, type GitProviderDescriptor, type GitProviderId } from "../../../shared/git-providers";
import { BUILT_IN_HOST_KIND_LOOKUP, gitHostReviewNoun, type HostKindLookup } from "../../../shared/git-host-kinds";

export type BranchReviewState = "draft" | "open" | "merged" | "closed";

export type BranchReviewView =
  | {
      kind: "link";
      /** What the host calls a review: its provider's noun ("pull request"), else its host kind's ("merge request"),
       * else "review". */
      noun: string;
      /** The item's label (`acme/api#418`, `git.acme.internal/infra/-/merge_requests/12`). */
      label: string;
      /** The compact label (`#418`, `!12`). */
      shortLabel: string;
      url: string;
      title: string | null;
      /** The session whose work item it is, and its owner's name when it is a teammate's. */
      session: { id: string; name: string; ownerName: string | null } | null;
    }
  | {
      kind: "provider";
      noun: string;
      label: string;
      shortLabel: string;
      url: string;
      title: string | null;
      state: BranchReviewState;
      /** The provider's name, for "Open on GitHub"; the review's host where r5d has no provider for it. */
      provider: string;
      /** The branch it merges into, when known. */
      target: string | null;
      checkedAt: string | null;
    };

/** A session whose work items may name the branch's review. */
export type ReviewSourceSession = {
  id: string;
  name: string;
  updatedAt: string;
  workItems?: readonly WorkItem[] | null;
  /** Set on a teammate's session: whose it is. */
  ownerName?: string | null;
};

/** The remote a review's noun depends on: its provider and its host. */
export type ReviewRemote = { provider: string | null; host: string | null } | null | undefined;

/** What `getSettings` says of the git providers and host rules (`useGitProviders()`). */
export type ReviewWords = { providers: readonly GitProviderDescriptor[] | undefined; kindOf: HostKindLookup };

/** The offered provider of a remote that has reviews, or null. */
export function reviewProvider(remote: ReviewRemote, words: Pick<ReviewWords, "providers">): GitProviderDescriptor | null {
  const provider = remote?.provider ? words.providers?.find((candidate) => candidate.id === remote.provider) : undefined;
  return provider?.reviews ? provider : null;
}

/** What the host calls a review: the remote's offered provider's noun ("pull request"), else the
 * kind its host has by the host rules ("merge request" on a GitLab), else the neutral "review". */
export function reviewNoun(remote: ReviewRemote, words: ReviewWords): string {
  if (!remote) return "review";
  const provider = reviewProvider(remote, words);
  if (provider?.reviews) return provider.reviews.noun;
  return gitHostReviewNoun(remote.host ? words.kindOf(remote.host) : null);
}

/** "Pull request", "Review": the noun at the start of a sentence or a heading. */
export function capitalized(noun: string): string {
  return noun ? `${noun.charAt(0).toUpperCase()}${noun.slice(1)}` : noun;
}

const newestFirst = (left: ReviewSourceSession, right: ReviewSourceSession) => right.updatedAt.localeCompare(left.updatedAt);

/**
 * The branch's review from its sessions' links: each session's last work item
 * with the pull request icon (as the server's record takes it), looking at
 * `preferredSessionId` first (the chat that is open), then the owner's own
 * sessions by latest activity, then teammates' sessions on the same branch,
 * which share its remote branch and so its review.
 */
export function reviewFromLinks(
  input: { own: readonly ReviewSourceSession[]; teammates?: readonly ReviewSourceSession[]; preferredSessionId?: string | null },
  noun: string,
  kindOf: HostKindLookup = BUILT_IN_HOST_KIND_LOOKUP,
): BranchReviewView | null {
  const own = [...input.own].sort(newestFirst);
  const preferred = input.preferredSessionId ? own.filter((session) => session.id === input.preferredSessionId) : [];
  const ordered = [...preferred, ...own.filter((session) => session.id !== input.preferredSessionId), ...[...(input.teammates ?? [])].sort(newestFirst)];
  for (const session of ordered) {
    const found = [...(session.workItems ?? [])].reverse().find((candidate) => candidate.icon === "pull-request");
    if (!found) continue;
    // Labelled and named as its host does where the host rules know it (`!12`, "merge request").
    const item = relabelWorkItem(found, kindOf);
    const ref = workItemRefOf(item.url, kindOf);
    return {
      kind: "link",
      noun: ref?.type === "review" ? ref.noun : noun,
      label: item.label,
      shortLabel: workItemShortLabel(item),
      url: item.url,
      title: item.title ?? null,
      session: { id: session.id, name: session.name, ownerName: session.ownerName ?? null },
    };
  }
  return null;
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname || null;
  } catch {
    return null;
  }
}

/** A provider's name for "Open on …" (its descriptor's: "GitHub"); else the provider whose host the URL is on; else
 * the URL's host. */
function providerNameOf(provider: string | null, url: string): string {
  if (provider && provider in GIT_PROVIDER_DESCRIPTORS) return GIT_PROVIDER_DESCRIPTORS[provider as GitProviderId].name;
  const host = hostOf(url);
  return Object.values(GIT_PROVIDER_DESCRIPTORS).find((descriptor) => descriptor.host && descriptor.host === host)?.name ?? host ?? "the host";
}

/** The branch's stored review record as the header draws it: with its state, the provider's; without, a link. */
export function reviewFromRecord(record: BranchReview): BranchReviewView {
  const base = { noun: record.noun, label: record.label, shortLabel: record.label, url: record.url, title: record.title };
  if (record.state === null) return { kind: "link", ...base, session: null };
  return {
    kind: "provider",
    ...base,
    state: record.state,
    provider: providerNameOf(record.provider, record.url),
    target: record.target,
    checkedAt: record.checkedAt,
  };
}

/**
 * The review a branch shows: the provider's (the stored record with a state) first; then a link of its sessions as
 * the client reads them (`reviewFromLinks`, which names the session); then the stored record's own link.
 */
export function branchReviewView(record: BranchReview | null | undefined, linked: BranchReviewView | null): BranchReviewView | null {
  if (record && record.state !== null) return reviewFromRecord(record);
  return linked ?? (record ? reviewFromRecord(record) : null);
}

/** The links a header lists: each URL once, without the one that is the branch's review (it is the review chip). */
export function headerLinks(items: readonly WorkItem[], review: BranchReviewView | null): WorkItem[] {
  return uniqueWorkItems(items).filter((item) => item.url !== review?.url);
}

/** The words of a review's state, for its chip and popover. */
export const REVIEW_STATE_WORDS: Record<BranchReviewState, string> = { draft: "Draft", open: "Open", merged: "Merged", closed: "Closed" };
