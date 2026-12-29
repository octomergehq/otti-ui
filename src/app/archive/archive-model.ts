/**
 * What the archive UI shows and sends, kept apart from its components: the
 * shapes of the archive routes' answers, the wording of sizes, dates and who archived,
 * and the requests, which run in the request like a branch deletion and are
 * asked again with the same body while their answer is lost (a repeat
 * continues the same archive, unarchive or deletion and answers its outcome).
 */
import { queryClient, type client } from "@/api/client";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { lostAnswerReason, repeatWhileOutcomeUnknown } from "@/api/request-outcome";
import { refreshProjectFolders } from "@/app/folders/folders";
import type { FileTotals } from "@ricsam/r5d-api/workspace-counting";

type BranchListPayload = Awaited<ReturnType<typeof client.getProjectBranches>>["payload"];
/** An archived branch as a project's branch list reports it (`archived`). */
export type ArchivedBranchRow = NonNullable<BranchListPayload["archived"]>[number];
/** A live branch as a project's branch list reports it (`branches`). */
export type LiveBranchRow = BranchListPayload["branches"][number];
type PreviewPayload = Awaited<ReturnType<typeof client.previewProjectBranchArchives>>["payload"];
export type ArchivePreview = PreviewPayload;
export type ArchivePreviewBranch = PreviewPayload["branches"][number];
/** A process still running in a branch's checkout, which archiving stops. */
export type ArchivePreviewProcess = ArchivePreviewBranch["processes"][number];
/** What an archive takes out of the workspace's limits, each file once (`archiveFrees`): exact, or at least
 * that much (`atLeast`) where no preview answered it for exactly the archived branches. */
export type ArchiveFrees = FileTotals & { atLeast: boolean };
export type BranchArchiveResult = Awaited<ReturnType<typeof client.archiveProjectBranches>>["payload"]["results"][number];
export type BranchRestoreResult = Awaited<ReturnType<typeof client.unarchiveProjectBranches>>["payload"]["results"][number];
export type ProjectArchiveResult = Awaited<ReturnType<typeof client.archiveProject>>["payload"];
export type ProjectUnarchiveResult = Awaited<ReturnType<typeof client.unarchiveProject>>["payload"];

/** A live branch to archive: its incarnation, so a same-name replacement is never archived for it. */
export type ArchiveBranchTarget = { projectId: string; projectSlug: string; branchName: string; branchId: string };
/** An archived branch: its archived incarnation, with what it holds. */
export type ArchivedBranchTarget = {
  projectId: string;
  projectSlug: string;
  branchName: string;
  archivedId: string;
  files: number;
  bytes: number;
  sessionCount?: number;
  subagentCount?: number;
};
export type ProjectTarget = { id: string; slug: string };

export function archivedBranchTarget(project: ProjectTarget, branch: ArchivedBranchRow): ArchivedBranchTarget {
  return {
    projectId: project.id,
    projectSlug: project.slug,
    branchName: branch.branchName,
    archivedId: branch.id,
    files: branch.files,
    bytes: branch.bytes,
    sessionCount: branch.sessionCount,
    subagentCount: branch.subagentCount,
  };
}

/** How many chats are on the archived branches, and how many sub-agents worked on them. */
export function heldBy(branches: ReadonlyArray<Pick<ArchivedBranchRow, "sessionCount" | "subagentCount">>): { chats: number; subagents: number } {
  const sessions = branches.reduce((sum, branch) => sum + (branch.sessionCount ?? 0), 0);
  const subagents = branches.reduce((sum, branch) => sum + (branch.subagentCount ?? 0), 0);
  return { chats: sessions - subagents, subagents };
}

/** A project that is archived (its branches all are), as the project list reports it; one being archived is still live. */
export function isArchivedProject(project: { archive?: { status: "pending" | "archived" } | null }): boolean {
  return project.archive?.status === "archived";
}

const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
export const countFiles = (count: number) => plural(count, "file");
export const countBranches = (count: number) => plural(count, "branch", "branches");
export const countSchedules = (count: number) => plural(count, "schedule");
export const countProcesses = (count: number) => plural(count, "process", "processes");

/** "12.3 MiB": a size in binary units, as the workspace limits count them. */
export function formatSize(bytes: number): string {
  const units = ["bytes", "KiB", "MiB", "GiB", "TiB"];
  let amount = bytes;
  let unit = 0;
  while (amount >= 1024 && unit < units.length - 1) {
    amount /= 1024;
    unit++;
  }
  if (unit === 0) return `${amount.toLocaleString()} ${amount === 1 ? "byte" : "bytes"}`;
  return `${amount >= 100 || Number.isInteger(amount) ? amount.toFixed(0) : amount.toFixed(1)} ${units[unit]}`;
}

/** "11 Nov", with the year when it is not this year's. */
export function formatDay(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  const thisYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(thisYear ? {} : { year: "numeric" }) });
}

/** Who archived it, as its banner and the Archived view say: you, a member of your team (in a team's own project), or an
 * agent (`archivedBy` names its session). */
export function archivedByLabel({ archivedBy, archivedByName }: { archivedBy: string; archivedByName?: string }, userId: string | null | undefined): string {
  if (userId && archivedBy === `user:${userId}`) return "you";
  return archivedBy.startsWith("user:") ? (archivedByName ?? "a person") : "an agent";
}

/** A team's archive of a session, or of its branch: which team, when, and who
 * archived it (null once their account is gone). */
export type TeamArchiveView = { team: { name: string }; scope: "session" | "branch"; archivedAt: string; archivedBy: { name: string } | null };

/** "Archived for Acme by Sam Lee, Nov 24": a team's archive of a session or of its branch, as the sharing
 * popover and the Archived page say it. `when` words its date (the day, by default). */
export function teamArchiveLabel(archive: TeamArchiveView, when: (value: string) => string = formatDay): string {
  return `Archived for ${archive.team.name}${archive.scope === "branch" ? " with its branch" : ""}${archive.archivedBy ? ` by ${archive.archivedBy.name}` : ""}, ${when(archive.archivedAt)}`;
}

/** The most branches one archive, unarchive or deletion request names: the API's bound. */
export const ARCHIVE_REQUEST_LIMIT = 100;

/** The requests for branches of several projects: one per project, of at most 100 branches each. */
export function requestsByProject<T extends { projectId: string }>(items: readonly T[]): Array<{ projectId: string; items: T[] }> {
  const byProject = new Map<string, T[]>();
  for (const item of items) byProject.set(item.projectId, [...(byProject.get(item.projectId) ?? []), item]);
  return [...byProject].flatMap(([projectId, projectItems]) =>
    Array.from({ length: Math.ceil(projectItems.length / ARCHIVE_REQUEST_LIMIT) }, (_, index) => ({
      projectId,
      items: projectItems.slice(index * ARCHIVE_REQUEST_LIMIT, (index + 1) * ARCHIVE_REQUEST_LIMIT),
    })),
  );
}

/**
 * Sends an archive, unarchive or deletion request, and sends it again while
 * its answer is lost (a network error, the edge's 502 or 504, a 503 such as
 * `operation_continues` that does not say nothing changed). Each request
 * names exact incarnations, so a repeat continues the same operation and
 * answers its outcome. `onRetry` hears why an answer was lost, for the
 * dialog's progress line.
 */
export const sendArchiveRequest = <T>(send: () => Promise<T>, onRetry?: (reason: string) => void) =>
  repeatWhileOutcomeUnknown(send, onRetry ? { onRepeat: (error) => onRetry(lostAnswerReason(error)) } : {});

/** The progress line while a request whose answer was lost is asked again. */
export const archiveRetryText = (reason: string, what: string) => `No answer yet (${reason}). Asking again with the same request, which continues the same ${what}.`;

/**
 * Storage without archive records (`storage-workspace-archives-v1`): the
 * server refuses every archive and unarchive with this code (503), and the
 * preview refuses each branch with it, until its storage is upgraded.
 */
export const ARCHIVES_UNAVAILABLE = "storage_upgrade_required";
export const ARCHIVES_UNAVAILABLE_MESSAGE = "Archiving isn't available on this server yet: its storage needs an upgrade first. Nothing was changed.";

/** A refusal's wording: the server's reason, or that archiving isn't available here yet. */
export function refusalMessage(refusal: { error: string; code?: string | null }): string {
  return refusal.code === ARCHIVES_UNAVAILABLE ? ARCHIVES_UNAVAILABLE_MESSAGE : refusal.error;
}

/** A failed request's wording, as apiErrorMessage words it, or that archiving isn't available here yet. */
export function archiveErrorMessage(error: unknown, fallback: string): string {
  return apiErrorCode(error) === ARCHIVES_UNAVAILABLE ? ARCHIVES_UNAVAILABLE_MESSAGE : apiErrorMessage(error, fallback);
}

/**
 * Refreshes what an archive, unarchive or deletion changes: the projects'
 * branch and chat lists (archived branches leave `branches` for `archived`,
 * their conversations become read-only), the project list (a project's
 * archive), Latest, the branches' Git pages, Settings → Usage (the
 * workspace and the archive quota), and the Archived page's sessions
 * (a session archived on its own says whether its branch is archived
 * too, and a deleted branch's leave). In the background: the dialog shows
 * the outcome from the answer at once. The change feed's `branches` family
 * refreshes them too, on every device, also once an archive or unarchive
 * that answered `pending` completes.
 *
 * A deleted branch's own queries (its Git state, diff and history, keyed
 * `[name, projectId, branchName, …]`) are not read again: its page may
 * still be mounted while the app moves to the project's Branches, and the
 * server answers 404 for a branch that is gone. Those nothing shows any more
 * leave the cache now; those still shown are only marked stale, so they go
 * with the page that leaves.
 */
export function refreshAfterArchiveChange(projectIds: Iterable<string>, deleted: ReadonlyArray<{ projectId: string; branchNames: readonly string[] }> = []) {
  const ids = [...new Set(projectIds)];
  const gone = new Map<string, Set<string>>();
  for (const { projectId, branchNames } of deleted) for (const branchName of branchNames) gone.set(projectId, (gone.get(projectId) ?? new Set()).add(branchName));
  const isGone = (projectId: string, queryKey: readonly unknown[]) => typeof queryKey[2] === "string" && (gone.get(projectId)?.has(queryKey[2]) ?? false);
  const branchQueries = ["getProjectBranchRepositoryState", "getProjectBranchRepositoryDiff", "getProjectBranchRepositoryHistory"];
  for (const projectId of gone.keys())
    for (const name of branchQueries) {
      queryClient.removeQueries({ queryKey: [name, projectId], predicate: (query) => isGone(projectId, query.queryKey) && query.getObserversCount() === 0 });
      void queryClient.invalidateQueries({ queryKey: [name, projectId], predicate: (query) => isGone(projectId, query.queryKey), refetchType: "none" });
    }
  return Promise.all([
    ...ids.flatMap((projectId) => [
      ...["getProjectBranches", "getProjectChats", "getProject", "getProjectUsage"].map((name) => queryClient.invalidateQueries({ queryKey: [name, projectId] })),
      ...branchQueries.map((name) => queryClient.invalidateQueries({ queryKey: [name, projectId], predicate: (query) => !isGone(projectId, query.queryKey) })),
    ]),
    queryClient.invalidateQueries({ queryKey: ["getProjects"] }),
    refreshProjectFolders(),
    queryClient.invalidateQueries({ queryKey: ["getRecentChats"] }),
    queryClient.invalidateQueries({ queryKey: ["getUnseenChats"] }),
    queryClient.invalidateQueries({ queryKey: ["getUsage"] }),
    queryClient.invalidateQueries({ queryKey: ["getUsageByProject"] }),
    queryClient.invalidateQueries({ queryKey: ["getArchivedSessions"] }),
  ]);
}

/** How long a live branch has had no conversation, for the Archived view's suggestions. */
export const IDLE_SUGGESTION_DAYS = 30;
export function isIdleBranch(branch: Pick<LiveBranchRow, "lastSessionAt" | "createdAt">, now = Date.now()): boolean {
  const last = Date.parse(branch.lastSessionAt ?? branch.createdAt);
  return Number.isFinite(last) && now - last >= IDLE_SUGGESTION_DAYS * 24 * 60 * 60 * 1000;
}
