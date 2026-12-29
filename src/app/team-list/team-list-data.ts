/**
 * The team page's data: `getTeamWork`, its Active list, and `getTeamArchive`, its Archive (the conversations and the
 * branches archived for the team), both paged and filtered on the server.
 *
 * Both are keyed under `getTeamWork` and the team (`["getTeamWork", team, "active" | "archive", query]`). The change
 * feed's team page keys refresh them (the server's `TEAM_PAGE_KEYS`: the user's project sessions, their
 * shares and everything their teams read), and so do the team's own actions (team-branch-actions.tsx and
 * team-session-actions.tsx invalidate `["getTeamWork", team]`), the reader's own choices (reader-choices.ts) and
 * Members and shares. Nothing polls. The rows stay on screen while a new filter or page loads.
 *
 * A row is the list's own session (`ListSession`, src/app/sidebar/list-data.ts) for the sidebar's menus and their Details:
 * the reader's own session as theirs (it opens their chat and has their menu), another member's as a teammate's (it
 * opens read-only in the team), with the team page's own facts beside it.
 */
import { keepPreviousData } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { ReaderPlace, TeamArchiveResponse, TeamListRow, TeamWorkResponse } from "../../../contract";
import type { BranchReview } from "../../../shared/branch-state";
import type { SessionTarget } from "../../../shared/session-target";
import { LIVE_PLACE, ownSession, teammateSession, type ListSession } from "@/app/sidebar/list-data";
import type { TeamPerson } from "@/app/teams/team-ui";

export type { TeamArchiveResponse, TeamListRow, TeamWorkResponse };

export type TeamGrouping = "repository" | "member" | "branch" | "status";
export type TeamOrder = "activity" | "created" | "name";
/** The reader's own choice that decides for a conversation (`choices`, a teammate's row's `place.choice`). */
export type TeamReaderChoice = NonNullable<ReaderPlace["choice"]>;
/** A conversation archived for the team, as the Archive tab lists it: who archived it and when, whether there is new
 * work in it since, and whether the reader may unarchive or remove it for the team. */
export type TeamConversationArchive = TeamArchiveResponse["sessions"]["archives"][number];

/** How many conversations (or archived branches) a group lists at first, and how many more each "n more" adds; the
 * page of the grouping by status, and what "Show more" adds. */
export const TEAM_GROUP_PAGE = 10;
export const TEAM_FLAT_PAGE = 50;
/** While a filter is on, a group lists up to this many of its matches before "n more". */
export const TEAM_FILTERED_PAGE = 100;

/** Per group how many to list (`*` for every group not named), as the server reads it: group keys URI-encoded. */
export function encodeOpen(open: ReadonlyMap<string, number>): string | undefined {
  if (!open.size) return undefined;
  return [...open]
    .sort(([left], [right]) => (left === "*" ? -1 : right === "*" ? 1 : left.localeCompare(right)))
    .map(([group, count]) => `${group === "*" ? "*" : encodeURIComponent(group)}:${count}`)
    .join(",");
}

export type TeamWorkParams = {
  grouping: TeamGrouping;
  order: TeamOrder;
  open: ReadonlyMap<string, number>;
  limit?: number;
  /** One member's sessions (a user ID); all members' without. */
  member?: string;
  filter: string;
};

/** The Active list. */
export function useTeamWorkQuery(team: string, params: TeamWorkParams) {
  const query = {
    grouping: params.grouping,
    order: params.order,
    open: encodeOpen(params.open),
    limit: params.limit,
    member: params.member,
    filter: params.filter || undefined,
  };
  return api.getTeamWork.useQuery({
    queryKey: ["getTeamWork", team, "active", query],
    queryData: { params: { team }, query },
    placeholderData: keepPreviousData,
    retry: false,
  });
}

/** The Archive's pages: per repository how many archived branches (`branches`) and conversations (`sessions`) to list. */
export type TeamArchivePages = { branches: ReadonlyMap<string, number>; sessions: ReadonlyMap<string, number> };

/** The Archive; with `*:0` for both only the page's frame (the team, its members and the tabs' counts). */
export function useTeamArchiveQuery(team: string, pages: TeamArchivePages) {
  const query = { open: encodeOpen(pages.branches), sessionsOpen: encodeOpen(pages.sessions) };
  return api.getTeamArchive.useQuery({
    queryKey: ["getTeamWork", team, "archive", query],
    queryData: { params: { team }, query },
    placeholderData: keepPreviousData,
    retry: false,
  });
}

const NONE: ReadonlyMap<string, number> = new Map([["*", 0]]);
const FRAME_ONLY: TeamArchivePages = { branches: NONE, sessions: NONE };

/** The tabs' counts, for a team page that lists neither (Members and shares, Integrations). */
export function useTeamTabCounts(team: string) {
  const query = useTeamArchiveQuery(team, FRAME_ONLY);
  return query.data?.status === 200 ? query.data.payload.tabs : undefined;
}

/** A row of the team page: the server's row, and the list's own session for the sidebar's menus and their Details. */
export type TeamItem = { row: TeamListRow; session: ListSession };

/** What the page knows of a row beyond the row itself. */
export type TeamItemContext = {
  team: { slug: string; name: string; role: "admin" | "member" };
  /** The reader's account. */
  viewerId: string | null;
  /** The reader's own project for the row's repository, where Unarchive my branch… looks; null without one. */
  readerProjectId: string | null;
  /** Whether the reader may archive the row's branch for the team: an admin, or a member whose work on it the team reads. */
  canManage: boolean;
  review: BranchReview | null;
  /** The reader's own choice that decides for the row's conversation (`choices`, by its main session). */
  choice: TeamReaderChoice | null;
  /** The team's archive that covers the row: its conversation's (the Archive tab's rows) or its branch's (a branch's
   * team page while the branch is archived for the team). */
  teamArchive?: { scope: "session" | "branch"; archivedAt: string; archivedBy: TeamPerson | null } | null;
};

/** The team's archive that covers a row, as a row's `teamArchives` names it. */
function teamArchivesOf(context: TeamItemContext): ReaderPlace["teamArchives"] {
  const { team, teamArchive } = context;
  return teamArchive ? [{ team: { slug: team.slug, name: team.name }, scope: teamArchive.scope, archivedAt: teamArchive.archivedAt, archivedBy: teamArchive.archivedBy }] : [];
}

/**
 * Where a teammate's conversation is for the reader, as far as the team page knows it: their own choice
 * decides (archived for them: `you`; kept: live, against this team's archive); else this team's archive of it or of
 * its branch (`team`); else live. The page knows nothing of the reader's other teams that may read it too.
 */
function teamPagePlace(context: TeamItemContext): ReaderPlace {
  const { choice } = context;
  const teamArchives = teamArchivesOf(context);
  if (choice?.choice === "archived") return { ...LIVE_PLACE, archived: true, reason: "you", choice, teamArchives };
  if (choice?.choice === "kept") return { ...LIVE_PLACE, choice, kept: teamArchives.length > 0, teamArchives };
  return teamArchives.length ? { ...LIVE_PLACE, archived: true, reason: "team", teamArchives } : LIVE_PLACE;
}

/**
 * The list's session of a row. The reader's own (`own`) is theirs: its target is their project's branch, or their
 * account workspace (a workspace chat they shared with the team), its `archive` their own archive of it (frozen), which
 * their menu offers to unarchive, and `teamArchives` the team's that covers it, which its Details says (it never takes the
 * reader's own work out of their lists). One of the team's own workers is listed the same way, since every member works
 * in it (`teamChat`). Another member's is a teammate's, read through this team: `readerProjectId` is
 * the reader's own project for its repository (where Unarchive my branch… acts), `place` where it is for the reader,
 * `manage` names the team when the reader may archive its branch for the team, `manageSession` when they may archive or
 * remove the conversation for it (the team's admins; its owner is the other who may), and `review` is its branch's
 * review, which its Details says.
 */
export function teamItem(row: TeamListRow, context: TeamItemContext): TeamItem {
  if (row.own || row.teamChat) {
    const { projectId, teamChat, path: _path, owner, status: _status, archived: _archived, repositoryKey: _repositoryKey, projectSlug: _projectSlug, branchName, workspace: _workspace, own: _own, ...rest } = row;
    const teamArchives = teamArchivesOf(context);
    const target: SessionTarget = projectId && branchName ? { type: "project", projectId, branchName } : { type: "workspace", ownerUserId: owner.id, rootProfile: "visible_projects" };
    const ofTeam = teamChat && {
      team: { slug: context.team.slug, name: context.team.name },
      worksFor: teamChat.worksFor,
      yours: !!teamChat.worksFor && teamChat.worksFor.id === context.viewerId,
      deletable: context.team.role === "admin" || (!!teamChat.startedBy && teamChat.startedBy === context.viewerId),
    };
    return { row, session: ownSession({ ...rest, target, ...(teamArchives.length ? { teamArchives } : {}), ...(ofTeam ? { teamChat: ofTeam } : {}) }) };
  }
  const { projectId: _projectId, archive: _archive, own: _own, ...rest } = row;
  // Everything on the team's page is the whole team's.
  const team = { slug: context.team.slug, name: context.team.name, wholeTeam: true };
  return {
    row,
    session: teammateSession({
      ...rest,
      team,
      teams: [team],
      readerProjectId: context.readerProjectId,
      place: teamPagePlace(context),
      manage: context.canManage ? [team.slug] : [],
      manageSession: context.team.role === "admin" ? [team.slug] : [],
      review: context.review,
    }),
  };
}

/** Each row's conversation, by its main session as the page lists it: the row itself, or its nearest ancestor among the
 * page's rows that has none above it there. */
export function conversationRoots(rows: readonly TeamListRow[]): Map<string, string> {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const roots = new Map<string, string>();
  const rootOf = (row: TeamListRow): string => {
    const known = roots.get(row.id);
    if (known) return known;
    const seen = new Set<string>([row.id]);
    let current = row;
    while (current.parentSessionId && byId.has(current.parentSessionId) && !seen.has(current.parentSessionId)) {
      current = byId.get(current.parentSessionId)!;
      seen.add(current.id);
    }
    const root = roots.get(current.id) ?? current.id;
    for (const id of seen) roots.set(id, root);
    return root;
  };
  for (const row of rows) rootOf(row);
  return roots;
}
