/**
 * Teammates' shared sessions outside the sidebar's list, which reads them from its own query
 * (src/app/sidebar/): a project's teammates' sessions by branch, each with where it is for the reader
 * (`useTeammateSessions`, the project's Branches page and the branch page), the branches archived for the reader's
 * teams and the reader's own choices about branches, the teams that read
 * work on a branch and what the user may do for each, and a session's owner line. A teammate's session opens
 * read-only and live on its team page (`/t/<team>/s/<id>`); it has none of its owner's actions or unseen marks,
 * and its status is worded for the reader: "Priya Shah · waiting for Priya".
 */
import { useMemo } from "react";
import { useMatches } from "@richie-router/react";
import { api } from "@/api/client";
import { cn } from "@/lib/utils";
import { sessionSharesOf, useOwnShareIndex, type ChainSession } from "@/app/teams/share-indicators";
import type { TeamBranchArchive } from "@/app/teams/team-branch-actions";
import { PersonAvatar, type TeamPerson, type TeamSession } from "@/app/teams/team-ui";
import type { ReaderPlace } from "../../../contract";
import { buildSessionFamilies, type SessionFamilies } from "./session-family";

/** A team of yours. */
export type YourTeam = { slug: string; name: string };
/** A team of yours through which you read a teammate's session. `wholeTeam` false: it is shared there with you, not with
 * the team. */
export type ReadingTeam = YourTeam & { wholeTeam: boolean };
/** A teammate's shared session as `getProjectTeamSessions` lists it, read through your teams: it opens in
 * `team`; you read it through `teams`; `place` is where it is for you (live, kept against a team archive, or archived
 * for you); `activeAt` its activity, as the list reads it (the latest of its creation, its latest
 * run and its latest prompt), where the response carries it. */
export type TeammateSession = TeamSession & { team: ReadingTeam; teams: ReadingTeam[]; place: ReaderPlace; activeAt?: string };
/** A team of yours, with your role in it: its admins archive and remove any of its branches. */
export type ReaderTeam = YourTeam & { role: "admin" | "member" };
/** A branch of the project's repository archived for one of your teams. */
export type ProjectTeamArchive = TeamBranchArchive & { team: YourTeam; branchName: string };
/** Your own choice about a teammate branch: Archive branch for me (`archived`: its
 * teammates' sessions, now and later, out of your lists) or Unarchive for me against a team's archive (`kept`). */
export type BranchChoice = { branchName: string; choice: "archived" | "kept"; at: string };

/** One project's teammates' sessions, with their subagent families and which of them are expanded. */
export type TeammateSessionTree = {
  /** On the project's repository, by branch name, newest first: those live for you (in your lists; frozen ones too,
   * whose owner archived them). */
  byBranch: ReadonlyMap<string, TeammateSession[]>;
  /** The same for those archived for you: by your choice, or by every team you read them through. */
  archivedByBranch: ReadonlyMap<string, TeammateSession[]>;
  /** Every listed session and the related ones elsewhere (their subagents in other repositories, the parents of their subagents). */
  families: SessionFamilies<TeammateSession>;
  /** Direct subagents no team of yours reads, by parent: only counted. */
  unreadable: Readonly<Record<string, number>>;
  /** The branch that shows the open teammate's session (`/t/<team>/s/<id>`): its own, when it works on the
   * repository, else that of its nearest ancestor that does, and whether it is archived for you. Undefined when none
   * of these is open. */
  openBranch: { name: string; archived: boolean } | undefined;
  /** The project's key in team paths: its identifying remote, or `~<owner>/<project>`. Null until loaded. */
  repositoryKey: string | null;
  /** Your teams, with your role in each. */
  teams: readonly ReaderTeam[];
  /** The repository's branches archived for your teams, each team's. */
  teamArchives: readonly ProjectTeamArchive[];
  /** The branch's archive for one of your teams, by the team's slug; undefined while it isn't archived for it. */
  teamArchiveOf: (teamSlug: string, branchName: string) => ProjectTeamArchive | undefined;
  /** Your own choices about the repository's teammate branches, and the one about a branch (undefined: none). */
  branchChoices: readonly BranchChoice[];
  branchChoiceOf: (branchName: string) => BranchChoice | undefined;
};

const NO_SESSIONS: TeammateSession[] = [];
const NO_COUNTS: Readonly<Record<string, number>> = {};
const NO_TEAMS: ReaderTeam[] = [];
const NO_ARCHIVES: ProjectTeamArchive[] = [];
const NO_CHOICES: BranchChoice[] = [];
const archiveKey = (teamSlug: string, branchName: string) => `${teamSlug}\u0000${branchName}`;

/** The team session route's session, when one is open (`/t/<team>/s/<session>`). */
export function useOpenTeamSessionId(): string | undefined {
  const params = (useMatches().at(-1)?.params ?? {}) as { team?: string; sessionId?: string };
  return params.team ? params.sessionId : undefined;
}

/**
 * Reads a project's teammates' sessions while the project is expanded. The
 * change feed's `teamSessions` family invalidates the list whenever what it
 * shows changes, so it follows them live without
 * polling.
 */
export function useTeammateSessions(projectId: string, enabled: boolean): TeammateSessionTree {
  const query = api.getProjectTeamSessions.useQuery({
    queryKey: ["getProjectTeamSessions", projectId],
    queryData: { params: { id: projectId } },
    enabled,
    retry: false,
  });
  const payload = query.data?.status === 200 ? query.data.payload : undefined;
  const sessions = (payload?.sessions ?? NO_SESSIONS) as TeammateSession[];
  const related = (payload?.related ?? NO_SESSIONS) as TeammateSession[];
  const unreadable = payload?.unreadableSubagents ?? NO_COUNTS;
  const teams = payload?.teams ?? NO_TEAMS;
  const archives = payload?.teamArchives ?? NO_ARCHIVES;
  const choices = payload?.branchChoices ?? NO_CHOICES;
  const teamArchiveOf = useMemo(() => {
    const byKey = new Map(archives.map((archive) => [archiveKey(archive.team.slug, archive.branchName), archive]));
    return (teamSlug: string, branchName: string) => byKey.get(archiveKey(teamSlug, branchName));
  }, [archives]);
  const branchChoiceOf = useMemo(() => {
    const byName = new Map(choices.map((choice) => [choice.branchName, choice]));
    return (branchName: string) => byName.get(branchName);
  }, [choices]);
  const families = useMemo(() => buildSessionFamilies([...sessions, ...related]), [sessions, related]);
  // Where each session is for you: your choice, then your teams' archives, then live. An owner's own archive
  // of it or its branch leaves it live for you, frozen.
  const [byBranch, archivedByBranch] = useMemo(() => {
    const live = new Map<string, TeammateSession[]>();
    const archived = new Map<string, TeammateSession[]>();
    for (const session of sessions) {
      // A project's teammates' sessions are on its branches; an account workspace conversation is on none.
      if (session.branchName === null) continue;
      const groups = session.place.archived ? archived : live;
      groups.set(session.branchName, [...(groups.get(session.branchName) ?? []), session]);
    }
    return [live, archived];
  }, [sessions]);
  // The open teammate's session is never hidden: its ancestors' subagent lists open.
  const openId = useOpenTeamSessionId();
  const ancestors = useMemo(() => (openId ? families.ancestorsOf(openId) : []), [families, openId]);
  const openBranch = useMemo(() => {
    if (!openId) return undefined;
    const listed = new Map(sessions.map((session) => [session.id, session]));
    const shown = listed.get(openId) ?? ancestors.find((session) => listed.has(session.id));
    return shown && shown.branchName !== null ? { name: shown.branchName, archived: shown.place.archived } : undefined;
  }, [ancestors, openId, sessions]);
  const repositoryKey = payload?.repositoryKey ?? null;
  // The same object while nothing in it changed: what is derived from it is derived once.
  return useMemo(
    () => ({ byBranch, archivedByBranch, families, unreadable, openBranch, repositoryKey, teams, teamArchives: archives, teamArchiveOf, branchChoices: choices, branchChoiceOf }),
    [byBranch, archivedByBranch, families, unreadable, openBranch, repositoryKey, teams, archives, teamArchiveOf, choices, branchChoiceOf],
  );
}

/** One of your teams that reads work on a branch, as a branch's team actions need it. */
export type SidebarTeamBranch = {
  team: YourTeam;
  /** The branch is archived for the team. */
  archive: ProjectTeamArchive | undefined;
  /** Your own work on the branch is shared with the team. */
  own: boolean;
  /** You may archive, unarchive and remove it for the team. */
  canManage: boolean;
};

/**
 * The teams your own chats on each branch are shared with, by branch name:
 * the share chain of each chat (itself, then the chats that started it), as
 * the server's coverage derives it (`sessionSharesOf`).
 */
export function useOwnBranchTeams(
  chatsByBranch: Readonly<Record<string, readonly ChainSession[]>>,
  ancestorsOf: (sessionId: string) => readonly ChainSession[],
): ReadonlyMap<string, ReadonlyMap<string, YourTeam>> {
  const index = useOwnShareIndex();
  return useMemo(() => {
    const byBranch = new Map<string, Map<string, YourTeam>>();
    if (!index) return byBranch;
    const link = (session: ChainSession): ChainSession => ({ id: session.id, name: session.name, target: session.target });
    for (const [branchName, chats] of Object.entries(chatsByBranch)) {
      const teams = new Map<string, YourTeam>();
      for (const chat of chats)
        for (const share of sessionSharesOf(index, [chat, ...ancestorsOf(chat.id)].map(link))) teams.set(share.team.slug, { slug: share.team.slug, name: share.team.name });
      if (teams.size) byBranch.set(branchName, teams);
    }
    return byBranch;
  }, [index, chatsByBranch, ancestorsOf]);
}

/** Your teams that read work on the branch, by name, with what you may do for each: not one in which it is shared with
 * you alone. */
export function teamBranchesOf(tree: TeammateSessionTree, branchName: string, ownTeams: ReadonlyMap<string, YourTeam> | undefined): SidebarTeamBranch[] {
  const roles = new Map(tree.teams.map((team) => [team.slug, team.role]));
  const teams = new Map<string, YourTeam>(ownTeams ?? []);
  for (const session of [...(tree.byBranch.get(branchName) ?? []), ...(tree.archivedByBranch.get(branchName) ?? [])])
    for (const team of session.teams.length ? session.teams : [session.team]) if (team.wholeTeam && !teams.has(team.slug)) teams.set(team.slug, team);
  return [...teams.values()]
    .filter((team) => roles.has(team.slug))
    .sort((left, right) => left.name.localeCompare(right.name) || left.slug.localeCompare(right.slug))
    .map((team) => {
      const own = !!ownTeams?.has(team.slug);
      return { team, archive: tree.teamArchiveOf(team.slug, branchName), own, canManage: own || roles.get(team.slug) === "admin" };
    });
}

/** The line under a session's name: whose it is, by initial, and its status in words. */
export function SessionOwnerLine({ person, label, words, className }: { person: Pick<TeamPerson, "name" | "avatarUrl">; label: string; words: string; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-muted-foreground", className)}>
      <PersonAvatar person={person} className="size-3.5 text-[8px] font-semibold" />
      <span className="min-w-0 truncate">
        {label} · {words}
      </span>
    </span>
  );
}
