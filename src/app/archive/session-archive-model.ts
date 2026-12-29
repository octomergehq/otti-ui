/**
 * Archiving a session in the app, apart from its components:
 * the requests, what refreshes after them, and what follows an answer: the toast (Undo, Show in Archived, Archive
 * branch…) and the dialogs a conversation at work or an archived branch asks for. `useSessionArchive`
 * (session-archive.tsx) runs these flows from the app's controls; the dialogs (session-archive-dialogs.tsx) live in
 * `ArchiveDialogsProvider`, which runs them too.
 *
 * Teams: the owner's archive is theirs alone. A conversation the user's teams read stays on
 * their pages and in teammates' lists, frozen, until a team archives it, so the toast says "Archived for you", names
 * the teams that still list it and offers "Also archive for <team>", the team's own archive of it.
 */
import { useCallback } from "react";
import { useRouter } from "@richie-router/react";
import { Archive, Undo2, Users } from "lucide-react";
import { client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { toast, type ToastAction } from "@/components/ui/toast";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { countChats } from "@/app/chat-counts";
import { mergedBranch } from "@/app/sidebar/branch-state";
import type { SessionArchivePreview, SessionArchiveResult, SessionArchiveView, SessionUnarchiveResult } from "../../../contract";
import type { ArchiveDialogRequest } from "./archive-dialogs";
import { teamArchivePath } from "../../../shared/teams";
import { archiveErrorMessage, archivedByLabel, formatDay, sendArchiveRequest } from "./archive-model";

export type { SessionArchivePreview, SessionArchiveResult, SessionArchiveView, SessionUnarchiveResult };

/** The most sessions one archive or unarchive request names: the API's bound. */
const SESSION_REQUEST_LIMIT = 100;

export const chunks = <T>(items: readonly T[]) =>
  Array.from({ length: Math.ceil(items.length / SESSION_REQUEST_LIMIT) }, (_, index) => items.slice(index * SESSION_REQUEST_LIMIT, (index + 1) * SESSION_REQUEST_LIMIT));
export const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
/** A session's name in quotes, as the toasts and dialogs say it. */
export const quoted = (name: string | null | undefined) => (name?.trim() ? `“${name.trim()}”` : "This chat");
/** "Acme", "Acme and Beta", "Acme, Beta and Ops". */
export const namesList = (names: readonly string[]) => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** The Archived page's Chats tab (Show in Archived, the empty list's link). */
export function archivedSessionsHref(): string {
  return `${APP_ROUTE_PATHS.archived}?${new URLSearchParams({ tab: "sessions" }).toString()}`;
}

/** Opens an app's address that carries a query, in place, as `AppLink` does. */
export function useOpenHref() {
  const router = useRouter();
  return useCallback(
    (href: string) => {
      router.history.push(href);
      window.dispatchEvent(new PopStateEvent("popstate"));
    },
    [router],
  );
}

/** "Archived on Nov 24 by you": when and by whom, as the chat's notice and the Archived page say it. */
export function archivedWhen(archive: Pick<SessionArchiveView, "archivedAt" | "archivedBy" | "archivedByName">, userId: string | null): string {
  return `Archived on ${formatDay(archive.archivedAt)} by ${archivedByLabel(archive, userId)}`;
}

/**
 * Refreshes what an archive or unarchive changes: every list of sessions (the sidebar's list and the session table
 * share `getRecentChats`), the unseen chats, the projects' counts, the chats' pages (their notice and header), the
 * Archived page, the pins (archiving unpins), and the teams' pages, which list their own chats. The change feed refreshes
 * them too, a moment later.
 */
export function refreshAfterSessionArchive() {
  return Promise.all(
    [["getRecentChats"], ["getUnseenChats"], ["getProjects"], ["getProject"], ["getProjectChats"], ["getWorkspaceSessions"], ["getArchivedSessions"], ["getChatSession"], ["getSettings"], ["getTeamWork"], ["getTeamArchive"]].map(
      (queryKey) => queryClient.invalidateQueries({ queryKey }),
    ),
  );
}

export type ArchivedResult = Extract<SessionArchiveResult, { status: "archived" }>;
type AtWorkResult = Extract<SessionArchiveResult, { status: "at_work" }>;
type RefusedResult = Extract<SessionArchiveResult, { status: "refused" }>;
type RefusedUnarchive = Extract<SessionUnarchiveResult, { status: "refused" }>;

/** One outcome per conversation: the sessions asked about that share one have one answer. */
export function byConversation<T extends { conversationId: string }>(results: readonly T[]): T[] {
  return [...new Map(results.map((result) => [result.conversationId, result])).values()];
}

/**
 * Sends the archive of `sessionIds` (`stop`: Stop and archive), 100 at a time, asked again while an answer is lost (a
 * repeat finds the archive and answers it). `onRetry` hears why an answer was lost.
 */
export async function sendSessionArchive(sessionIds: readonly string[], stop: boolean, onRetry?: (reason: string) => void): Promise<SessionArchiveResult[]> {
  const results: SessionArchiveResult[] = [];
  for (const part of chunks(sessionIds)) {
    const { payload } = await sendArchiveRequest(() => client.archiveSessions({ body: { sessionIds: [...part], ...(stop ? { stop: true } : {}) } }), onRetry);
    results.push(...payload.results);
  }
  return results;
}

export async function sendSessionUnarchive(sessionIds: readonly string[], onRetry?: (reason: string) => void): Promise<SessionUnarchiveResult[]> {
  const results: SessionUnarchiveResult[] = [];
  for (const part of chunks(sessionIds)) {
    const { payload } = await sendArchiveRequest(() => client.unarchiveSessions({ body: { sessionIds: [...part] } }), onRetry);
    results.push(...payload.results);
  }
  return results;
}

/** The branch a single archived conversation leaves without a live session, when it is merged: the toast's Archive
 * branch…. Never the primary branch, which is archived only with its project. */
function branchToOffer(archived: readonly ArchivedResult[]) {
  if (archived.length !== 1) return null;
  const branch = archived[0]!.branch;
  if (!branch || branch.state.primary || branch.liveSessions > 0 || !mergedBranch(branch.state)) return null;
  return branch;
}

/** What the flows open: the archive dialogs, and an app's address. */
export type SessionArchiveDeps = { openDialog: (request: ArchiveDialogRequest) => void; openHref: (href: string) => void };

/** A team of the user's that reads a conversation, and whether it archived it for the team already (an archive's
 * answer and its preview carry them). */
export type ReadingTeam = ArchivedResult["teams"][number];
/** A team by its slug and name. */
export type TeamName = { slug: string; name: string };

/**
 * Refreshes what a team's archive (or unarchive) of a conversation or a branch changes: the team's pages, its members'
 * lists and the user's own rows (their cards name the teams' archives), the sharing popover, a project's teammates'
 * sessions, the Archived page and a teammate's view of the session. The change feed refreshes them too, a moment later.
 */
export function refreshAfterTeamArchive() {
  return Promise.all(
    [["getTeamWork"], ["getTeamArchive"], ["getRecentChats"], ["listShares"], ["getProjectTeamSessions"], ["getArchivedSessions"], ["getTeamSessionInfo"]].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );
}

/**
 * Archives conversations for a team (`archiveTeamSession`, one request each; a request whose answer is lost is asked
 * again, and a repeat finds the archive): those archived for the team now or before (`archived`), those this call
 * archived (`created`, which an Undo takes back), and how many failed, with the first error.
 */
export async function sendTeamSessionArchives(team: string, conversationIds: readonly string[]): Promise<{ archived: string[]; created: string[]; failed: number; error: unknown }> {
  const archived: string[] = [];
  const created: string[] = [];
  let failed = 0;
  let error: unknown = null;
  for (const sessionId of conversationIds) {
    let repeated = false;
    try {
      const { payload } = await sendArchiveRequest(
        () => client.archiveTeamSession({ params: { team }, body: { sessionId } }),
        () => {
          repeated = true;
        },
      );
      archived.push(sessionId);
      // A repeat after a lost answer finds the archive the first request made.
      if (payload.created || repeated) created.push(sessionId);
    } catch (cause) {
      failed++;
      error ??= cause;
    }
  }
  return { archived, created, failed, error };
}

/** Takes back a team's archives of conversations (`unarchiveTeamSession`): an Undo. Quiet unless one fails. */
async function sendTeamSessionUnarchives(team: TeamName, conversationIds: readonly string[]): Promise<boolean> {
  let error: unknown = null;
  for (const sessionId of conversationIds) {
    try {
      await sendArchiveRequest(() => client.unarchiveTeamSession({ params: { team: team.slug }, body: { sessionId } }));
    } catch (cause) {
      error ??= cause;
    }
  }
  if (error) toast.error(conversationIds.length === 1 ? `Could not unarchive it for ${team.name}` : `Could not unarchive them all for ${team.name}`, apiErrorMessage(error, "Try again from the team page."));
  return !error;
}

/**
 * Also archive for <team>: the team's own archive of conversations the owner archived, which takes them off
 * the team page's Active and out of members' lists. The owner may, and so may a team's admins.
 * The toast offers Undo, which takes back only what this archived.
 */
export async function archiveForTeamFlow(team: TeamName, conversations: ReadonlyArray<{ conversationId: string; name: string | null }>): Promise<void> {
  if (!conversations.length) return;
  const one = conversations.length === 1;
  const { archived, created, failed, error } = await sendTeamSessionArchives(team.slug, conversations.map((conversation) => conversation.conversationId));
  void refreshAfterTeamArchive();
  if (!archived.length) {
    toast.error(one ? `Could not archive it for ${team.name}` : `Could not archive them for ${team.name}`, apiErrorMessage(error, "Try again from the team page."));
    return;
  }
  const moved = archived.length === 1 ? `${quoted(conversations.find((conversation) => conversation.conversationId === archived[0])?.name)} moved` : "They moved";
  const missed = failed ? ` ${failed === 1 ? "One" : failed.toLocaleString()} could not be archived for ${team.name}: try again from the team page.` : "";
  toast(`Archived for ${team.name}`, {
    description: `${moved} to ${team.name}'s Archive tab and, by default, out of members' sidebars.${missed}`,
    actions: created.length
      ? [
          {
            label: "Undo",
            icon: Undo2,
            primary: true,
            onClick: () =>
              void sendTeamSessionUnarchives(team, created).then((done) => {
                void refreshAfterTeamArchive();
                if (done) toast(`Unarchived for ${team.name}`, { description: `${created.length === 1 ? "It's" : "They're"} back on ${team.name}'s Active tab.` });
              }),
          },
        ]
      : [],
  });
}

/** Team archives made together with the owner's archive (the dialogs' "Also archive it for <team>"): the Undo of the
 * owner's archive takes them back too. */
export type TeamArchivesMade = ReadonlyArray<{ team: TeamName; created: readonly string[] }>;

/** The teams that read archived conversations, each with the conversations it still lists, frozen, because
 * it hasn't archived them for the team. */
type TeamReach = TeamName & { listing: ArchivedResult[] };

function teamsReaching(archived: readonly ArchivedResult[]): TeamReach[] {
  const teams = new Map<string, TeamReach>();
  for (const result of archived)
    for (const team of result.teams) {
      const entry = teams.get(team.slug) ?? { slug: team.slug, name: team.name, listing: [] };
      if (!team.archived) entry.listing.push(result);
      teams.set(team.slug, entry);
    }
  return [...teams.values()].sort((left, right) => left.name.localeCompare(right.name));
}

/** What the toast's words say of the teams that read the conversations: those that still list them, frozen, or that
 * every one of them archived them for the team too. */
function teamsWords(archived: readonly ArchivedResult[], teams: readonly TeamReach[]): string {
  const one = archived.length === 1;
  const listing = teams.filter((team) => team.listing.length);
  if (!listing.length) {
    const names = namesList(teams.map((team) => team.name));
    return one ? `${quoted(archived[0]!.name)} left your list. It's archived for ${names} too.` : `They left your list. They're archived for ${names} too.`;
  }
  const names = namesList(listing.map((team) => team.name));
  const verb = listing.length === 1 ? "lists" : "list";
  const until = listing.length === 1 ? `${listing[0]!.name} archives` : "their team archives";
  if (one) return `${names} still ${verb} ${quoted(archived[0]!.name)}, frozen: teammates see it until ${until} it.`;
  const listed = new Set(listing.flatMap((team) => team.listing.map((result) => result.conversationId))).size;
  if (listed === 1) return `${names} still ${verb} one of them, frozen: teammates see it until ${until} it.`;
  return `${names} still ${verb} ${listed === archived.length ? "them" : `${listed} of them`}, frozen: teammates see them until ${until} them.`;
}

/**
 * Unarchives the conversations of `sessionIds`. One whose branch is archived too asks to unarchive both (Unarchive branch
 * and chat); the others come back, and the toast says so.
 */
export async function unarchiveSessionsFlow(sessionIds: readonly string[], deps: SessionArchiveDeps): Promise<void> {
  if (!sessionIds.length) return;
  let results: SessionUnarchiveResult[];
  try {
    results = await sendSessionUnarchive(sessionIds);
  } catch (error) {
    toast.error(sessionIds.length === 1 ? "Could not unarchive the chat" : "Could not unarchive the chats", archiveErrorMessage(error, "Try again."));
    return;
  }
  void refreshAfterSessionArchive();
  const outcomes = byConversation(results);
  const restored = outcomes.filter((result) => result.status === "unarchived");
  const refused = outcomes.filter((result): result is RefusedUnarchive => result.status === "refused");
  // Its branch is archived too: the dialog offers to unarchive both.
  const withBranch = refused.find((result) => result.code === "branch_archived" && result.branch);
  if (withBranch?.branch) deps.openDialog({ kind: "unarchive-session-branch", session: { id: withBranch.conversationId, name: withBranch.name ?? null }, branch: withBranch.branch });
  const others = refused.filter((result) => result !== withBranch);
  if (restored.length) {
    const list = restored.every((result) => result.ofTeam) ? "everyone's list" : "your list";
    toast(restored.length === 1 ? "Chat unarchived" : `${countChats(restored.length)} unarchived`, {
      description: restored.length === 1 ? `${quoted(restored[0]!.name)} is back in ${list}, by its last activity.` : `They're back in ${list}, by their last activity.`,
    });
  }
  if (others.length) toast.error(others.length === 1 ? "A chat was not unarchived" : `${countChats(others.length)} were not unarchived`, others[0]!.error);
}

/** What archiving the conversations of `sessionIds` would do, changing nothing, 100 at a time. */
async function sendSessionPreview(sessionIds: readonly string[]): Promise<SessionArchivePreview[]> {
  const previews: SessionArchivePreview[] = [];
  for (const part of chunks(sessionIds)) {
    const { payload } = await sendArchiveRequest(() => client.previewSessionArchives({ body: { sessionIds: [...part] } }));
    previews.push(...payload.previews);
  }
  return previews;
}

/**
 * Archives the conversations of `sessionIds`: those at rest at once, with the toast; those at work ask first (Stop and
 * archive); a refusal says why. Several at once (a selection) ask first, once, when any of them is at work,
 * and nothing is archived until that is confirmed: the dialog's Stop and archive archives the others with them, and
 * Cancel leaves all of them as they are.
 */
export async function archiveSessionsFlow(sessionIds: readonly string[], deps: SessionArchiveDeps): Promise<void> {
  if (!sessionIds.length) return;
  if (sessionIds.length > 1) {
    let previews: SessionArchivePreview[];
    try {
      previews = byConversation(await sendSessionPreview(sessionIds));
    } catch (error) {
      toast.error("Could not archive the chats", archiveErrorMessage(error, "Nothing was archived. Try again."));
      return;
    }
    const open = previews.filter((preview) => !preview.archived && !preview.refusal);
    const atWork = open.filter((preview) => preview.atWork);
    if (atWork.length) {
      deps.openDialog({ kind: "stop-and-archive", previews: atWork, others: open.filter((preview) => !preview.atWork) });
      const refused = previews.filter((preview) => preview.refusal);
      if (refused.length) toast.error(refused.length === 1 ? "A chat can't be archived" : `${countChats(refused.length)} can't be archived`, refused[0]!.refusal!.error);
      return;
    }
  }
  let results: SessionArchiveResult[];
  try {
    results = await sendSessionArchive(sessionIds, false);
  } catch (error) {
    toast.error(sessionIds.length === 1 ? "Could not archive the chat" : "Could not archive the chats", archiveErrorMessage(error, "Nothing was archived. Try again."));
    return;
  }
  const outcomes = byConversation(results);
  const archived = outcomes.filter((result): result is ArchivedResult => result.status === "archived");
  const atWork = outcomes.filter((result): result is AtWorkResult => result.status === "at_work");
  const refused = outcomes.filter((result): result is RefusedResult => result.status === "refused");
  if (archived.length) {
    void refreshAfterSessionArchive();
    archivedToast(archived, deps);
  }
  if (atWork.length) deps.openDialog({ kind: "stop-and-archive", previews: atWork.map((result) => result.preview) });
  if (refused.length) toast.error(refused.length === 1 ? "A chat was not archived" : `${countChats(refused.length)} were not archived`, refused[0]!.error);
}

/**
 * The toast after archiving: Undo and Show in Archived, or, for the last live session of a merged branch,
 * Undo and Archive branch…, the branch's archive dialog. `stopped`: what Stop and archive left to stop, in words.
 *
 * Conversations the user's teams read are archived for the user alone: the toast says "Archived for you",
 * that the teams still list them, frozen, and offers "Also archive for <team>" for each team that does, in place of
 * Show in Archived. A team's own chats are archived for the whole team: Show in Archived opens its Archive tab. `made`:
 * the team archives made with this archive (the dialogs' checkboxes), which Undo takes back with it.
 */
export function archivedToast(archived: readonly ArchivedResult[], deps: SessionArchiveDeps & { stopped?: string; made?: TeamArchivesMade }) {
  const one = archived.length === 1;
  const branch = branchToOffer(archived);
  const ids = archived.map((result) => result.conversationId);
  const teams = teamsReaching(archived);
  const listing = teams.filter((team) => team.listing.length);
  const branchWords = branch ? `Its branch ${branch.branchName} is merged and has no other live chat.` : null;
  // The team whose own chats they are, when all of them are one's: they left every member's list, for its Archive tab.
  const ofTeam = archived[0]!.ofTeam && archived.every((result) => result.ofTeam?.slug === archived[0]!.ofTeam!.slug) ? archived[0]!.ofTeam : null;
  const list = ofTeam ? "everyone's list" : "your list";
  const description = teams.length
    ? [teamsWords(archived, teams), branchWords].filter(Boolean).join(" ")
    : (branchWords ?? (one ? `${quoted(archived[0]!.name)} left ${list}. It's read-only until you unarchive it.` : `They left ${list}. They're read-only until you unarchive them.`));
  const made = (deps.made ?? []).filter((entry) => entry.created.length);
  // Undo takes back the team archives made with it first, then the user's own.
  const undo = async () => {
    if (made.length) {
      await Promise.all(made.map((entry) => sendTeamSessionUnarchives(entry.team, entry.created)));
      void refreshAfterTeamArchive();
    }
    await unarchiveSessionsFlow(ids, deps);
  };
  const alsoForTeams = listing.map(
    (team): ToastAction => ({
      label: `Also archive for ${team.name}`,
      icon: Users,
      primary: true,
      onClick: () => void archiveForTeamFlow(team, team.listing.map((result) => ({ conversationId: result.conversationId, name: result.name }))),
    }),
  );
  const actions: ToastAction[] = [{ label: "Undo", icon: Undo2, primary: !branch, onClick: () => void undo() }, ...alsoForTeams];
  if (branch)
    actions.push({
      label: "Archive branch…",
      icon: Archive,
      primary: true,
      onClick: () => deps.openDialog({ kind: "archive", branches: [{ projectId: branch.projectId, projectSlug: branch.projectSlug, branchName: branch.branchName, branchId: branch.branchId }] }),
    });
  else if (!alsoForTeams.length) actions.push({ label: "Show in Archived", onClick: () => deps.openHref(ofTeam ? teamArchivePath(ofTeam.slug) : archivedSessionsHref()) });
  const title = teams.length ? (one ? "Archived for you" : `${countChats(archived.length)} archived for you`) : one ? "Chat archived" : `${countChats(archived.length)} archived`;
  toast(title, { description: deps.stopped ? `${description} ${deps.stopped}` : description, actions });
}
