/**
 * The Archived page's Sessions tab:
 * the user's own archived conversations and teammates' sessions archived for the user
 * or for a team, rendered in the unified DataTable with Shift multi-select, bounded
 * scrolling, sortable columns, search, structured filters, and floating selection bar.
 */
import { useCallback, useMemo, useState } from "react";
import { Link } from "@richie-router/react";
import { Archive, ArchiveRestore, Bot, Clock, Loader2, MessageSquare, Trash2, Users } from "lucide-react";
import { api, type client } from "@/api/client";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { SessionStatusIcon } from "@/app/components/SessionExecutionIndicator";
import { Button } from "@/components/ui/button";
import {
  DATA_TABLE_QUIET_TEXT_CLASS,
  DataTable,
  type DataTableColumn,
  type DataTableFilterField,
} from "@/components/ui/data-table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { archiveForMe, unarchiveForMe, type ReaderChoiceSubject } from "@/app/teams/reader-choices";
import { AppLink, TEAMS_QUERY_KEY, teamStatusPresentation } from "@/app/teams/team-ui";
import { cn } from "@/lib/utils";
import { sessionExecutionOf, sessionStatusIndicator } from "../../../shared/session-execution";
import { teamRepositoryLabel } from "../../../shared/teams";
import type { ArchivedSession, ArchivedTeammateSession, TeamArchiveRef } from "../../../contract";
import { formatDay, teamArchiveLabel } from "./archive-model";
import { DeleteArchivedSessionsDialog, ReviewDialog, SuggestionBanner, TeamSuggestionReview } from "./archived-session-dialogs";
import { chatLink, firstName, OwnerName, RowExtra, sessionName } from "./archived-session-rows";
import { archivedWhen, plural } from "./session-archive-model";
import { useSessionArchive } from "./session-archive";

type Project = { id: string; slug: string };
type ArchivedPayload = Awaited<ReturnType<typeof client.getArchivedSessions>>["payload"];
type TeamName = { slug: string; name: string };
/** The project filter: a project's ID, the workspace chats, or every project. */
export type ArchivedProjectFilter = string | null;
export const WORKSPACE_FILTER = "workspace";
/** Whose archived sessions the tab shows: mine and my teams' (null), mine, or `team:<slug>`. */
export type ArchivedWhose = null | "mine" | `team:${string}`;

export function parseArchivedWhose(value: string | null): ArchivedWhose {
  if (value === "mine") return "mine";
  return value?.startsWith("team:") && value.length > "team:".length ? (value as `team:${string}`) : null;
}

type TableRow =
  | {
      kind: "own";
      key: string;
      session: ArchivedSession;
      name: string;
      locationText: string;
      archivedAt: string | null;
      archivedMs: number | null;
      lastActiveAt: string;
      lastActiveMs: number | null;
      sourceId: string;
      sourceLabel: string;
      why: string;
      subagents: number;
    }
  | {
      kind: "teammate";
      key: string;
      entry: ArchivedTeammateSession;
      name: string;
      projectSlug: string;
      locationText: string;
      archivedAt: string | null;
      archivedMs: number | null;
      lastActiveAt: string;
      lastActiveMs: number | null;
      sourceId: string;
      sourceLabel: string;
      why: string;
      subagents: number;
    };

const ownKey = (sessionId: string) => `own:${sessionId}`;

const subjectOf = (entry: ArchivedTeammateSession): ReaderChoiceSubject => ({
  target: { kind: "session", sessionId: entry.session.id },
  name: entry.session.name,
  ownerName: entry.session.owner.name,
});

function whenWords(value: string, now = Date.now()): string {
  const seconds = (now - Date.parse(value)) / 1000;
  if (!Number.isFinite(seconds)) return formatDay(value);
  if (seconds < 60) return "just now";
  if (seconds < 60 * 60) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 24 * 60 * 60) return `${Math.round(seconds / 3600)} h ago`;
  return formatDay(value);
}

const teamArchiveWords = (archive: TeamArchiveRef) => teamArchiveLabel(archive, whenWords);

function choiceInfo(entry: ArchivedTeammateSession): { archivedAt: string | null; why: string } {
  const choice = entry.session.place.choice;
  if (!choice) return { archivedAt: null, why: "Archived for you" };
  return {
    archivedAt: choice.at,
    why: choice.scope === "branch" ? `Archived for you with its branch, ${whenWords(choice.at)}` : `Archived for you ${whenWords(choice.at)}`,
  };
}

function ownInProject(session: ArchivedSession, project: ArchivedProjectFilter): boolean {
  return !project ? true : project === WORKSPACE_FILTER ? session.target.type === "workspace" : session.target.type === "project" && session.target.projectId === project;
}

function teammateInProject(entry: ArchivedTeammateSession, project: ArchivedProjectFilter): boolean {
  return !project || entry.readerProjectId === project;
}

function teammateInWhose(entry: ArchivedTeammateSession, whose: ArchivedWhose): boolean {
  if (!whose) return true;
  if (whose === "mine") return false;
  const slug = whose.slice("team:".length);
  return entry.session.teams.some((team) => team.slug === slug) || entry.session.place.teamArchives.some((archive) => archive.team.slug === slug);
}

export function archivedSessionCount(payload: ArchivedPayload, project: ArchivedProjectFilter, whose: ArchivedWhose): number {
  const own = whose === null || whose === "mine" ? payload.sessions.filter((session) => ownInProject(session, project)).length : 0;
  return own + payload.teammates.filter((entry) => teammateInProject(entry, project) && teammateInWhose(entry, whose)).length;
}

function parseMs(value: string | null | undefined): number | null {
  const ms = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(ms) ? ms : null;
}

function useArchiveTeams(payload: ArchivedPayload | null): TeamName[] {
  const teamsQuery = api.listTeams.useQuery({ queryKey: [...TEAMS_QUERY_KEY], queryData: {} });
  const listed = teamsQuery.data?.status === 200 ? teamsQuery.data.payload.teams : null;
  return useMemo(() => {
    const teams = new Map<string, string>();
    for (const team of listed ?? []) teams.set(team.slug, team.name);
    for (const entry of payload?.teammates ?? []) {
      for (const team of entry.session.teams) if (!teams.has(team.slug)) teams.set(team.slug, team.name);
      for (const archive of entry.session.place.teamArchives) if (!teams.has(archive.team.slug)) teams.set(archive.team.slug, archive.team.name);
    }
    return [...teams].map(([slug, name]) => ({ slug, name })).sort((left, right) => left.name.localeCompare(right.name));
  }, [listed, payload]);
}

export function ArchivedWhoseFilter({ query, whose, onWhose }: { query: ReturnType<typeof useArchivedSessionsQuery>; whose: ArchivedWhose; onWhose: (whose: ArchivedWhose) => void }) {
  const payload = query.data?.status === 200 ? query.data.payload : null;
  const teams = useArchiveTeams(payload);
  if (!teams.length) return null;
  const chosenTeam = whose?.startsWith("team:") ? whose.slice("team:".length) : null;
  return (
    <Select value={whose ?? "all"} onValueChange={(value) => onWhose(value === "all" ? null : parseArchivedWhose(value))}>
      <SelectTrigger size="sm" aria-label="Whose archived sessions" className="h-8 max-w-[14rem] min-w-0">
        <Users aria-hidden className="size-3.5" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">Mine and my teams'</SelectItem>
        <SelectItem value="mine">Mine</SelectItem>
        {teams.map((team) => (
          <SelectItem key={team.slug} value={`team:${team.slug}`}>
            {team.name}
          </SelectItem>
        ))}
        {chosenTeam && !teams.some((team) => team.slug === chosenTeam) ? <SelectItem value={`team:${chosenTeam}`}>{chosenTeam}</SelectItem> : null}
      </SelectContent>
    </Select>
  );
}

type Reviewing = { kind: "idle" } | { kind: "team"; slug: string } | { kind: "frozen" };

export function ArchivedSessionsTab({
  userId,
  projects,
  project,
  onProject,
  whose,
  query,
}: {
  userId: string;
  projects: readonly Project[];
  project: ArchivedProjectFilter;
  onProject: (project: ArchivedProjectFilter) => void;
  whose: ArchivedWhose;
  query: ReturnType<typeof useArchivedSessionsQuery>;
}) {
  const { archive, unarchive } = useSessionArchive();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [reviewing, setReviewing] = useState<Reviewing | null>(null);
  const [deleting, setDeleting] = useState<ArchivedSession[] | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

  const payload = query.data?.status === 200 ? query.data.payload : null;
  const sessions = useMemo(() => payload?.sessions ?? [], [payload]);
  const teammates = useMemo(() => payload?.teammates ?? [], [payload]);
  const teams = useArchiveTeams(payload);
  const slugs = useMemo(() => new Map(projects.map((entry) => [entry.id, entry.slug])), [projects]);

  const projectLabel = useCallback((projectId: string, fallback?: string) => slugs.get(projectId) ?? fallback ?? "A project", [slugs]);
  // Your project for a teammate's session, or the team's where you have none for its repository.
  const teammateProject = useCallback(
    ({ readerProjectId, session }: ArchivedTeammateSession) => (readerProjectId ? projectLabel(readerProjectId, session.projectSlug ?? undefined) : (session.projectSlug ?? teamRepositoryLabel(session.repositoryKey))),
    [projectLabel],
  );

  const rows = useMemo<TableRow[]>(() => {
    const out: TableRow[] = [];
    if (whose === null || whose === "mine") {
      for (const session of sessions) {
        if (!ownInProject(session, project)) continue;
        const loc =
          session.target.type === "project" ? `${session.target.projectSlug} / ${session.target.branchName}` : "No project";
        out.push({
          kind: "own",
          key: ownKey(session.sessionId),
          session,
          name: sessionName(session),
          locationText: loc,
          archivedAt: session.archivedAt,
          archivedMs: parseMs(session.archivedAt ?? session.lastActiveAt),
          lastActiveAt: session.lastActiveAt,
          lastActiveMs: parseMs(session.lastActiveAt),
          sourceId: "own",
          sourceLabel: "Archived by you",
          why: archivedWhen(session, userId),
          subagents: session.subagents,
        });
      }
    }
    const onlyTeam = whose?.startsWith("team:") ? whose.slice("team:".length) : null;
    for (const entry of teammates) {
      if (!teammateInProject(entry, project) || !teammateInWhose(entry, whose)) continue;
      const pSlug = teammateProject(entry);
      const loc = entry.session.branchName === null ? pSlug : `${pSlug} / ${entry.session.branchName}`;
      if (entry.session.place.reason === "you") {
        const info = choiceInfo(entry);
        out.push({
          kind: "teammate",
          key: `teammate:${entry.session.id}`,
          entry,
          name: sessionName(entry.session),
          projectSlug: pSlug,
          locationText: loc,
          archivedAt: info.archivedAt,
          archivedMs: parseMs(info.archivedAt ?? entry.lastActiveAt),
          lastActiveAt: entry.lastActiveAt,
          lastActiveMs: parseMs(entry.lastActiveAt),
          sourceId: "you",
          sourceLabel: "Archived for you",
          why: info.why,
          subagents: entry.subagents,
        });
      } else {
        const archives = [...new Map(entry.session.place.teamArchives.map((a) => [a.team.slug, a])).values()];
        const chosen = onlyTeam ? archives.find((a) => a.team.slug === onlyTeam) : archives[0];
        const team = chosen?.team ?? entry.session.team;
        out.push({
          kind: "teammate",
          key: `teammate:${entry.session.id}`,
          entry,
          name: sessionName(entry.session),
          projectSlug: pSlug,
          locationText: loc,
          archivedAt: chosen?.archivedAt ?? null,
          archivedMs: parseMs(chosen?.archivedAt ?? entry.lastActiveAt),
          lastActiveAt: entry.lastActiveAt,
          lastActiveMs: parseMs(entry.lastActiveAt),
          sourceId: `team:${team.slug}`,
          sourceLabel: `Archived for ${team.name}`,
          why: chosen ? teamArchiveWords(chosen) : `Archived for ${team.name}`,
          subagents: entry.subagents,
        });
      }
    }
    return out;
  }, [sessions, teammates, project, whose, userId, teammateProject]);

  const run = useCallback(async (keys: readonly string[], action: () => Promise<unknown>) => {
    setBusy((previous) => new Set([...previous, ...keys]));
    try {
      await action();
      setSelected((previous) => new Set([...previous].filter((key) => !keys.includes(key))));
    } finally {
      setBusy((previous) => new Set([...previous].filter((key) => !keys.includes(key))));
    }
  }, []);

  const unarchiveOwn = useCallback(
    (list: readonly ArchivedSession[]) =>
      run(
        list.map((session) => ownKey(session.sessionId)),
        () => unarchive(list.map((session) => session.sessionId)),
      ),
    [run, unarchive],
  );
  const unarchiveTeammates = useCallback(
    (entries: readonly ArchivedTeammateSession[]) =>
      run(
        entries.map((entry) => `teammate:${entry.session.id}`),
        () => unarchiveForMe(entries.map(subjectOf)),
      ),
    [run],
  );

  const suggestions = payload?.suggestions;
  const teamSuggestions = (suggestions?.teams ?? []).filter((entry) => entry.sessions.length);

  const projectOptions = useMemo(() => {
    const listed = new Set([
      ...sessions.map((session) => (session.target.type === "project" ? session.target.projectId : WORKSPACE_FILTER)),
      ...teammates.flatMap((entry) => entry.readerProjectId ?? []),
    ]);
    if (project) listed.add(project);
    return [...listed]
      .map((id) => ({ id, label: id === WORKSPACE_FILTER ? "No project" : (slugs.get(id) ?? projectSlugOf(sessions, teammates, id) ?? "A project") }))
      .sort((left, right) => left.label.localeCompare(right.label));
  }, [sessions, teammates, slugs, project]);

  const columns = useMemo<readonly DataTableColumn<TableRow>[]>(
    () => [
      {
        id: "session",
        label: "Session",
        className: "flex min-w-0 flex-1 flex-col justify-center py-1",
        sortable: true,
        defaultDirection: "asc",
        sortValue: (row) => row.name,
        render: (row) => {
          if (row.kind === "own") {
            const { session } = row;
            const execution = sessionExecutionOf({ execution: session.execution });
            const status = sessionStatusIndicator(session.asks ? { ...execution, requests: Math.max(1, execution.requests ?? 0) } : execution, { done: true });
            const indicator = session.asks ? { ...status, description: "It asks you something: unarchive it to answer." } : status;
            return (
              <>
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="flex w-4 shrink-0 justify-center">
                    <SessionStatusIcon indicator={indicator} palette="list" fallback={<MessageSquare className="size-3.5 text-muted-foreground" aria-label="Idle" />} />
                  </span>
                  <Link {...chatLink(session)} data-row-primary-link="" className="min-w-0 truncate text-[12.5px] font-medium text-foreground hover:underline">
                    {row.name}
                  </Link>
                </span>
                <span className={cn("mt-0.5 pl-[22px] text-[11px]", DATA_TABLE_QUIET_TEXT_CLASS)}>
                  <span className="@min-[40rem]/table:hidden">{row.why} · </span>
                  <span className="@min-[48rem]/table:hidden">{row.locationText} · </span>
                  <span className="@min-[58rem]/table:hidden">active {formatDay(row.lastActiveAt)}</span>
                  {session.branchArchived ? <span className="ml-1">· branch archived</span> : null}
                </span>
                <div className="pl-[22px] text-[11px] text-muted-foreground empty:hidden">
                  <RowExtra review={session.review} subagents={session.subagents} asks={session.asks} />
                </div>
              </>
            );
          }
          const { entry } = row;
          const { indicator } = teamStatusPresentation(entry.session, userId);
          const owner = firstName(entry.session.owner.name);
          return (
            <>
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="flex w-4 shrink-0 justify-center">
                  <SessionStatusIcon indicator={indicator} palette="list" fallback={<MessageSquare className="size-3.5 text-muted-foreground" aria-label="Idle" />} />
                </span>
                <AppLink href={entry.session.path} data-row-primary-link="" className="min-w-0 truncate text-[12.5px] font-medium text-foreground hover:underline">
                  {row.name}
                </AppLink>
                <OwnerName name={entry.session.owner.name} />
              </span>
              <span className={cn("mt-0.5 pl-[22px] text-[11px]", DATA_TABLE_QUIET_TEXT_CLASS)}>
                <span className="@min-[40rem]/table:hidden">{row.why} · </span>
                <span className="@min-[48rem]/table:hidden">{row.locationText} · </span>
                <span className="@min-[58rem]/table:hidden">active {formatDay(row.lastActiveAt)}</span>
                {entry.session.archived ? (
                  <span title={`${entry.session.owner.name} archived it: it's read-only until they unarchive it.`}> · frozen by {owner}</span>
                ) : null}
              </span>
              <div className="pl-[22px] text-[11px] text-muted-foreground empty:hidden">
                <RowExtra review={entry.review} subagents={entry.subagents} />
              </div>
            </>
          );
        },
      },
      {
        id: "location",
        label: "Location",
        className: "hidden w-[220px] shrink-0 items-center @min-[48rem]/table:flex",
        sortable: true,
        defaultDirection: "asc",
        sortValue: (row) => row.locationText,
        render: (row) => {
          if (row.kind === "own") {
            const { target } = row.session;
            if (target.type !== "project") return <span className={cn("truncate text-[11px]", DATA_TABLE_QUIET_TEXT_CLASS)}>No project</span>;
            return (
              <span className={cn("truncate text-[11px]", DATA_TABLE_QUIET_TEXT_CLASS)} title={row.locationText}>
                {target.projectSlug} / <span className="font-mono text-foreground/80">{target.branchName}</span>
              </span>
            );
          }
          return (
            <span className={cn("truncate text-[11px]", DATA_TABLE_QUIET_TEXT_CLASS)} title={row.locationText}>
              {row.projectSlug}
              {row.entry.session.branchName === null ? null : (
                <>
                  {" "}/ <span className="font-mono text-foreground/80">{row.entry.session.branchName}</span>
                </>
              )}
            </span>
          );
        },
      },
      {
        id: "archived",
        label: "Archived",
        align: "right",
        className: "hidden w-[164px] shrink-0 items-center justify-end @min-[40rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (row) => row.archivedMs,
        render: (row) => (
          <span
            className={cn("truncate text-[11px] tabular-nums", DATA_TABLE_QUIET_TEXT_CLASS)}
            title={row.why}
          >
            {row.why}
          </span>
        ),
      },
      {
        id: "active",
        label: "Last active",
        align: "right",
        className: "hidden w-[112px] shrink-0 items-center justify-end @min-[58rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (row) => row.lastActiveMs,
        render: (row) => (
          <span
            className={cn("text-[11px] tabular-nums", DATA_TABLE_QUIET_TEXT_CLASS)}
            title={`Last active ${new Date(row.lastActiveAt).toLocaleString()}`}
          >
            {formatDay(row.lastActiveAt)}
          </span>
        ),
      },
      {
        id: "actions",
        label: "Actions",
        srOnlyLabel: true,
        align: "right",
        className: "flex w-[108px] shrink-0 items-center justify-end gap-1 @min-[36rem]/table:w-[164px]",
        render: (row) => {
          const isBusy = busy.has(row.key);
          if (row.kind === "own") {
            return (
              <>
                <Button asChild variant="ghost" size="xs">
                  <Link {...chatLink(row.session)}>Open</Link>
                </Button>
                <Button variant="outline" size="xs" disabled={isBusy} onClick={() => void unarchiveOwn([row.session])}>
                  {isBusy ? <Loader2 className="animate-spin" /> : <ArchiveRestore />}
                  <span className="sr-only @min-[36rem]/table:not-sr-only">Unarchive</span>
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Delete ${row.name}`}
                  title={`Delete ${row.name}`}
                  disabled={isBusy}
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setDeleting([row.session])}
                >
                  <Trash2 />
                </Button>
              </>
            );
          }
          return (
            <>
              <Button asChild variant="ghost" size="xs">
                <AppLink href={row.entry.session.path}>Open</AppLink>
              </Button>
              <Button
                variant="outline"
                size="xs"
                disabled={isBusy}
                title="Back in your list only; nobody else's list changes"
                onClick={() => void unarchiveTeammates([row.entry])}
              >
                {isBusy ? <Loader2 className="animate-spin" /> : <ArchiveRestore />}
                <span className="sr-only @min-[36rem]/table:not-sr-only">Unarchive for me</span>
              </Button>
            </>
          );
        },
      },
    ],
    [userId, busy, unarchiveOwn, unarchiveTeammates],
  );

  const filters = useMemo<readonly DataTableFilterField<TableRow>[]>(() => {
    const sources = [...new Map(rows.map((r) => [r.sourceId, r.sourceLabel])).entries()].map(([value, label]) => ({ value, label }));
    const fields: DataTableFilterField<TableRow>[] = [];
    if (sources.length > 1) {
      fields.push({
        id: "source",
        label: "Source",
        icon: Users,
        type: "select",
        options: sources,
        getValue: (row) => row.sourceId,
      });
    }
    fields.push(
      {
        id: "archivedAt",
        label: "Archived",
        icon: Clock,
        type: "period",
        getTimestamp: (row) => row.archivedMs,
      },
      {
        id: "lastActive",
        label: "Last active",
        icon: Clock,
        type: "period",
        getTimestamp: (row) => row.lastActiveMs,
      },
      {
        id: "subagents",
        label: "Sub-agents",
        icon: Bot,
        type: "boolean",
        notWords: ["Has sub-agents", "No sub-agents"],
        getValue: (row) => row.subagents > 0,
      },
    );
    return fields;
  }, [rows]);

  if (query.isLoading)
    return (
      <div role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading archived sessions…
      </div>
    );

  return (
    <div className="space-y-5">
      {query.isError ? (
        <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm">
          Could not load your archived sessions. Use Refresh to retry.
        </p>
      ) : null}

      {suggestions && (suggestions.total > 0 || teamSuggestions.length > 0 || suggestions.frozen.total > 0) ? (
        <div className="space-y-2">
          {suggestions.total > 0 ? (
            <SuggestionBanner review={`Review ${suggestions.total.toLocaleString()}…`} onReview={() => setReviewing({ kind: "idle" })}>
              <span className="font-medium">
                {suggestions.total === 1 ? "1 session is" : `${suggestions.total.toLocaleString()} sessions are`} done and {suggestions.total === 1 ? "hasn't" : "haven't"} been touched for{" "}
                {suggestions.days} days.
              </span>{" "}
              <span className="text-muted-foreground">Nothing is archived by itself.</span>
            </SuggestionBanner>
          ) : null}
          {teamSuggestions.map((entry) => {
            const count = entry.sessions.length;
            return (
              <SuggestionBanner key={entry.team.slug} review={`Review ${count.toLocaleString()}…`} onReview={() => setReviewing({ kind: "team", slug: entry.team.slug })}>
                <span className="font-medium">
                  {entry.team.name} archived {count === 1 ? "one of your sessions" : `${count.toLocaleString()} of your sessions`}.
                </span>{" "}
                <span className="text-muted-foreground">Archive {count === 1 ? "it" : "them"} for you too? Nothing is archived by itself.</span>
              </SuggestionBanner>
            );
          })}
          {suggestions.frozen.total > 0 ? (
            <SuggestionBanner review={`Review ${suggestions.frozen.total.toLocaleString()}…`} onReview={() => setReviewing({ kind: "frozen" })}>
              <span className="font-medium">
                {suggestions.frozen.total === 1
                  ? "1 session in your list was archived by its owner."
                  : `${suggestions.frozen.total.toLocaleString()} sessions in your list were archived by their owners.`}
              </span>{" "}
              <span className="text-muted-foreground">Archive {suggestions.frozen.total === 1 ? "it" : "them"} for you too?</span>
            </SuggestionBanner>
          ) : null}
        </div>
      ) : null}

      {!sessions.length && !teammates.length && !query.isError ? (
        <div className="rounded-lg border border-dashed px-6 py-12 text-center">
          <Archive className="mx-auto mb-4 h-8 w-8 text-muted-foreground" />
          <h2 className="font-medium">No archived sessions</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Archive a session from its row in the sidebar, its menu (E), or a selection in All chats. It leaves your list, keeps everything, and comes back here when you
            unarchive it.
            {teams.length ? " Teammates' sessions archived for you, by you or by a team of yours, come here too." : ""}
          </p>
        </div>
      ) : (
        <DataTable
          rows={rows}
          getRowKey={(row) => row.key}
          columns={columns}
          ariaLabel="Archived sessions"
          maxHeight="tall"
          defaultSort={{ column: "archived", direction: "desc" }}
          itemNoun={["session", "sessions"]}
          searchPlaceholder="Search archived sessions"
          searchText={(row) =>
            row.kind === "own"
              ? `${row.name} ${row.locationText} ${row.why}`
              : `${row.name} ${row.locationText} ${row.entry.session.projectSlug ?? ""} ${row.entry.session.owner.name} ${row.why}`
          }
          toolbarMiddle={
            projectOptions.length > 0 ? (
              <Select value={project ?? "all"} onValueChange={(value) => onProject(value === "all" ? null : value)}>
                <SelectTrigger size="sm" aria-label="Project" className="h-7 min-w-32 text-xs max-md:h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All projects</SelectItem>
                  {projectOptions.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null
          }
          filters={filters}
          selectable={(row) => !busy.has(row.key)}
          getRowSelectLabel={(row) => `Select ${row.name}`}
          selectedKeys={selected}
          onSelectedKeysChange={setSelected}
          selectionLabel="Selected archived sessions"
          selectionActions={({ selectedRows }) => {
            const checkedOwn = selectedRows.flatMap((row) => (row.kind === "own" ? [row.session] : []));
            const checkedTeammates = selectedRows.flatMap((row) => (row.kind === "teammate" ? [row.entry] : []));
            return (
              <>
                {checkedOwn.length ? (
                  <Button variant="ghost" size="xs" onClick={() => void unarchiveOwn(checkedOwn)}>
                    <ArchiveRestore />
                    Unarchive{checkedOwn.length > 1 ? ` ${checkedOwn.length}` : ""}
                  </Button>
                ) : null}
                {checkedTeammates.length ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    title="Back in your list only; nobody else's list changes"
                    onClick={() => void unarchiveTeammates(checkedTeammates)}
                  >
                    <ArchiveRestore />
                    Unarchive for me{checkedTeammates.length > 1 ? ` ${checkedTeammates.length}` : ""}
                  </Button>
                ) : null}
                {checkedOwn.length ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/10"
                    onClick={() => setDeleting(checkedOwn)}
                  >
                    <Trash2 />
                    Delete{checkedOwn.length > 1 ? ` ${checkedOwn.length}` : ""}…
                  </Button>
                ) : null}
              </>
            );
          }}
        />
      )}

      {reviewing?.kind === "idle" && suggestions ? (
        <ReviewDialog
          title="Archive sessions you're done with?"
          description={
            <>
              {suggestions.total === 1 ? "This session is" : `These ${suggestions.total.toLocaleString()} sessions are`} done and {suggestions.total === 1 ? "hasn't" : "haven't"} been
              touched for {suggestions.days} days. Archiving takes them off your list, read-only, with everything kept; unarchive any of them whenever you like.
              {suggestions.total > suggestions.sessions.length ? ` The ${suggestions.sessions.length.toLocaleString()} untouched the longest are listed.` : ""}
            </>
          }
          items={suggestions.sessions.map((suggestion) => ({
            id: suggestion.sessionId,
            name: sessionName(suggestion),
            detail: `${suggestion.target.type === "project" ? `${projectLabel(suggestion.target.projectId)} · ${suggestion.target.branchName}` : "No project"} · last active ${formatDay(suggestion.lastActiveAt)}`,
          }))}
          checkLabel={(name) => `Archive ${name}`}
          confirm={(count) => `Archive ${count ? count.toLocaleString() : ""}`}
          onClose={() => setReviewing(null)}
          onConfirm={async (ids) => {
            await archive(ids);
            setReviewing(null);
          }}
        />
      ) : null}
      {reviewing?.kind === "team" ? (
        <TeamSuggestionReview
          suggestion={teamSuggestions.find((entry) => entry.team.slug === reviewing.slug)}
          projectLabel={projectLabel}
          onClose={() => setReviewing(null)}
          onArchive={archive}
        />
      ) : null}
      {reviewing?.kind === "frozen" && suggestions ? (
        <ReviewDialog
          title={suggestions.frozen.total === 1 ? "Archive this session for you?" : "Archive these sessions for you?"}
          description={
            <>
              {suggestions.frozen.total === 1 ? "Its owner archived it: it's read-only, and it stays in your lists" : "Their owners archived them: they're read-only, and they stay in your lists"} until you or
              a team of yours archives {suggestions.frozen.total === 1 ? "it" : "them"}. Archive for me takes {suggestions.frozen.total === 1 ? "it" : "them"} out of your lists only; nobody
              else's list changes.
              {suggestions.frozen.total > suggestions.frozen.sessions.length
                ? ` ${suggestions.frozen.sessions.length === 1 ? "One of them is" : `${suggestions.frozen.sessions.length.toLocaleString()} of them are`} listed.`
                : ""}
            </>
          }
          items={suggestions.frozen.sessions.map((suggestion) => ({
            id: suggestion.sessionId,
            name: sessionName(suggestion),
            lead: <OwnerName name={suggestion.owner.name} />,
            detail: `${projectLabel(suggestion.readerProjectId)} · ${suggestion.branchName}`,
          }))}
          checkLabel={(name) => `Archive ${name} for me`}
          confirm={(count) => `Archive ${count ? `${count.toLocaleString()} ` : ""}for me`}
          onClose={() => setReviewing(null)}
          onConfirm={async (ids) => {
            const chosen = new Set(ids);
            await archiveForMe(
              suggestions.frozen.sessions
                .filter((suggestion) => chosen.has(suggestion.sessionId))
                .map((suggestion) => ({ target: { kind: "session", sessionId: suggestion.sessionId }, name: suggestion.name, ownerName: suggestion.owner.name })),
            );
            setReviewing(null);
          }}
        />
      ) : null}
      {deleting ? (
        <DeleteArchivedSessionsDialog
          sessions={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(deleted) => setSelected((previous) => new Set([...previous].filter((key) => ![...deleted].some((sessionId) => key === ownKey(sessionId)))))}
        />
      ) : null}
    </div>
  );
}

function projectSlugOf(sessions: readonly ArchivedSession[], teammates: readonly ArchivedTeammateSession[], projectId: string): string | null {
  for (const session of sessions) if (session.target.type === "project" && session.target.projectId === projectId) return session.target.projectSlug;
  for (const entry of teammates) if (entry.readerProjectId === projectId) return entry.session.projectSlug;
  return null;
}

export function useArchivedSessionsQuery() {
  return api.getArchivedSessions.useQuery({ queryKey: ["getArchivedSessions"], queryData: { query: {} } });
}
