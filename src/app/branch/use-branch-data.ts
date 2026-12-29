/**
 * What the branch header and the branch page read of a branch (the change feed refreshes it all; nothing polls): the
 * project and its remote, the branch with its stored state (`useProjectBranch`), its sessions and teammates' sessions on
 * it, and its synced changes. A chat's page reads of the other sessions only what it shows (`useBranchChats`); the
 * branch's own page lists them (`useBranchSessions`).
 */
import { useEffect, useMemo } from "react";
import { api, client, queryClient } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { apiErrorMessage } from "@/api/api-error";
import { resolveChatHeaderRepositoryState } from "@/app/chat/chat-header-repository-state";
import { useTeammateSessions, type ReadingTeam, type TeammateSession } from "@/app/components/TeammateSessions";
import { repositoryViewQueryKey } from "@/app/components/SshRemoteSetup";
import { getMobileChatHeaderSessionName, type ChatHeaderRepositoryState } from "@/app/components/MobileChatHeader";
import { buildSessionFamilies, type SessionFamilies } from "@/app/components/session-family";
import { useArchivedBranch } from "@/app/archive/use-archive";
import type { BranchMenuFacts } from "@/app/sidebar/BranchMenu";
import { listedBranchRow, projectBranchRow, UNKNOWN_BRANCH_ROW, useProjectBranch, useProjectBranches, type BranchRowState } from "@/app/sidebar/branch-state";
import { latestSessionList } from "@/app/sidebar/list-cache";
import { projectDisplayName } from "@/app/sidebar/project-names";
import { sessionSharesOf, useOwnShareIndex, type OwnShare } from "@/app/teams/share-indicators";
import { relativeTime, type TeamPerson } from "@/app/teams/team-ui";
import { sessionExecutionOf } from "../../../shared/session-execution";
import { gitButtonState, gitStateSentences, type GitButtonState } from "./branch-git";
import { branchReviewView, reviewFromLinks, reviewFromRecord, reviewNoun, reviewProvider, type BranchReviewView } from "./branch-review";
import { useGitProviders } from "@/app/git-providers/git-providers";
import type { GitProviderId } from "../../../shared/git-providers";
import type { NoReview } from "./header-chips";

export type Project = Awaited<ReturnType<typeof client.getProjects>>["payload"][number];
export type ProjectChat = Awaited<ReturnType<typeof client.getProjectChats>>["payload"][number];
type RepositoryView = Awaited<ReturnType<typeof client.getProjectRepoConnection>>["payload"];

/** A project's identifying remote, as the header names it: its host, its provider and its primary branch; and, when its
 * URL and its repository ID part, how (`match`, null while they lead to one repository). */
export type BranchRemote = {
  provider: GitProviderId;
  host: string | null;
  url: string;
  primaryBranch: string;
  match: NonNullable<RepositoryView["connection"]>["repositoryMatch"] | null;
};

/** The host of a remote's URL: `github.com`, `git.acme.internal`. */
export function remoteHostOf(view: RepositoryView | undefined): string | null {
  if (!view?.connection) return null;
  if (view.ssh?.host) return view.ssh.host;
  const url = view.connection.url;
  try {
    return new URL(url).hostname || null;
  } catch {
    // scp-like: git@host:path
    return /^(?:[^@/]+@)?([^:/]+):/.exec(url)?.[1] ?? null;
  }
}

export function useProjects() {
  const query = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  return query.data?.payload ?? [];
}

/** A project and the name the header calls it (`projectDisplayName`). */
export function useProject(projectId: string | undefined) {
  const projects = useProjects();
  return useMemo(() => {
    const project = projects.find((candidate) => candidate.id === projectId);
    return project ? { project, name: projectDisplayName(project) } : undefined;
  }, [projects, projectId]);
}

/** The project's remote: undefined while it loads, null for a project without one. */
export function useBranchRemote(projectId: string | undefined): BranchRemote | null | undefined {
  const query = api.getProjectRepoConnection.useQuery({
    queryKey: repositoryViewQueryKey(projectId ?? ""),
    queryData: { params: { projectId: projectId ?? "" } },
    enabled: !!projectId,
  });
  const view = query.data?.status === 200 ? query.data.payload : undefined;
  return useMemo(() => {
    if (!view) return query.isError ? null : undefined;
    if (!view.connection) return null;
    return {
      provider: view.connection.provider,
      host: remoteHostOf(view),
      url: view.connection.url,
      primaryBranch: view.connection.defaultBranch || "main",
      match: view.connection.repositoryMatch ?? null,
    };
  }, [view, query.isError]);
}

/** A branch as the sidebar's list says it, until the branch's own answer comes; null where the list doesn't have it. */
function listedBranch(projectId: string | undefined, branchName: string | undefined): BranchRowState | null {
  const listed = latestSessionList()?.branches.find((branch) => branch.projectId === projectId && branch.branchName === branchName);
  return listed ? listedBranchRow(listed.branchName, { ...listed, branch: { id: listed.branchId, deletion: listed.deletion, primaryBranch: listed.primaryBranch } }) : null;
}

/**
 * What is known of a branch: its state (the stored state, checkout, lifecycle, primary; `BranchRowState`) and, when it
 * is archived, its archived row (undefined while the branch loads).
 * `absent`: the project has no branch of this name, live, being created or archived (only sessions that outlived it,
 * or teammates' sessions, are on it), so it has no repository state to ask for.
 */
export function useBranchFacts(projectId: string | undefined, branchName: string | undefined): { state: BranchRowState; archived: ReturnType<typeof useArchivedBranch>; absent: boolean } {
  const query = useProjectBranch(projectId, branchName);
  const answer = query.data?.status === 200 ? query.data.payload : undefined;
  const state = useMemo(() => (answer ? projectBranchRow(answer) : (listedBranch(projectId, branchName) ?? UNKNOWN_BRANCH_ROW)), [answer, projectId, branchName]);
  const archived = useArchivedBranch(projectId, branchName);
  return { state, archived, absent: state.known && state.branchId === null && state.lifecycle !== "creating" && archived === null };
}

/** Whether the project doesn't have the branch (`useBranchFacts`'s `absent`): undefined until that is known, so a page
 * starts nothing for a branch that isn't there. */
export function useAbsentBranch(projectId: string | undefined, branchName: string | undefined): boolean | undefined {
  const { state, archived, absent } = useBranchFacts(projectId, branchName);
  return state.known && archived !== undefined ? absent : undefined;
}

/**
 * The repository view of a project without history, which has no branch at all, archived ones included: its remote's
 * repository isn't imported, or it has no remote and no first commit. ProjectHistoryNotice says from it where the
 * project stands. Null for a project with history or one that can't be read, undefined until that is known. The change
 * feed keeps both reads current, so a page shows its branch once the project has it.
 */
export function useProjectWithoutHistory(projectId: string): RepositoryView | null | undefined {
  const branches = useProjectBranches(projectId);
  const repository = api.getProjectRepoConnection.useQuery({ queryKey: repositoryViewQueryKey(projectId), queryData: { params: { projectId } } });
  const list = branches.data?.status === 200 ? branches.data.payload : undefined;
  const view = repository.data?.status === 200 ? repository.data.payload : undefined;
  if (!list || !view) return branches.isError || repository.isError ? null : undefined;
  return view.initialized || list.branches.length || list.archived?.length ? null : view;
}

/** Processes running on a branch (a deletion is refused while one runs), from the query the sidebar's open menus and cards read too (processes.ts); the change feed's `processRuns` family refreshes it while it is read. */
export function useBranchProcessRuns(projectId: string | undefined, branchName: string | undefined) {
  const account = useAccount();
  const query = account.api.getActiveProcessRuns.useQuery({ queryKey: account.key(["getActiveProcessRuns", "sidebar"]), queryData: { query: {} }, enabled: !!projectId && !!branchName });
  const processes = query.data?.status === 200 ? query.data.payload.processes : undefined;
  return useMemo(
    () => (processes ?? []).filter((process) => process.target.type === "project" && process.target.projectId === projectId && process.target.branchName === branchName),
    [processes, projectId, branchName],
  );
}

/** How many processes run on a branch. */
export function useBranchProcesses(projectId: string | undefined, branchName: string | undefined): number {
  return useBranchProcessRuns(projectId, branchName).length;
}

/** How many processes run on each branch of a project, by branch name. */
export function useProjectProcessCounts(projectId: string | undefined): ReadonlyMap<string, number> {
  const account = useAccount();
  const query = account.api.getActiveProcessRuns.useQuery({ queryKey: account.key(["getActiveProcessRuns", "sidebar"]), queryData: { query: {} }, enabled: !!projectId });
  const processes = query.data?.status === 200 ? query.data.payload.processes : undefined;
  return useMemo(() => {
    const counts = new Map<string, number>();
    for (const process of processes ?? [])
      if (process.target.type === "project" && process.target.projectId === projectId) counts.set(process.target.branchName, (counts.get(process.target.branchName) ?? 0) + 1);
    return counts;
  }, [processes, projectId]);
}

/**
 * What the branch's menu says of its sessions (the list's `BranchMenuFacts`): the owner's sessions on it, which go
 * with it (null while they load), how many still hold execution (`ownBusy`: the menu's own session among them), and
 * the processes running on it.
 */
export function branchMenuFacts(
  sessions: { loaded: boolean; own: ReadonlyArray<{ id: string } & Parameters<typeof sessionExecutionOf>[0]> },
  processes: number,
  ownSessionId?: string,
): BranchMenuFacts {
  const busy = sessions.own.filter((session) => sessionExecutionOf(session).busy);
  return { sessions: sessions.loaded ? sessions.own.length : null, busy: busy.length, ownBusy: ownSessionId ? busy.some((session) => session.id === ownSessionId) : undefined, processes };
}

/**
 * The branch's synced changes as the header shows them ("4 files +148 −9"), and whether its snapshot may be stale.
 * Its remote is the stored state's (`useBranchRowState`), so the header asks for no live read of it
 * (`remote=none`), and nothing polls: the change feed's `checkouts` family says when a head or a checkout moved.
 * Not asked (`enabled` false) for a name the project has no branch of.
 */
export function useBranchRepositoryState(projectId: string | undefined, branchName: string | undefined, enabledOption = true): ChatHeaderRepositoryState | undefined {
  const enabled = enabledOption && !!projectId && !!branchName;
  const query = api.getProjectBranchRepositoryState.useQuery({
    // Its own key: the Git page reads the same route with the remote read live.
    queryKey: ["getProjectBranchRepositoryState", projectId ?? "", branchName ?? "", "changes"],
    queryData: { params: { projectId: projectId ?? "", branchName: branchName ?? "" }, query: { remote: "none" } },
    enabled,
  });
  if (!enabled) return undefined;
  return resolveChatHeaderRepositoryState({
    payload: query.data?.status === 200 ? query.data.payload : undefined,
    error: query.error ? apiErrorMessage(query.error, "Repository status is unavailable") : null,
    isPending: query.isPending,
  });
}

/** When each branch's state was last asked to refresh from this tab, so headers opened one after another ask once. */
const refreshedAt = new Map<string, number>();
const REFRESH_AGAIN_MS = 10_000;

/**
 * A branch's header opened: the server compares its state, reads the remote's heads unless it did in
 * the last 15 s, and checks its review unless it did in the last 30 s (`refreshProjectBranchState`). What it finds
 * arrives through the change feed. Asked once per branch while it is shown, and not again from this tab within 10 s.
 */
export function useBranchStateRefresh(projectId: string | undefined, branchName: string | undefined, enabled = true) {
  useEffect(() => {
    if (!enabled || !projectId || !branchName) return;
    const key = `${projectId}\u0000${branchName}`;
    const now = Date.now();
    if (now - (refreshedAt.get(key) ?? 0) < REFRESH_AGAIN_MS) return;
    refreshedAt.set(key, now);
    // A refusal (the branch went, a remote being set up) changes nothing the header shows.
    void client.refreshProjectBranchState({ params: { projectId, branchName }, body: {} }).catch(() => {});
  }, [projectId, branchName, enabled]);
}

/** Refresh on the Git page: the server compares the branch, reads the remote and checks its review now. What it finds
 * arrives through the change feed; a refusal changes nothing the page shows. */
export function refreshBranchStateNow(projectId: string, branchName: string) {
  void client.refreshProjectBranchState({ params: { projectId, branchName }, body: { now: true } }).catch(() => {});
}

/**
 * What a branch's header and page show of its git state and review, from its stored state and its sessions' links: the
 * primary branch by the state's flag, never by a name; the review (the provider's, then a session's link); what the
 * header's Git button says (`gitButtonState`); and the review popover's "none" case, with Create pull request where the
 * remote's offered provider can create one (its descriptor's `reviews.creates`), on a branch the project has, live: not
 * on one only sessions that outlived it are on, nor on one archived, or being created, archived or deleted, which the
 * server refuses (404 "Branch not found", 409).
 */
export function useBranchGitView(input: {
  projectId: string | undefined;
  branchName: string | undefined;
  remote: BranchRemote | null | undefined;
  branch: BranchRowState;
  /** Its sessions that may link its review: the owner's and teammates'. */
  sessions: { own: readonly BranchLinkingChat[]; teammateSessions: readonly TeammateSession[] };
  repository: ChatHeaderRepositoryState | undefined;
  /** The chat that is open: its link comes first. */
  preferredSessionId?: string | null;
  /** Create pull request's first title: the open chat's name, else the branch's. */
  title?: string;
}): { primaryBranch: string | null | undefined; isPrimary: boolean; noun: string; review: BranchReviewView | null; gitButton: GitButtonState; none: NoReview | null } {
  const { projectId, branchName, remote, branch, sessions, repository, preferredSessionId } = input;
  const git = branch.git;
  const primaryBranch = branch.primaryBranch ?? (remote === undefined ? undefined : (remote?.primaryBranch ?? null));
  const isPrimary = git ? git.primary : branch.known ? branch.primary : primaryBranch !== undefined && primaryBranch === branchName;
  // Words from the providers' descriptors and the host rules.
  const words = useGitProviders();
  const noun = git?.review?.noun ?? reviewNoun(remote, words);
  const linked = useMemo(
    () =>
      reviewFromLinks(
        {
          own: sessions.own.map((row) => ({ id: row.id, name: getMobileChatHeaderSessionName(row), updatedAt: row.updatedAt, workItems: row.workItems })),
          teammates: sessions.teammateSessions.map((row) => ({ id: row.id, name: getMobileChatHeaderSessionName(row), updatedAt: row.updatedAt, workItems: row.workItems, ownerName: row.owner.name })),
          preferredSessionId,
        },
        noun,
        words.kindOf,
      ),
    [sessions.own, sessions.teammateSessions, preferredSessionId, noun, words.kindOf],
  );
  // The primary branch has no review of its own: its sessions' pull request links are links.
  const review = useMemo(() => (isPrimary ? null : branchReviewView(git?.review, linked)), [isPrimary, git?.review, linked]);
  const mutation = api.createBranchReviewRequest.useMutation();
  const gitButton = gitButtonState(git, repository, relativeTime);
  let none: NoReview | null = null;
  if (remote && !review && !isPrimary && projectId && branchName) {
    const sentences = gitStateSentences({ git, hasRemote: true, primaryBranch, repository, relative: relativeTime });
    const live = branch.known && branch.branchId !== null && branch.lifecycle === "live";
    // While the project's URL and its repository ID part, nothing says whether the branch has a review.
    const split = remote.match?.state === "split";
    none = {
      noun,
      facts: sentences.all,
      reviewFacts: sentences.review,
      ...(split ? { unknown: `Whether the branch has a ${noun} isn't known: the project's URL and its GitHub repository no longer match. Choose which repository it uses in the project's settings, under Repository.` } : {}),
      create:
        reviewProvider(remote, words)?.reviews?.creates && live
          ? {
              title: input.title?.trim() || branchName,
              reason: split
                ? `Choose which repository the project uses first, in its settings under Repository: its URL and its GitHub repository no longer match.`
                : git?.remote?.state === "missing"
                  ? `Push the branch first: the remote has no branch of this name yet.`
                  : git && git.ownWork.commits === 0 && git.ownWork.uncommitted !== true
                    ? `The branch has no commits of its own yet.`
                    : null,
              onCreate: async (title) => {
                const { payload } = await mutation.mutateAsync({ params: { projectId, branchName }, body: { title } });
                void queryClient.invalidateQueries({ queryKey: ["getProjectBranches", projectId] });
                void queryClient.invalidateQueries({ queryKey: ["getRecentChats", "seen", "list"] });
                return reviewFromRecord(payload.review);
              },
            }
          : undefined,
    };
  }
  return { primaryBranch, isPrimary, noun, review, gitButton, none };
}

/** One of the owner's sessions on a branch, as far as the branch's review reads it. */
type BranchLinkingChat = Pick<ProjectChat, "id" | "name" | "fixedMode" | "updatedAt" | "workItems">;
const NO_CHATS: readonly BranchLinkingChat[] = [];
const NO_TEAMMATES: readonly TeammateSession[] = [];

/** Teammates' shared sessions on a branch, live or in the team archive. */
const teammatesOn = (teammates: ReturnType<typeof useTeammateSessions>, branchName: string | undefined): readonly TeammateSession[] =>
  branchName ? [...(teammates.byBranch.get(branchName) ?? NO_TEAMMATES), ...(teammates.archivedByBranch.get(branchName) ?? NO_TEAMMATES)] : NO_TEAMMATES;

/**
 * What a chat's page shows of the sessions on its branch: of the owner's how many there are and which work (`chats`,
 * undefined until known: what its menu says of a deletion) and those that link a review (`own`), and teammates'.
 */
export function useBranchChats(projectId: string | undefined, branchName: string | undefined) {
  const query = useProjectBranch(projectId, branchName);
  const teammates = useTeammateSessions(projectId ?? "", !!projectId);
  const chats = query.data?.status === 200 ? query.data.payload.chats : undefined;
  return useMemo(() => ({ chats, own: chats?.reviews ?? NO_CHATS, teammateSessions: teammatesOn(teammates, branchName) }), [chats, teammates, branchName]);
}

/**
 * The branch's sessions: the owner's own (`own`, subagents included), the
 * ones listed at the top (`ownRoots`: those whose parent isn't on the
 * branch), and teammates' shared sessions on the same branch of the
 * repository, live or in the team archive.
 */
export function useBranchSessions(projectId: string | undefined, branchName: string | undefined) {
  const chatsQuery = api.getProjectChats.useQuery({
    queryKey: ["getProjectChats", projectId ?? ""],
    queryData: { params: { id: projectId ?? "" } },
    enabled: !!projectId,
  });
  const teammates = useTeammateSessions(projectId ?? "", !!projectId);
  const chats = chatsQuery.data?.status === 200 ? chatsQuery.data.payload : undefined;
  return useMemo(() => {
    const own = (chats ?? []).filter((chat) => chat.target.type === "project" && chat.target.projectId === projectId && chat.target.branchName === branchName);
    const ownIds = new Set(own.map((chat) => chat.id));
    const ownRoots = own.filter((chat) => !chat.parentSessionId || !ownIds.has(chat.parentSessionId));
    const projectFamilies = buildSessionFamilies(chats ?? []);
    const teammateSessions = teammatesOn(teammates, branchName);
    const teammateIds = new Set(teammateSessions.map((session) => session.id));
    const teammateRoots = teammateSessions.filter((session) => !teammateIds.has(teammates.families.parentOf(session.id)?.id ?? ""));
    const subagents = own.filter((chat) => projectFamilies.parentOf(chat.id)).length + teammateSessions.filter((session) => teammates.families.parentOf(session.id)).length;
    return {
      loaded: !!chats,
      /** Every project chat, for families that cross branches. */
      projectChats: chats ?? [],
      /** The project's chats' families: a session's ancestors on other branches too. */
      projectFamilies,
      own,
      ownRoots,
      ownFamilies: buildSessionFamilies(own),
      teammates,
      teammateSessions,
      teammateRoots,
      /** What the branch page says it holds, yours and teammates': the chats on the branch (Chats (n) in its header),
       * and the sub-agents that work on it, also those of chats on other branches. */
      chats: own.length + teammateSessions.length - subagents,
      subagents,
    };
  }, [chats, projectId, branchName, teammates]);
}

/**
 * A team that reads your work on a branch, and how much of it: every session of the project or of the
 * branch (a share of either), or the `chats` and `subagents` of the conversations the branch page lists at its top (a
 * share of one of their sessions there, or of a session that started it), as the list derives what reaches a session
 * (`sessionSharesOf`, the server's coverage).
 */
export type BranchReader = { team: OwnShare["team"]; reads: "project" | "branch" | "sessions"; chats: number; subagents: number };

/** The teams that read your work on the branch; `known` once the shares and the branch's sessions have been read. */
export function useBranchReaders(
  projectId: string | undefined,
  branchName: string | undefined,
  sessions: { loaded: boolean; ownRoots: readonly ProjectChat[]; ownFamilies: SessionFamilies<ProjectChat>; projectFamilies: SessionFamilies<ProjectChat> },
): { readers: BranchReader[]; known: boolean } {
  const index = useOwnShareIndex();
  const { loaded, ownRoots, ownFamilies, projectFamilies } = sessions;
  return useMemo(() => {
    if (!index || !projectId || !branchName) return { readers: [], known: false };
    const byTeam = new Map<string, BranchReader>();
    const reader = (team: OwnShare["team"]) => {
      const existing = byTeam.get(team.id);
      if (existing) return existing;
      const created: BranchReader = { team, reads: "sessions", chats: 0, subagents: 0 };
      byTeam.set(team.id, created);
      return created;
    };
    for (const share of index.branch(projectId, branchName)) reader(share.team).reads = "branch";
    for (const share of index.project(projectId)) reader(share.team).reads = "project";
    for (const root of ownRoots) {
      const teams = new Map<string, OwnShare["team"]>();
      for (const session of [root, ...ownFamilies.descendantsOf(root.id)])
        for (const share of sessionSharesOf(index, [session, ...projectFamilies.ancestorsOf(session.id)])) teams.set(share.team.id, share.team);
      for (const team of teams.values()) reader(team)[projectFamilies.parentOf(root.id) ? "subagents" : "chats"] += 1;
    }
    const readers = [...byTeam.values()].sort((left, right) => left.team.name.localeCompare(right.team.name) || left.team.slug.localeCompare(right.team.slug));
    return { readers, known: index.loaded && loaded };
  }, [index, projectId, branchName, loaded, ownRoots, ownFamilies, projectFamilies]);
}

/** A teammate with work on the branch: their chats and sub-agents there, and your teams you read them through. */
export type BranchTeammate = { person: TeamPerson; chats: number; subagents: number; teams: ReadingTeam[] };

export function branchTeammates(sessions: { teammateSessions: readonly TeammateSession[]; teammates: { families: SessionFamilies<TeammateSession> } }): BranchTeammate[] {
  const people = new Map<string, { person: TeamPerson; chats: number; subagents: number; teams: Map<string, ReadingTeam> }>();
  for (const session of sessions.teammateSessions) {
    const entry = people.get(session.owner.id) ?? { person: session.owner, chats: 0, subagents: 0, teams: new Map<string, ReadingTeam>() };
    people.set(session.owner.id, entry);
    entry[sessions.teammates.families.parentOf(session.id) ? "subagents" : "chats"] += 1;
    for (const team of session.teams.length ? session.teams : [session.team]) entry.teams.set(team.slug, team);
  }
  return [...people.values()]
    .map(({ teams, ...entry }) => ({ ...entry, teams: [...teams.values()].sort((left, right) => left.name.localeCompare(right.name)) }))
    .sort((left, right) => left.person.name.localeCompare(right.person.name));
}
