/**
 * The branch page's sessions: the branch's sessions, yours and teammates', in the
 * list's rows (`SessionRow` with context `branch`: the page is the branch's, so a row carries no git mark, but a
 * sub-agent on another branch does), the most recently active first. Sub-agents are the sidebar's tree
 * (subagent-tree.ts, the one rule): a chevron in the column before a row's icon opens its 5 latest, then "n more";
 * a closed row's mark opens the way to every sub-agent at work under it; the groups opened are remembered on the device
 * (subagent-groups.ts, the pages' own). Pointing at a row shows its card, as in the list. The rows take the list's
 * keyboard (`useRowsKeyboard`): one tab stop, Up and Down along them, Home and End to their ends, Right into an open
 * row and Left to its parent; a row opens and closes its sub-agents on Right and Left itself, Enter opens its session
 * and the menu key its menu. Teammates' sessions archived for you are here too, as the branch has them: a team's
 * archive marks the row, and the card says why and offers Unarchive for me.
 */
import { useCallback, useMemo } from "react";
import { buildSessionFamilies, type SessionFamilies } from "@/app/components/session-family";
import type { TeammateSession } from "@/app/components/TeammateSessions";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { SessionCard, useCardHost } from "@/app/sidebar/RowCard";
import { SessionRow } from "@/app/sidebar/SessionRow";
import { SubagentsMoreRow } from "@/app/sidebar/QuietRows";
import { ownSession, sessionPlace, teammateSession, type ListSession, type OwnListSession, type TeammateListSession } from "@/app/sidebar/list-data";
import { SessionRowsProvider, type BranchFacts, type RowsContext } from "@/app/sidebar/rows-context";
import { PAGE_SUBAGENTS_KEY, useSubagentGroups } from "@/app/sidebar/subagent-groups";
import { conversationTree, familyFacts, groupsToWork, groupsUnder, useConversationFacts, type ConversationFacts, type RowSubagents, type TreePlace, type TreeOptions } from "@/app/sidebar/subagent-tree";
import { useRowsKeyboard } from "@/app/sidebar/tree-keyboard";
import type { ProjectChat } from "./use-branch-data";

type Entry =
  | { kind: "row"; key: string; session: ListSession; level: number; nested: boolean; parentKey?: string; tree: TreePlace; work?: RowSubagents; gitNew: boolean }
  | { kind: "more"; key: string; parentKey: string; sessionId: string; level: number; tree: Pick<TreePlace, "depth" | "last">; count: number; remaining: number };

/** The level of a conversation's main session: one column in, for the chevrons of the sessions with sub-agents. */
const ROOT_LEVEL = 1;
/** The branch page opens no session: nothing opens by itself. */
const NO_REVEAL: readonly string[] = [];

/** A conversation's rows (subagent-tree.ts): its main session, the sub-agents its open groups show, their "n more". */
function addEntries<T extends ListSession>(entries: Entry[], facts: ConversationFacts<T>, options: Omit<TreeOptions, "level">, prefix: string) {
  const keyOf = (sessionId: string) => `${prefix}:${sessionId}`;
  const root = facts.members[0]!;
  const byId = new Map(facts.members.map((member) => [member.id, member]));
  for (const entry of conversationTree(facts, { ...options, level: ROOT_LEVEL })) {
    if (entry.kind === "more") {
      entries.push({ kind: "more", key: `${keyOf(entry.parentId)}/more`, parentKey: keyOf(entry.parentId), sessionId: entry.parentId, level: entry.level, tree: entry.tree, count: entry.count, remaining: entry.remaining });
      continue;
    }
    const parent = entry.parentId ? byId.get(entry.parentId) : undefined;
    const place = sessionPlace(entry.session), above = parent ? sessionPlace(parent) : null;
    entries.push({
      kind: "row",
      key: keyOf(entry.session.id),
      session: entry.session,
      level: entry.level,
      nested: entry.session.id !== root.id,
      parentKey: entry.parentId ? keyOf(entry.parentId) : undefined,
      tree: entry.tree,
      work: entry.work,
      gitNew: !above || above.projectId !== place.projectId || above.branchName !== place.branchName,
    });
  }
}

export function BranchSessionList({
  project,
  branchName,
  projectChats,
  ownRoots,
  teammateRoots,
  teammateFamilies,
  teams,
  repositoryKey,
  facts,
  manage,
  emptyText,
}: {
  project: { id: string; slug: string; label: string };
  branchName: string;
  /** The project's chats, whose families nest a row's sub-agents wherever in the project they work. */
  projectChats: readonly ProjectChat[];
  /** Your sessions listed at the top: those whose parent isn't on the branch. */
  ownRoots: readonly ProjectChat[];
  /** Teammates' sessions listed at the top, and their families. */
  teammateRoots: readonly TeammateSession[];
  teammateFamilies: SessionFamilies<TeammateSession>;
  /** Your teams, with your role in each. */
  teams: ReadonlyArray<{ slug: string; name: string; role: "admin" | "member" }>;
  repositoryKey: string | null;
  /** What the rows' menus say of the branch's sessions. Its processes they read as they open (processes.ts). */
  facts: Pick<BranchFacts, "sessions" | "busy">;
  /** The teams (slugs) you may archive the branch for or remove it from, which a teammate's row's menu offers. */
  manage: readonly string[];
  emptyText: string;
}) {
  const phone = useSidebarLayout() === "phone";
  const groups = useSubagentGroups(PAGE_SUBAGENTS_KEY, NO_REVEAL, "");
  const ownSessions = useMemo(() => projectChats.map((chat) => ownSession(chat)), [projectChats]);
  const ownFamilies = useMemo(() => buildSessionFamilies(ownSessions), [ownSessions]);
  const ownById = useMemo(() => new Map(ownSessions.map((session) => [session.id, session])), [ownSessions]);
  // The teams whose admin you are may archive a teammate's conversation for the team or remove it from it.
  const adminKey = teams.flatMap((team) => (team.role === "admin" ? [team.slug] : [])).join(",");
  // The team views' hand-written type leaves out `launch` and makes `archived` optional; the payload carries both, and
  // where each session is for you (`place`).
  const asTeammate = useCallback(
    (session: TeammateSession) => {
      const launch = (session as { launch?: TeammateListSession["launch"] }).launch ?? null;
      const admin = new Set(adminKey ? adminKey.split(",") : []);
      // Nobody acts for a team on what is shared there with you alone.
      const reading = session.teams.length ? session.teams : [session.team];
      const yours = new Set(reading.filter((team) => !team.wholeTeam).map((team) => team.slug));
      const manageSession = reading.flatMap((team) => (admin.has(team.slug) && !yours.has(team.slug) ? [team.slug] : []));
      const row: Omit<TeammateListSession, "kind"> = { ...session, launch, archived: session.archived ?? false, readerProjectId: project.id, manage: manage.filter((slug) => !yours.has(slug)), manageSession };
      return teammateSession(row);
    },
    [project.id, manage, adminKey],
  );
  const teammateSessions = useMemo(() => teammateFamilies.roots.flatMap((root) => [root, ...teammateFamilies.descendantsOf(root.id)]).map(asTeammate), [teammateFamilies, asTeammate]);
  const teammates = useMemo(() => buildSessionFamilies(teammateSessions), [teammateSessions]);
  const teammateById = useMemo(() => new Map(teammateSessions.map((session) => [session.id, session])), [teammateSessions]);
  const ownFacts = useConversationFacts(ownFamilies);
  const teammateFacts = useConversationFacts(teammates);
  const entries = useMemo(() => {
    const options = { isOpen: groups.isOpen, more: groups.more };
    // The most recently active first: the latest activity in each conversation (its own or a sub-agent's).
    const roots = [
      ...ownRoots.flatMap((chat) => {
        const root = ownById.get(chat.id);
        if (!root) return [];
        const facts = ownFacts(root);
        return [{ id: root.id, active: facts.active.get(root.id) ?? 0, add: (into: Entry[]) => addEntries<OwnListSession>(into, facts, options, "own") }];
      }),
      ...teammateRoots.flatMap((session) => {
        const root = teammateById.get(session.id);
        if (!root) return [];
        const facts = teammateFacts(root);
        return [{ id: root.id, active: facts.active.get(root.id) ?? 0, add: (into: Entry[]) => addEntries<TeammateListSession>(into, facts, options, "team") }];
      }),
    ].sort((left, right) => right.active - left.active || (left.id < right.id ? 1 : left.id > right.id ? -1 : 0));
    const into: Entry[] = [];
    for (const root of roots) root.add(into);
    return into;
  }, [ownRoots, teammateRoots, ownById, teammateById, ownFacts, teammateFacts, groups.isOpen, groups.more]);
  const byKey = useMemo(() => new Map(entries.map((entry) => [entry.key, entry])), [entries]);
  const keys = useMemo(() => entries.map((entry) => entry.key), [entries]);
  const keyboard = useRowsKeyboard(keys);
  const host = useCardHost((key, close) => {
    const entry = byKey.get(key);
    return entry?.kind === "row" ? <SessionCard session={entry.session} onClose={close} /> : null;
  }, !phone);
  const familiesOf = useCallback((session: ListSession) => (session.kind === "own" ? ownFamilies : teammates) as SessionFamilies<ListSession>, [ownFamilies, teammates]);
  const { setGroups, showMore } = groups;
  const value = useMemo<Partial<RowsContext>>(
    () => ({
      projectLabel: (projectId) => (projectId === project.id ? project.label : projectId === null ? "No project" : "Project"),
      projectSlug: (projectId) => (projectId === project.id ? project.slug : undefined),
      ownFamilies,
      teammateFamilies: teammates,
      // The rows are under the branch's own page: its state is the page's (`useBranchRowState`), not the list's.
      branchFacts: (projectId, name) =>
        projectId === project.id && name === branchName ? { sessions: facts.sessions, busy: facts.busy, archiving: false, state: null } : { sessions: null, busy: 0, archiving: false, state: null },
      toggleGroup: (session, open, deep) => setGroups(deep ? groupsUnder(familyFacts(familiesOf(session), session), session.id) : [session.id], !open),
      openWork: (session) => setGroups(groupsToWork(familyFacts(familiesOf(session), session), session.id), true),
      showMore,
      card: phone ? undefined : { show: host.show, hide: host.hide },
      tabStopKey: keyboard.tabStopKey,
      onRowFocus: keyboard.onRowFocus,
      teams: new Map(teams.map((team) => [team.slug, { name: team.name, role: team.role }])),
      repositoryKey: (projectId) => (projectId === project.id ? repositoryKey : null),
    }),
    [project, branchName, ownFamilies, teammates, facts, familiesOf, setGroups, showMore, phone, host.show, host.hide, keyboard.tabStopKey, keyboard.onRowFocus, teams, repositoryKey],
  );

  if (!entries.length) return <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{emptyText}</p>;
  return (
    <SessionRowsProvider value={value}>
      {/* On a touch screen a row's menu button always shows: the marks keep their places one button further in, as in the list. */}
      <div role="tree" aria-label={`Chats on ${branchName}`} onKeyDown={keyboard.onKeyDown} className="touch:[--row-menu:30px]">
        {entries.map((entry) =>
          entry.kind === "row" ? (
            <SessionRow
              key={entry.key}
              session={entry.session}
              level={entry.level}
              // The rows are indented a column for the chevrons, without a project row above them.
              ariaLevel={entry.tree.depth + 1}
              context="branch"
              nested={entry.nested}
              tree={entry.tree}
              work={entry.work}
              gitNew={entry.gitNew}
              rowKey={entry.key}
              parentKey={entry.parentKey}
            />
          ) : (
            <SubagentsMoreRow
              key={entry.key}
              rowKey={entry.key}
              parentKey={entry.parentKey}
              tabStop={keyboard.tabStopKey === entry.key}
              onFocusRow={keyboard.onRowFocus}
              sessionId={entry.sessionId}
              level={entry.level}
              ariaLevel={entry.tree.depth + 1}
              depth={entry.tree.depth}
              last={entry.tree.last}
              count={entry.count}
              remaining={entry.remaining}
              onMore={showMore}
            />
          ),
        )}
      </div>
      {host.card}
    </SessionRowsProvider>
  );
}
