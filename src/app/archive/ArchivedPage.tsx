import { useCallback, useMemo, type ReactNode } from "react";
import { Link, useLocation } from "@richie-router/react";
import { useQueries } from "@tanstack/react-query";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  Clock,
  ExternalLink,
  FolderGit2,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  Loader2,
  MessageSquare,
  RefreshCw,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { api, client } from "@/api/client";
import { Onboarding } from "@/app/chat/onboarding";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { addressWith, replaceAddress } from "@/app/replace-address";
import { userDocsUrl } from "@/app/user-docs";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { Button } from "@/components/ui/button";
import {
  DATA_TABLE_QUIET_TEXT_CLASS,
  DataTable,
  type DataTableColumn,
  type DataTableFilterField,
  type DataTableQuickFilter,
} from "@/components/ui/data-table";
import { cn } from "@/lib/utils";
import { useArchiveDialogs } from "./archive-dialogs";
import {
  IDLE_SUGGESTION_DAYS,
  archivedBranchTarget,
  archivedByLabel,
  countBranches,
  countConversations,
  countFiles,
  formatDay,
  formatSize,
  isArchivedProject,
  isIdleBranch,
  type ArchiveBranchTarget,
  type ArchivedBranchRow,
  type LiveBranchRow,
} from "./archive-model";
import { usePrimaryBranches } from "./use-archive";
import { fullyMerged, mergedBranch, plural } from "@/app/sidebar/branch-state";
import { REVIEW_MARK_ICON, REVIEW_MARK_TONE } from "@/app/sidebar/row-parts";
import { PRODUCT_NAME } from "@/app/product-name";
import {
  ArchivedSessionsTab,
  ArchivedWhoseFilter,
  archivedSessionCount,
  parseArchivedWhose,
  useArchivedSessionsQuery,
  WORKSPACE_FILTER,
  type ArchivedProjectFilter,
  type ArchivedWhose,
} from "./ArchivedSessions";
import { useDocumentTitle } from "@/app/document-title";

type Project = Awaited<ReturnType<typeof client.getProjects>>["payload"][number];
type ArchivedEntry = { project: Project; branch: ArchivedBranchRow };
type SuggestionEntry = { project: Project; branch: LiveBranchRow; primary: string | null };
type ArchivedProjectEntry = {
  project: Project;
  branches: ArchivedBranchRow[];
  files: number;
  bytes: number;
  sessions: number;
};

/** The page's tabs: Sessions first, then Branches and Projects. */
type ArchivedTab = "sessions" | "branches" | "projects";
const TABS: ReadonlyArray<{ id: ArchivedTab; label: string }> = [
  { id: "sessions", label: "Sessions" },
  { id: "branches", label: "Branches" },
  { id: "projects", label: "Projects" },
];

const REVIEW_STATE_WORDS = { draft: "draft", open: "open", merged: "merged", closed: "closed" } as const;

const parseTime = (value: string | null | undefined) => {
  const ms = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(ms) ? ms : null;
};

/**
 * The Archived view (`/archived`), under three tabs: Sessions, Branches (archived branches + archive suggestions), and
 * Projects. Every list uses the unified
 * DataTable with Shift multi-select, bounded scrolling, column sorting, search, structured filter chips, and
 * floating selection bars.
 */
export function ArchivedPage() {
  useDocumentTitle("Archived");
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  if (userQuery.isLoading) return <div role="status" className="p-8 text-sm text-muted-foreground">Loading archived work…</div>;
  if (userQuery.data?.status !== 200) return <Onboarding prompt="" onSuccess={() => void userQuery.refetch()} />;
  return <ArchivedView userId={userQuery.data.payload.id} />;
}

function ArchivedView({ userId }: { userId: string }) {
  const openDialog = useArchiveDialogs();
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const { searchStr } = useLocation();
  const address = useMemo(() => new URLSearchParams(searchStr), [searchStr]);
  const tab: ArchivedTab = address.get("tab") === "branches" ? "branches" : address.get("tab") === "projects" ? "projects" : "sessions";
  const projectFilter: ArchivedProjectFilter = address.get("project") || null;
  const whose: ArchivedWhose = parseArchivedWhose(address.get("whose"));
  const setTab = (next: ArchivedTab) => replaceAddress(addressWith({ tab: next }));
  const setProjectFilter = (next: ArchivedProjectFilter) => replaceAddress(addressWith({ project: next }));
  const setWhose = (next: ArchivedWhose) => replaceAddress(addressWith({ whose: next }));
  const inFilter = useCallback((projectId: string) => !projectFilter || projectFilter === projectId, [projectFilter]);

  const sessionsQuery = useArchivedSessionsQuery();
  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const projects = useMemo(() => projectsQuery.data?.payload ?? [], [projectsQuery.data]);
  const branchQueries = useQueries({
    queries: projects.map((project) => ({
      queryKey: ["getProjectBranches", project.id],
      queryFn: () => client.getProjectBranches({ params: { projectId: project.id } }),
    })),
  });
  const primaries = usePrimaryBranches(projects.map((project) => project.id));
  const lists = useMemo(
    () => new Map(projects.map((project, index) => [project.id, branchQueries[index]?.data?.payload])),
    [projects, branchQueries],
  );
  const loading = projectsQuery.isLoading || branchQueries.some((query) => query.isLoading);
  const failedLists = branchQueries.filter((query) => query.isError).length;
  const refreshing = projectsQuery.isFetching || sessionsQuery.isFetching || branchQueries.some((query) => query.isFetching);
  const refresh = () => {
    void projectsQuery.refetch();
    void sessionsQuery.refetch();
    for (const query of branchQueries) void query.refetch();
  };

  const archivedProjects = useMemo<ArchivedProjectEntry[]>(
    () =>
      projects.filter(isArchivedProject).map((project) => {
        const branches = (lists.get(project.id)?.archived ?? []).filter((branch) => !branch.deleting);
        return {
          project,
          branches,
          files: branches.reduce((sum, branch) => sum + branch.files, 0),
          bytes: branches.reduce((sum, branch) => sum + branch.bytes, 0),
          sessions: branches.reduce((sum, branch) => sum + (branch.sessionCount ?? 0), 0),
        };
      }),
    [projects, lists],
  );
  const liveProjects = useMemo(() => projects.filter((project) => !isArchivedProject(project)), [projects]);

  const archivedBranches = useMemo<ArchivedEntry[]>(
    () =>
      liveProjects
        .filter((project) => inFilter(project.id))
        .flatMap((project) => (lists.get(project.id)?.archived ?? []).map((branch) => ({ project, branch }))),
    [liveProjects, inFilter, lists],
  );

  const suggestions = useMemo<SuggestionEntry[]>(
    () =>
      liveProjects
        .filter((project) => inFilter(project.id))
        .flatMap((project) => {
          const primary = lists.get(project.id)?.primaryBranch ?? primaries.get(project.id) ?? null;
          if (!primary) return [];
          return (lists.get(project.id)?.branches ?? [])
            .filter((branch) => !branch.deletion && !branch.state.primary && branch.branchName !== primary && (mergedBranch(branch.state) || isIdleBranch(branch)))
            .map((branch) => ({ project, branch, primary }));
        })
        .sort(
          (a, b) =>
            Number(mergedBranch(b.branch.state)) - Number(mergedBranch(a.branch.state)) ||
            Date.parse(a.branch.lastSessionAt ?? a.branch.createdAt) - Date.parse(b.branch.lastSessionAt ?? b.branch.createdAt),
        ),
    [liveProjects, inFilter, lists, primaries],
  );

  const mergedSuggestions = useMemo(() => suggestions.filter((entry) => mergedBranch(entry.branch.state)).length, [suggestions]);
  const suggestionProjects = useMemo(() => new Set(suggestions.map((entry) => entry.project.id)).size, [suggestions]);
  const projectFiles = useMemo(() => archivedProjects.reduce((sum, entry) => sum + entry.files, 0), [archivedProjects]);
  const projectBytes = useMemo(() => archivedProjects.reduce((sum, entry) => sum + entry.bytes, 0), [archivedProjects]);

  const unarchive = useCallback(
    (entries: readonly ArchivedEntry[]) => openDialog({ kind: "unarchive", branches: entries.map(({ project, branch }) => archivedBranchTarget(project, branch)) }),
    [openDialog],
  );
  const remove = useCallback(
    (entries: readonly ArchivedEntry[]) => openDialog({ kind: "delete", branches: entries.map(({ project, branch }) => archivedBranchTarget(project, branch)) }),
    [openDialog],
  );
  const archive = useCallback(
    (entries: readonly SuggestionEntry[]) =>
      openDialog({
        kind: "archive",
        branches: entries.map(({ project, branch }): ArchiveBranchTarget => ({ projectId: project.id, projectSlug: project.slug, branchName: branch.branchName, branchId: branch.id })),
      }),
    [openDialog],
  );

  const mutationTitle = canonicalMutationsDisabled ? disabledReason : undefined;
  const sessionsPayload = sessionsQuery.data?.status === 200 ? sessionsQuery.data.payload : null;
  const counts: Record<ArchivedTab, number | null> = {
    sessions: sessionsPayload ? archivedSessionCount(sessionsPayload, projectFilter, whose) : null,
    branches: loading ? null : archivedBranches.length,
    projects: loading ? null : archivedProjects.length,
  };
  const filteredName =
    projectFilter === WORKSPACE_FILTER ? "Chats" : projectFilter ? (projects.find((project) => project.id === projectFilter)?.slug ?? "one project") : null;

  // --- Archived Branches table definition ---
  const archivedBranchColumns = useMemo<readonly DataTableColumn<ArchivedEntry>[]>(
    () => [
      {
        id: "branch",
        label: "Branch",
        className: "flex min-w-0 flex-1 flex-col justify-center py-1",
        sortable: true,
        defaultDirection: "asc",
        sortValue: (entry) => entry.branch.branchName,
        render: ({ project, branch }) => {
          const busy = branch.restoring ? "Unarchiving…" : branch.deleting ? "Deleting…" : null;
          return (
            <>
              <span className="flex min-w-0 items-center gap-1">
                <span className="truncate font-mono text-[12.5px] font-medium text-foreground" title={branch.branchName}>
                  {branch.branchName}
                </span>
              </span>
              <span className={cn("mt-0.5 truncate text-[11px] @min-[56rem]/table:hidden", DATA_TABLE_QUIET_TEXT_CLASS)}>
                <span className="@min-[42rem]/table:hidden">{project.slug} · </span>
                {busy ?? `Archived ${formatDay(branch.archivedAt)} by ${archivedByLabel(branch.archivedBy, userId)}`}
                <span className="@min-[48rem]/table:hidden"> · {formatSize(branch.bytes)}</span>
                <span className="@min-[44rem]/table:hidden"> · {countConversations(branch.sessionCount ?? 0)}</span>
              </span>
            </>
          );
        },
      },
      {
        id: "project",
        label: "Project",
        className: "hidden w-[144px] shrink-0 items-center @min-[42rem]/table:flex",
        sortable: true,
        defaultDirection: "asc",
        sortValue: (entry) => entry.project.slug,
        render: ({ project }) => (
          <span className="truncate text-[11px] text-slate-600 dark:text-slate-300" title={project.slug}>
            {project.slug}
          </span>
        ),
      },
      {
        id: "files",
        label: "Files",
        align: "right",
        className: "hidden w-[72px] shrink-0 items-center justify-end @min-[62rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (entry) => entry.branch.files,
        render: ({ branch }) => (
          <span className={cn("text-[11px] tabular-nums", DATA_TABLE_QUIET_TEXT_CLASS)}>
            {branch.files.toLocaleString()}
          </span>
        ),
      },
      {
        id: "size",
        label: "Size",
        align: "right",
        className: "hidden w-[82px] shrink-0 items-center justify-end @min-[48rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (entry) => entry.branch.bytes,
        render: ({ branch }) => (
          <span className={cn("text-[11px] tabular-nums", DATA_TABLE_QUIET_TEXT_CLASS)} title={countFiles(branch.files)}>
            {formatSize(branch.bytes)}
          </span>
        ),
      },
      {
        id: "sessions",
        label: "Sessions",
        align: "right",
        className: "hidden w-[88px] shrink-0 items-center justify-end @min-[44rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (entry) => entry.branch.sessionCount ?? 0,
        render: ({ branch }) => {
          const count = branch.sessionCount ?? 0;
          return (
            <span
              className={cn("text-xs tabular-nums", count === 0 ? DATA_TABLE_QUIET_TEXT_CLASS : "text-foreground")}
              title={branch.lastSessionAt ? `${countConversations(count)} · last ${formatDay(branch.lastSessionAt)}` : countConversations(count)}
            >
              {count}
            </span>
          );
        },
      },
      {
        id: "archivedAt",
        label: "Archived",
        align: "right",
        className: "hidden w-[136px] shrink-0 items-center justify-end @min-[56rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (entry) => parseTime(entry.branch.archivedAt),
        render: ({ branch }) => {
          const busy = branch.restoring ? "Unarchiving…" : branch.deleting ? "Deleting…" : null;
          const by = archivedByLabel(branch.archivedBy, userId);
          return (
            <span
              className={cn("truncate text-[11px] tabular-nums", DATA_TABLE_QUIET_TEXT_CLASS)}
              title={branch.archivedAt ? `Archived ${new Date(branch.archivedAt).toLocaleString()} by ${by}` : undefined}
            >
              {busy ?? `${formatDay(branch.archivedAt)} · ${by}`}
            </span>
          );
        },
      },
      {
        id: "actions",
        label: "Actions",
        srOnlyLabel: true,
        align: "right",
        className: "flex w-[108px] shrink-0 items-center justify-end gap-1 @min-[36rem]/table:w-[164px]",
        render: (entry) => {
          const { project, branch } = entry;
          const busy = branch.restoring ? "Unarchiving…" : branch.deleting ? "Deleting…" : null;
          return (
            <>
              <Button asChild variant="ghost" size="xs">
                <Link to={APP_ROUTE_PATHS.branchCode} params={{ projectId: project.id, branchName: branch.branchName }} data-row-primary-link="">
                  Open
                </Link>
              </Button>
              <Button variant="outline" size="xs" disabled={!!busy || canonicalMutationsDisabled} title={mutationTitle} onClick={() => unarchive([entry])}>
                <ArchiveRestore />
                <span className="sr-only @min-[36rem]/table:not-sr-only">Unarchive</span>
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Delete archived branch ${branch.branchName}`}
                title={mutationTitle ?? `Delete archived branch ${branch.branchName}`}
                disabled={!!busy || canonicalMutationsDisabled}
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => remove([entry])}
              >
                <Trash2 />
              </Button>
            </>
          );
        },
      },
    ],
    [userId, canonicalMutationsDisabled, mutationTitle, unarchive, remove],
  );

  const archivedBranchFilters = useMemo<readonly DataTableFilterField<ArchivedEntry>[]>(() => {
    const projectOpts = [...new Map(archivedBranches.map((e) => [e.project.id, e.project.slug])).entries()]
      .sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true, sensitivity: "base" }))
      .map(([value, label]) => ({ value, label }));
    const byOpts = [...new Set(archivedBranches.map((e) => archivedByLabel(e.branch.archivedBy, userId)))]
      .sort((a, b) => a.localeCompare(b))
      .map((label) => ({ value: label, label }));
    const fields: DataTableFilterField<ArchivedEntry>[] = [];
    if (projectOpts.length > 1) {
      fields.push({
        id: "project",
        label: "Project",
        icon: FolderGit2,
        type: "select",
        options: projectOpts,
        getValue: (entry) => entry.project.id,
      });
    }
    if (byOpts.length > 1) {
      fields.push({
        id: "archivedBy",
        label: "Archived by",
        icon: UserRound,
        type: "select",
        options: byOpts,
        getValue: (entry) => archivedByLabel(entry.branch.archivedBy, userId),
      });
    }
    fields.push(
      {
        id: "archivedAt",
        label: "Archived",
        icon: Clock,
        type: "period",
        getTimestamp: (entry) => entry.branch.archivedAt,
      },
      {
        id: "sessions",
        label: "Sessions",
        icon: MessageSquare,
        type: "boolean",
        notWords: ["Has sessions", "No sessions"],
        getValue: (entry) => (entry.branch.sessionCount ?? 0) > 0,
      },
    );
    return fields;
  }, [archivedBranches, userId]);

  // --- Suggestions table definition ---
  const suggestionColumns = useMemo<readonly DataTableColumn<SuggestionEntry>[]>(
    () => [
      {
        id: "branch",
        label: "Branch",
        className: "flex min-w-0 flex-1 flex-col justify-center py-1",
        sortable: true,
        defaultDirection: "asc",
        sortValue: (entry) => entry.branch.branchName,
        render: ({ project, branch, primary }) => (
          <>
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate font-mono text-[12.5px] font-medium text-foreground" title={branch.branchName}>
                {branch.branchName}
              </span>
            </span>
            <span className={cn("mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] @min-[50rem]/table:hidden", DATA_TABLE_QUIET_TEXT_CLASS)}>
              <span className="truncate @min-[42rem]/table:hidden">{project.slug}</span>
              <SuggestionMarks branch={branch} primary={primary} />
              <span className="@min-[36rem]/table:hidden">
                {branch.lastSessionAt ? `Last chat ${formatDay(branch.lastSessionAt)}` : `Created ${formatDay(branch.createdAt)}`}
              </span>
            </span>
          </>
        ),
      },
      {
        id: "project",
        label: "Project",
        className: "hidden w-[144px] shrink-0 items-center @min-[42rem]/table:flex",
        sortable: true,
        defaultDirection: "asc",
        sortValue: (entry) => entry.project.slug,
        render: ({ project }) => (
          <span className="truncate text-[11px] text-slate-600 dark:text-slate-300" title={project.slug}>
            {project.slug}
          </span>
        ),
      },
      {
        id: "reason",
        label: "Status",
        className: "hidden w-[210px] shrink-0 items-center gap-1.5 @min-[50rem]/table:flex",
        sortable: true,
        defaultDirection: "asc",
        sortCompare: (a, b) =>
          Number(mergedBranch(b.branch.state)) - Number(mergedBranch(a.branch.state)) ||
          (a.branch.state.review?.label ?? "").localeCompare(b.branch.state.review?.label ?? "", undefined, { numeric: true }),
        render: ({ branch, primary }) => (
          <span className="flex min-w-0 flex-wrap items-center gap-1.5">
            <SuggestionMarks branch={branch} primary={primary} showIdleFallback />
          </span>
        ),
      },
      {
        id: "lastActive",
        label: "Last active",
        align: "right",
        className: "hidden w-[112px] shrink-0 items-center justify-end @min-[36rem]/table:flex",
        sortable: true,
        defaultDirection: "asc",
        sortValue: (entry) => parseTime(entry.branch.lastSessionAt ?? entry.branch.createdAt),
        render: ({ branch }) => (
          <span
            className={cn("text-[11px] tabular-nums", DATA_TABLE_QUIET_TEXT_CLASS)}
            title={
              branch.lastSessionAt
                ? `Last conversation ${new Date(branch.lastSessionAt).toLocaleString()}`
                : `No conversation since it was created on ${formatDay(branch.createdAt)}`
            }
          >
            {branch.lastSessionAt ? formatDay(branch.lastSessionAt) : formatDay(branch.createdAt)}
          </span>
        ),
      },
      {
        id: "actions",
        label: "Actions",
        srOnlyLabel: true,
        align: "right",
        className: "flex w-[80px] shrink-0 items-center justify-end gap-1 @min-[36rem]/table:w-[144px]",
        render: (entry) => {
          const { project, branch } = entry;
          return (
            <>
              <Button asChild variant="ghost" size="xs">
                <Link to={APP_ROUTE_PATHS.branchCode} params={{ projectId: project.id, branchName: branch.branchName }} data-row-primary-link="">
                  Open
                </Link>
              </Button>
              <Button variant="outline" size="xs" disabled={canonicalMutationsDisabled} title={mutationTitle} onClick={() => archive([entry])}>
                <Archive />
                <span className="sr-only @min-[36rem]/table:not-sr-only">Archive…</span>
              </Button>
            </>
          );
        },
      },
    ],
    [canonicalMutationsDisabled, mutationTitle, archive],
  );

  const suggestionQuickFilters = useMemo<readonly DataTableQuickFilter<SuggestionEntry>[]>(
    () => [
      {
        id: "merged",
        label: "Merged",
        icon: <GitMerge className="text-violet-600 dark:text-violet-400" aria-hidden="true" />,
        title: "Branches whose review is merged or whose commits are in the primary branch",
        matches: (entry) => mergedBranch(entry.branch.state),
      },
      {
        id: "idle",
        label: `Idle ${IDLE_SUGGESTION_DAYS}d+`,
        icon: <Clock className="text-muted-foreground" aria-hidden="true" />,
        title: `Branches with no conversation for ${IDLE_SUGGESTION_DAYS}+ days`,
        matches: (entry) => isIdleBranch(entry.branch),
      },
      {
        id: "unmerged-commits",
        label: "Unmerged commits",
        icon: <GitCommitHorizontal className="text-amber-700 dark:text-amber-400" aria-hidden="true" />,
        title: "Branches with commits not in their primary branch (archiving keeps them)",
        matches: (entry) => (entry.branch.state.ownWork.commits ?? 0) > 0 && !fullyMerged(entry.branch.state),
      },
    ],
    [],
  );

  const suggestionFilters = useMemo<readonly DataTableFilterField<SuggestionEntry>[]>(() => {
    const projectOpts = [...new Map(suggestions.map((e) => [e.project.id, e.project.slug])).entries()]
      .sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true, sensitivity: "base" }))
      .map(([value, label]) => ({ value, label }));
    const fields: DataTableFilterField<SuggestionEntry>[] = [];
    if (projectOpts.length > 1) {
      fields.push({
        id: "project",
        label: "Project",
        icon: FolderGit2,
        type: "select",
        options: projectOpts,
        getValue: (entry) => entry.project.id,
      });
    }
    fields.push(
      {
        id: "reason",
        label: "Reason",
        icon: GitMerge,
        type: "select",
        options: [
          { value: "merged", label: "Merged" },
          { value: "idle", label: `Idle ${IDLE_SUGGESTION_DAYS}+ days` },
        ],
        getValue: (entry) => {
          const tags: string[] = [];
          if (mergedBranch(entry.branch.state)) tags.push("merged");
          if (isIdleBranch(entry.branch)) tags.push("idle");
          return tags;
        },
      },
      {
        id: "review",
        label: "Review",
        icon: GitPullRequest,
        type: "select",
        options: [
          { value: "merged", label: "Merged" },
          { value: "open", label: "Open" },
          { value: "draft", label: "Draft" },
          { value: "closed", label: "Closed" },
          { value: "none", label: "No review" },
        ],
        getValue: (entry) => entry.branch.state.review?.state ?? "none",
      },
      {
        id: "unmergedCommits",
        label: "Unmerged commits",
        icon: GitCommitHorizontal,
        type: "boolean",
        notWords: ["Has unmerged commits", "No unmerged commits"],
        getValue: (entry) => (entry.branch.state.ownWork.commits ?? 0) > 0 && !fullyMerged(entry.branch.state),
      },
    );
    return fields;
  }, [suggestions]);

  // --- Archived Projects table definition ---
  const archivedProjectColumns = useMemo<readonly DataTableColumn<ArchivedProjectEntry>[]>(
    () => [
      {
        id: "project",
        label: "Project",
        className: "flex min-w-0 flex-1 flex-col justify-center py-1",
        sortable: true,
        defaultDirection: "asc",
        sortValue: (entry) => entry.project.slug,
        render: ({ project, branches, files, bytes }) => {
          const primary = primaries.get(project.id);
          const openBranch = branches.find((branch) => branch.branchName === primary) ?? branches[0];
          return (
            <>
              <span className="flex min-w-0 items-center gap-1.5">
                <Archive aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate text-[12.5px] font-medium text-foreground">{project.slug}</span>
              </span>
              <span className={cn("mt-0.5 text-[11px] @min-[48rem]/table:hidden", DATA_TABLE_QUIET_TEXT_CLASS)}>
                Archived {formatDay(project.archive?.archivedAt)}
                {openBranch ? ` by ${archivedByLabel(openBranch.archivedBy, userId)}` : ""} · {countBranches(branches.length)} · {countFiles(files)} · {formatSize(bytes)}
              </span>
            </>
          );
        },
      },
      {
        id: "branches",
        label: "Branches",
        align: "right",
        className: "hidden w-[90px] shrink-0 items-center justify-end @min-[36rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (entry) => entry.branches.length,
        render: ({ branches }) => <span className="text-xs tabular-nums">{branches.length}</span>,
      },
      {
        id: "files",
        label: "Files",
        align: "right",
        className: "hidden w-[82px] shrink-0 items-center justify-end @min-[54rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (entry) => entry.files,
        render: ({ files }) => <span className={cn("text-[11px] tabular-nums", DATA_TABLE_QUIET_TEXT_CLASS)}>{files.toLocaleString()}</span>,
      },
      {
        id: "size",
        label: "Size",
        align: "right",
        className: "hidden w-[86px] shrink-0 items-center justify-end @min-[44rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (entry) => entry.bytes,
        render: ({ bytes }) => <span className={cn("text-[11px] tabular-nums", DATA_TABLE_QUIET_TEXT_CLASS)}>{formatSize(bytes)}</span>,
      },
      {
        id: "archivedAt",
        label: "Archived",
        align: "right",
        className: "hidden w-[136px] shrink-0 items-center justify-end @min-[48rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (entry) => parseTime(entry.project.archive?.archivedAt),
        render: ({ project, branches }) => {
          const primary = primaries.get(project.id);
          const openBranch = branches.find((branch) => branch.branchName === primary) ?? branches[0];
          return (
            <span className={cn("truncate text-[11px] tabular-nums", DATA_TABLE_QUIET_TEXT_CLASS)}>
              {formatDay(project.archive?.archivedAt)}
              {openBranch ? ` · ${archivedByLabel(openBranch.archivedBy, userId)}` : ""}
            </span>
          );
        },
      },
      {
        id: "actions",
        label: "Actions",
        srOnlyLabel: true,
        align: "right",
        className: "flex w-[172px] shrink-0 items-center justify-end gap-1",
        render: ({ project, branches }) => {
          const primary = primaries.get(project.id);
          const openBranch = branches.find((branch) => branch.branchName === primary) ?? branches[0];
          return (
            <>
              {openBranch ? (
                <Button asChild variant="ghost" size="xs">
                  <Link to={APP_ROUTE_PATHS.branchCode} params={{ projectId: project.id, branchName: openBranch.branchName }} data-row-primary-link="">
                    Open
                  </Link>
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="xs"
                disabled={canonicalMutationsDisabled}
                title={mutationTitle}
                onClick={() => openDialog({ kind: "unarchive-project", project: { id: project.id, slug: project.slug } })}
              >
                <ArchiveRestore />
                Unarchive…
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Delete project ${project.slug}`}
                title={mutationTitle ?? `Delete project ${project.slug}`}
                disabled={canonicalMutationsDisabled}
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => openDialog({ kind: "delete-project", project: { id: project.id, slug: project.slug } })}
              >
                <Trash2 />
              </Button>
            </>
          );
        },
      },
    ],
    [primaries, userId, canonicalMutationsDisabled, mutationTitle, openDialog],
  );

  return (
    <main className="h-full min-h-0 overflow-y-auto" aria-labelledby="archived-heading">
      <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-muted-foreground">
              <Archive className="h-4 w-4" />
              Workspace
            </div>
            <h1 id="archived-heading" className="text-2xl font-semibold tracking-tight">
              Archived
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Archived sessions are off your list, read-only and quiet. Archived branches and projects are off your workers too, and don't count toward your workspace
              limits. Everything in them is kept on {PRODUCT_NAME} until you unarchive or delete it.{" "}
              <a href={userDocsUrl("platform/archiving")} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground">
                How archiving works
                <ExternalLink className="h-3 w-3" />
              </a>
            </p>
          </div>
          <Button variant="outline" size="sm" disabled={refreshing} onClick={refresh}>
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
            Refresh
          </Button>
        </header>

        <div className="flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label="Archived" className="flex overflow-hidden rounded-md border border-border">
            {TABS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                id={`archived-tab-${entry.id}`}
                aria-selected={tab === entry.id}
                aria-controls={`archived-panel-${entry.id}`}
                onClick={() => setTab(entry.id)}
                className={cn(
                  "flex h-8 cursor-pointer items-center gap-1.5 border-l border-border px-3 text-[13px] first:border-l-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50",
                  tab === entry.id ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                {entry.label}
                {counts[entry.id] !== null ? <span className="tabular-nums text-muted-foreground">{counts[entry.id]}</span> : null}
              </button>
            ))}
          </div>
          {filteredName && tab === "branches" ? (
            <span className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-xs">
              <span className="text-muted-foreground">In</span>
              <span className="font-medium">{filteredName}</span>
              <button type="button" aria-label="Show every project" title="Show every project" onClick={() => setProjectFilter(null)} className="-mr-1 flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground">
                <X className="size-3" />
              </button>
            </span>
          ) : null}
          {tab === "sessions" ? <ArchivedWhoseFilter query={sessionsQuery} whose={whose} onWhose={setWhose} /> : null}
        </div>

        {tab === "sessions" ? (
          <div role="tabpanel" id="archived-panel-sessions" aria-labelledby="archived-tab-sessions">
            <ArchivedSessionsTab userId={userId} projects={projects} project={projectFilter} onProject={setProjectFilter} whose={whose} query={sessionsQuery} />
          </div>
        ) : (
          <div role="tabpanel" id={`archived-panel-${tab}`} aria-labelledby={`archived-tab-${tab}`} className="space-y-8">
            {projectsQuery.isError || failedLists ? (
              <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                <p>
                  {projectsQuery.isError ? "Could not load your projects." : `Could not load the branches of ${failedLists === 1 ? "one project" : `${failedLists} projects`}.`} Use Refresh to retry.
                </p>
              </div>
            ) : null}

            {loading ? (
              <div role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading archived work…
              </div>
            ) : (
              <>
                {tab === "branches" ? (
                  archivedBranches.length ? (
                    <p className="text-sm text-muted-foreground">
                      {countBranches(archivedBranches.length)} archived · {countFiles(archivedBranches.reduce((sum, entry) => sum + entry.branch.files, 0))} ·{" "}
                      {formatSize(archivedBranches.reduce((sum, entry) => sum + entry.branch.bytes, 0))}
                    </p>
                  ) : (
                    <div className="rounded-lg border border-dashed px-6 py-12 text-center">
                      <Archive className="mx-auto mb-4 h-8 w-8 text-muted-foreground" />
                      <h2 className="font-medium">No archived branches</h2>
                      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                        Archive a branch from its menu in the sidebar, or one of the suggestions below. Unarchiving brings it back as it was.
                      </p>
                    </div>
                  )
                ) : archivedProjects.length ? (
                  <p className="text-sm text-muted-foreground">
                    {archivedProjects.length === 1 ? "One whole project" : `${archivedProjects.length} whole projects`} archived · {countFiles(projectFiles)} · {formatSize(projectBytes)}
                  </p>
                ) : (
                  <div className="rounded-lg border border-dashed px-6 py-12 text-center">
                    <Archive className="mx-auto mb-4 h-8 w-8 text-muted-foreground" />
                    <h2 className="font-medium">No archived projects</h2>
                    <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Archive a project from its menu in the sidebar. Unarchiving brings it back as it was.</p>
                  </div>
                )}

                {tab === "projects" && archivedProjects.length ? (
                  <Section id="archived-projects" title="Projects" count={archivedProjects.length}>
                    <DataTable
                      rows={archivedProjects}
                      getRowKey={(entry) => entry.project.id}
                      columns={archivedProjectColumns}
                      ariaLabel="Archived projects"
                      maxHeight="default"
                      defaultSort={{ column: "archivedAt", direction: "desc" }}
                      itemNoun={["project", "projects"]}
                      searchPlaceholder="Search archived projects"
                      searchText={(entry) => entry.project.slug}
                    />
                  </Section>
                ) : null}

                {tab === "branches" && archivedBranches.length ? (
                  <Section id="archived-branches" title="Branches" count={archivedBranches.length}>
                    <DataTable
                      rows={archivedBranches}
                      getRowKey={(entry) => entry.branch.id}
                      columns={archivedBranchColumns}
                      ariaLabel="Archived branches"
                      maxHeight="compact"
                      defaultSort={{ column: "archivedAt", direction: "desc" }}
                      itemNoun={["branch", "branches"]}
                      searchPlaceholder="Search archived branches and projects"
                      searchText={(entry) => `${entry.project.slug} ${entry.branch.branchName} ${archivedByLabel(entry.branch.archivedBy, userId)}`}
                      filters={archivedBranchFilters}
                      selectable={(entry) => !entry.branch.restoring && !entry.branch.deleting}
                      getRowSelectLabel={(entry) => `Select ${entry.branch.branchName} of ${entry.project.slug}`}
                      selectionLabel="Selected archived branches"
                      selectionActions={({ selectedRows }) => (
                        <>
                          <Button
                            variant="ghost"
                            size="xs"
                            disabled={canonicalMutationsDisabled}
                            title={mutationTitle}
                            onClick={() => unarchive(selectedRows)}
                          >
                            <ArchiveRestore />
                            Unarchive{selectedRows.length > 1 ? ` ${selectedRows.length}` : ""}
                          </Button>
                          <Button
                            variant="ghost"
                            size="xs"
                            disabled={canonicalMutationsDisabled}
                            title={mutationTitle}
                            className="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/10"
                            onClick={() => remove(selectedRows)}
                          >
                            <Trash2 />
                            Delete{selectedRows.length > 1 ? ` ${selectedRows.length}` : ""}…
                          </Button>
                        </>
                      )}
                    />
                  </Section>
                ) : null}

                {tab === "branches" ? (
                  <Section id="archive-suggestions" title="Suggestions" count={suggestions.length}>
                    <p className="text-sm text-muted-foreground">{suggestionSummary(suggestions.length, mergedSuggestions, suggestionProjects)}</p>
                    {suggestions.length ? (
                      <DataTable
                        rows={suggestions}
                        getRowKey={(entry) => entry.branch.id}
                        columns={suggestionColumns}
                        ariaLabel="Archive suggestions"
                        maxHeight="compact"
                        itemNoun={["branch", "branches"]}
                        searchPlaceholder="Search suggested branches and projects"
                        searchText={(entry) =>
                          `${entry.project.slug} ${entry.branch.branchName} ${entry.branch.state.review?.label ?? ""} ${entry.branch.state.review?.title ?? ""}`
                        }
                        quickFilters={suggestionQuickFilters}
                        filters={suggestionFilters}
                        selectable
                        getRowSelectLabel={(entry) => `Select ${entry.branch.branchName} of ${entry.project.slug}`}
                        selectionLabel="Selected suggested branches"
                        selectionActions={({ selectedRows }) => (
                          <Button
                            variant="ghost"
                            size="xs"
                            disabled={canonicalMutationsDisabled}
                            title={mutationTitle}
                            onClick={() => archive(selectedRows)}
                          >
                            <Archive />
                            Archive{selectedRows.length > 1 ? ` ${countBranches(selectedRows.length)}` : ""}…
                          </Button>
                        )}
                      />
                    ) : null}
                  </Section>
                ) : null}
              </>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

function Section({ id, title, count, children }: { id: string; title: string; count: number; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="space-y-2.5">
      <h2 id={`${id}-heading`} className="flex items-baseline gap-2 text-base font-semibold">
        {title}
        <span className="text-xs font-normal tabular-nums text-muted-foreground">{count.toLocaleString()}</span>
      </h2>
      {children}
    </section>
  );
}

function suggestionSummary(count: number, merged: number, projects: number): string {
  if (!count) return `No live branch is merged or has gone ${IDLE_SUGGESTION_DAYS} days without a conversation. Primary branches are archived only with their project.`;
  const one = count === 1;
  const idle = `${one ? "has" : "have"} had no conversation for ${IDLE_SUGGESTION_DAYS} days`;
  const why = merged === count ? (one ? "is merged" : "are merged") : merged ? `${one ? "is" : "are"} merged or ${idle}` : idle;
  return `${countBranches(count)} in ${projects === 1 ? "one project" : `${projects} projects`} ${why}. Archiving takes ${one ? "it" : "them"} off your workers${merged && merged < count ? "; merged ones are listed first" : ""}. Nothing is archived by itself.`;
}

function SuggestionMarks({
  branch,
  primary,
  showIdleFallback = false,
}: {
  branch: LiveBranchRow;
  primary: string | null;
  showIdleFallback?: boolean;
}) {
  const state = branch.state;
  const review = state.review;
  const commits = state.ownWork.commits ?? 0;
  const primaryName = primary ?? "the primary branch";
  const reviewState = review?.state ?? "linked";
  const ReviewIcon = REVIEW_MARK_ICON[reviewState];
  const hasMergeMark = !!review || fullyMerged(state);
  return (
    <>
      {review ? (
        <span
          className={cn("inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium", REVIEW_MARK_TONE[reviewState])}
          title={`${review.noun} ${review.label}${review.title ? `: ${review.title}` : ""}`}
        >
          <ReviewIcon className="h-3 w-3" aria-hidden="true" />
          <span className="min-w-0 max-w-36 truncate">{review.label}</span>
          <span className="ml-0.5">{review.state ? REVIEW_STATE_WORDS[review.state] : "linked"}</span>
        </span>
      ) : fullyMerged(state) ? (
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-violet-700 dark:text-violet-400" title={`Merged into ${primaryName}`}>
          <GitMerge className="h-3 w-3" aria-hidden="true" />
          <span>Merged</span>
        </span>
      ) : showIdleFallback ? (
        <span className={cn("inline-flex shrink-0 items-center gap-1 text-[11px]", DATA_TABLE_QUIET_TEXT_CLASS)}>
          <Clock className="h-3 w-3" aria-hidden="true" />
          <span>Idle {IDLE_SUGGESTION_DAYS}d+</span>
        </span>
      ) : null}
      {commits > 0 && !fullyMerged(state) ? (
        <span
          className="shrink-0 rounded bg-amber-500/15 px-1 text-[10px] font-medium text-amber-700 dark:text-amber-400"
          title="Archiving keeps them: unarchiving brings the branch back."
        >
          {plural(commits, "commit")} not in {primaryName}
        </span>
      ) : !hasMergeMark && !showIdleFallback ? null : null}
    </>
  );
}
