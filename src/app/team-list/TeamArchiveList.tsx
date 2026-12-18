/**
 * The team page's Archive tab: what was archived for the team, by repository, the latest archived first, in two parts.
 *
 * - **Sessions**: the conversations archived for the team, in the team page's rows (TeamTree), each one saying whose it
 *   is and who archived it and when ("Archived by Alex · Nov 18"), marked Active again where there is new work since
 *   (it stays in the archive), with its sub-agents the archive holds. Its menu has Open, Unarchive for me, and for the
 *   team's admins and its owner Unarchive for <team> and Remove from <team>….
 * - **Branches**: the branches archived for the team. A row opens the branch's team page, where its sessions are
 *   read; its menu, for a team admin and the members whose work on it the team reads, has Unarchive for <team>
 *   and Remove from <team>….
 *
 * An owner's own archive files nothing here: their frozen work stays on Active, with "archived" for its
 * status, until it is archived for the team. Members' own work keeps going: the team's archive only tidies lists.
 */
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { Archive } from "lucide-react";
import { cn } from "@/lib/utils";
import { buildSessionFamilies } from "@/app/components/session-family";
import { BranchName } from "@/app/sidebar/BranchName";
import { Cell } from "@/app/sidebar/row-parts";
import { PAGE_SUBAGENTS_KEY, useSubagentGroups } from "@/app/sidebar/subagent-groups";
import { useConversationFacts } from "@/app/sidebar/subagent-tree";
import { QUIET_TEXT, TONE } from "@/app/sidebar/tones";
import { useRowsKeyboard } from "@/app/sidebar/tree-keyboard";
import { TeamBranchActionsMenu } from "@/app/teams/team-branch-actions";
import { AppLink, shortRelativeTime } from "@/app/teams/team-ui";
import { conversationRoots, teamItem, TEAM_GROUP_PAGE, useTeamArchiveQuery, type TeamArchiveResponse, type TeamItem } from "./team-list-data";
import { buildTeamArchiveSections } from "./team-list-model";
import { useMinute } from "./TeamList";
import { LAST_PLACE, MoreRow, NAME_ROOM, SectionHeaderRow, TEAM_ROW, TeamTree } from "./TeamRows";

type ArchivedBranch = TeamArchiveResponse["branches"][number];
type ArchiveView = "sessions" | "branches";

/** The Archive tab opens no session: no group opens by itself. */
const NO_REVEAL: readonly string[] = [];

/** Who archived it for the team: "Archived for Acme by Sam Lee". */
function archivedByWords(teamName: string, branch: ArchivedBranch): string {
  return `Archived for ${teamName}${branch.teamArchive.archivedBy ? ` by ${branch.teamArchive.archivedBy.name}` : ""}`;
}

function ArchivedBranchRow({
  rowKey,
  parentKey,
  team,
  branch,
  tabStop,
  onFocusRow,
}: {
  rowKey: string;
  parentKey: string;
  team: { slug: string; name: string };
  branch: ArchivedBranch;
  tabStop: boolean;
  onFocusRow: (key: string) => void;
}) {
  const link = useRef<HTMLAnchorElement>(null);
  const element = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const words = archivedByWords(team.name, branch);
  return (
    <div
      ref={element}
      role="treeitem"
      aria-level={2}
      aria-label={`${branch.branchName}, ${words}, ${branch.sessions} ${branch.sessions === 1 ? "session" : "sessions"}`}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-parent-key={parentKey}
      data-menu={menuOpen ? "open" : undefined}
      className={cn(TEAM_ROW, "h-[30px] max-md:h-9")}
      style={NAME_ROOM}
      onFocus={() => onFocusRow(rowKey)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        // Enter opens the branch's page; the menu key (or Shift+F10) its menu, for whoever may.
        if (event.key === "Enter") {
          event.preventDefault();
          link.current?.click();
        } else if (branch.canManage && (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey))) {
          event.preventDefault();
          setMenuOpen(true);
        }
      }}
    >
      <AppLink ref={link} href={branch.path} tabIndex={-1} aria-hidden="true" className="absolute inset-0">
        <span className="sr-only">{branch.branchName}</span>
      </AppLink>
      <Cell>
        <Archive className={cn("size-3", TONE.dim)} aria-hidden="true" />
      </Cell>
      <span className="pointer-events-none min-w-0 flex-1 pl-0.5 pr-2.5">
        <BranchName name={branch.branchName} className={cn("text-[11.5px] leading-4", TONE.t1)} />
      </span>
      <span className="list-caps ml-2.5 hidden w-[280px] min-w-0 shrink-0 truncate text-[11px] text-slate-600 @min-[36rem]/team:block dark:text-slate-300" title={words}>
        {words}
      </span>
      <span className={cn("list-caps ml-2.5 w-[72px] shrink-0 text-right text-[11px] tabular-nums", QUIET_TEXT)}>
        {branch.sessions} {branch.sessions === 1 ? "session" : "sessions"}
      </span>
      <time dateTime={branch.archivedAt} title={`Archived ${new Date(branch.archivedAt).toLocaleString()}`} className={cn("list-caps ml-2.5 w-10 shrink-0 text-right text-[10.5px] tabular-nums", QUIET_TEXT, branch.canManage && LAST_PLACE)}>
        {shortRelativeTime(branch.archivedAt)}
      </time>
      {branch.canManage ? (
        <span className="absolute right-[2px] top-1/2 z-[2] -translate-y-1/2 invisible group-hover/row:visible group-focus-visible/row:visible group-focus-within/row:visible group-data-[menu=open]/row:visible has-[[data-state=open]]:visible max-md:visible">
          <TeamBranchActionsMenu
            target={{ team, repositoryKey: branch.repositoryKey, branchName: branch.branchName }}
            teamArchive={branch.teamArchive}
            open={menuOpen}
            onOpenChange={setMenuOpen}
            returnFocus={() => element.current?.focus({ preventScroll: true })}
            className="rounded-[5px] bg-background"
          />
        </span>
      ) : null}
    </div>
  );
}

/** The branches archived for the team, a box per repository, with "n more". */
function ArchivedBranches({ data, onMore }: { data: TeamArchiveResponse; onMore: (group: string) => void }) {
  const sections = useMemo(() => {
    const repositories = new Map(data.repositories.map((repository) => [repository.key, repository]));
    const branches = new Map(data.branches.map((branch) => [`${branch.repositoryKey}\u0000${branch.branchName}`, branch]));
    return data.groups.flatMap((group) => {
      const repository = repositories.get(group.key);
      if (!repository) return [];
      const key = `r:${group.key}`;
      return [{ key, repository, branches: group.roots.flatMap((name) => branches.get(`${group.key}\u0000${name}`) ?? []), remaining: Math.max(0, group.total - group.roots.length), group: group.key }];
    });
  }, [data]);
  const keys = useMemo(
    () => sections.flatMap((section) => [section.key, ...section.branches.map((branch) => `${section.key}/b:${branch.branchName}`), ...(section.remaining ? [`${section.key}/more`] : [])]),
    [sections],
  );
  const keyboard = useRowsKeyboard(keys);
  return (
    <div role="tree" aria-label={`Branches archived for ${data.team.name}`} onKeyDown={keyboard.onKeyDown} className="@container/team flex flex-col gap-4">
      {sections.map((section) => (
        <div key={section.key} role="none" className="overflow-hidden rounded-[10px] border border-border bg-background">
          <SectionHeaderRow rowKey={section.key} header={{ kind: "repository", repository: section.repository }} tabStop={keyboard.tabStopKey === section.key} onFocusRow={keyboard.onRowFocus} />
          {section.branches.map((branch) => {
            const rowKey = `${section.key}/b:${branch.branchName}`;
            return <ArchivedBranchRow key={rowKey} rowKey={rowKey} parentKey={section.key} team={data.team} branch={branch} tabStop={keyboard.tabStopKey === rowKey} onFocusRow={keyboard.onRowFocus} />;
          })}
          {section.remaining ? (
            <MoreRow
              rowKey={`${section.key}/more`}
              parentKey={section.key}
              depth={2}
              label={`Show ${Math.min(TEAM_GROUP_PAGE, section.remaining)} more of the ${section.remaining} not shown`}
              tabStop={keyboard.tabStopKey === `${section.key}/more`}
              onFocusRow={keyboard.onRowFocus}
              onActivate={() => onMore(section.group)}
            >
              {Math.min(TEAM_GROUP_PAGE, section.remaining)} more
            </MoreRow>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** The conversations archived for the team, in the team page's rows. */
function ArchivedSessions({ data, viewerId, onMore }: { data: TeamArchiveResponse; viewerId: string | null; onMore: (group: string) => void }) {
  const now = useMinute();
  const items = useMemo(() => {
    const result = new Map<string, TeamItem>();
    const repositories = new Map(data.repositories.map((repository) => [repository.key, repository]));
    const branches = new Map(data.sessions.branches.map((branch) => [`${branch.repositoryKey}\u0000${branch.branchName}`, branch]));
    const archives = new Map(data.sessions.archives.map((archive) => [archive.sessionId, archive]));
    // A sub-agent's row has its conversation's archive and the reader's choice about it.
    const roots = conversationRoots(data.sessions.rows);
    for (const row of data.sessions.rows) {
      const root = roots.get(row.id) ?? row.id;
      const branch = branches.get(`${row.repositoryKey}\u0000${row.branchName}`);
      const archive = archives.get(root);
      result.set(
        row.id,
        teamItem(row, {
          team: data.team,
          readerProjectId: repositories.get(row.repositoryKey)?.readerProjectId ?? null,
          canManage: branch?.canManage ?? false,
          review: branch?.review ?? null,
          choice: data.choices[root] ?? null,
          teamArchive: archive ? { scope: "session", archivedAt: archive.archivedAt, archivedBy: archive.archivedBy } : null,
        }),
      );
    }
    return result;
  }, [data]);
  const families = useMemo(() => buildSessionFamilies([...items.values()].map((item) => item.session)), [items]);
  // Sub-agents' groups (the sidebar's tree): the pages' own, remembered on the device.
  const groups = useSubagentGroups(PAGE_SUBAGENTS_KEY, NO_REVEAL, "");
  const factsOf = useConversationFacts(families);
  const sections = useMemo(() => buildTeamArchiveSections({ data, items, families, groups, factsOf }), [data, items, families, groups, factsOf]);
  return (
    <TeamTree
      label={`Sessions archived for ${data.team.name}`}
      sections={sections}
      items={items}
      team={data.team}
      viewerId={viewerId}
      unreadable={data.unreadableSubagents}
      groups={groups}
      onMore={onMore}
      now={now}
    />
  );
}

/** The Archive's two parts, Sessions and Branches, with how many each holds. */
function ArchiveViews({ view, counts, onView }: { view: ArchiveView; counts: Record<ArchiveView, number>; onView: (view: ArchiveView) => void }) {
  const views: Array<{ id: ArchiveView; label: string }> = [
    { id: "sessions", label: "Sessions" },
    { id: "branches", label: "Branches" },
  ];
  return (
    <div role="tablist" aria-label="Archive" className="flex shrink-0 overflow-hidden rounded-md border border-border">
      {views.map((entry) => (
        <button
          key={entry.id}
          type="button"
          role="tab"
          id={`team-archive-tab-${entry.id}`}
          aria-selected={view === entry.id}
          aria-controls={`team-archive-panel-${entry.id}`}
          onClick={() => onView(entry.id)}
          className={cn(
            "flex h-8 cursor-pointer items-center gap-1.5 border-l border-border px-3 text-[13px] first:border-l-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50",
            view === entry.id ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
          )}
        >
          {entry.label}
          <span className="tabular-nums text-muted-foreground">{counts[entry.id].toLocaleString()}</span>
        </button>
      ))}
    </div>
  );
}

/** "n more": a repository's next ten. */
const nextPage = (pages: ReadonlyMap<string, number>, group: string): ReadonlyMap<string, number> => new Map(pages).set(group, (pages.get(group) ?? TEAM_GROUP_PAGE) + TEAM_GROUP_PAGE);

export function TeamArchiveList({ team, viewerId, children }: { team: string; viewerId: string | null; children: (data: TeamArchiveResponse | undefined, error: unknown, body: ReactNode) => ReactNode }) {
  // The part the reader chose; until they choose, Sessions, or Branches while the team archived no session.
  const [chosen, setChosen] = useState<ArchiveView | null>(null);
  const [branchPages, setBranchPages] = useState<ReadonlyMap<string, number>>(new Map());
  const [sessionPages, setSessionPages] = useState<ReadonlyMap<string, number>>(new Map());
  const pages = useMemo(
    () => ({ branches: new Map<string, number>([["*", TEAM_GROUP_PAGE], ...branchPages]), sessions: new Map<string, number>([["*", TEAM_GROUP_PAGE], ...sessionPages]) }),
    [branchPages, sessionPages],
  );
  const moreSessions = useCallback((group: string) => setSessionPages((current) => nextPage(current, group)), []);
  const moreBranches = useCallback((group: string) => setBranchPages((current) => nextPage(current, group)), []);
  const query = useTeamArchiveQuery(team, pages);
  const data = query.data?.status === 200 ? query.data.payload : undefined;
  if (!data) return <>{children(undefined, query.error, null)}</>;
  const counts = { sessions: data.tabs.archiveSessions, branches: data.tabs.archiveBranches };
  const view: ArchiveView = chosen ?? (counts.sessions === 0 && counts.branches > 0 ? "branches" : "sessions");
  const empty = view === "sessions" ? !data.sessions.groups.length : !data.groups.length;
  const body = (
    <div className="space-y-3" aria-busy={query.isFetching && query.isPlaceholderData ? true : undefined}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <ArchiveViews view={view} counts={counts} onView={setChosen} />
        <p className="min-w-0 text-xs text-muted-foreground">What {data.team.name} put away, by repository. Members' own work keeps going.</p>
      </div>
      <div role="tabpanel" id={`team-archive-panel-${view}`} aria-labelledby={`team-archive-tab-${view}`}>
        {empty ? (
          <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
            {view === "sessions"
              ? `No session is archived for ${data.team.name}. ${data.team.name}'s admins and a session's owner archive it for ${data.team.name} from its menu on Active: it moves here and, by default, out of members' sidebars.`
              : `No branch is archived for ${data.team.name}. Archive for ${data.team.name}… in a branch's menu puts it here, with its sessions; members' own archives never do.`}
          </div>
        ) : view === "sessions" ? (
          <ArchivedSessions data={data} viewerId={viewerId} onMore={moreSessions} />
        ) : (
          <ArchivedBranches data={data} onMore={moreBranches} />
        )}
      </div>
    </div>
  );
  return <>{children(data, null, body)}</>;
}
