/**
 * All branches (`/branches`): a global DataTable of live branches across every live project, parallel to All sessions
 * (`/sessions`) and each project's Branches page (`/project/$projectId/branches`).
 *
 * Reads `getProjects` + `getProjectBranches` per live project (the exact queries kept current by the change feed and
 * shared with the sidebar and Archived page). Supports project filtering, search, quick filters, structured filters,
 * column sorting, per-branch New session and actions menu, and Shift multi-select bulk Archive/Delete.
 */
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useDocumentTitle } from "@/app/document-title";
import { useNavigate } from "@richie-router/react";
import { useQueries } from "@tanstack/react-query";
import {
  AlertTriangle,
  Archive,
  Clock,
  CloudOff,
  EllipsisVertical,
  FileDiff,
  FolderGit2,
  GitBranch,
  GitMerge,
  GitPullRequest,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  MessagesSquare,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { api, client } from "@/api/client";
import { Onboarding } from "@/app/chat/onboarding";
import { useOpenNewChat } from "@/app/chat/new-chat-selection";
import { useArchiveDialogs } from "@/app/archive/archive-dialogs";
import {
  IDLE_SUGGESTION_DAYS,
  isArchivedProject,
  isIdleBranch,
  type ArchiveBranchTarget,
  type LiveBranchRow,
} from "@/app/archive/archive-model";
import { projectViewHref } from "@/app/project/ProjectHeader";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useBranchMenu } from "@/app/sidebar/BranchMenu";
import { BranchName } from "@/app/sidebar/BranchName";
import { branchGitMark, type BranchLifecycle, type BranchRowState } from "@/app/sidebar/branch-state";
import { MenuItem, MenuSeparator, RowMenu } from "@/app/sidebar/menu";
import { projectLabels } from "@/app/sidebar/project-names";
import { GitMarkView } from "@/app/sidebar/row-parts";
import { AppLink, relativeTime } from "@/app/teams/team-ui";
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
import { DeleteBranchesDialog, type BranchDeletionTarget } from "./branch-deletion";
import { gitExceptions } from "./branch-git";
import { branchReviewView, type BranchReviewView } from "./branch-review";
import {
  REVIEW_ORDER,
  columnMarkWords,
  computeGitTags,
  countSessions,
  timestamp,
  type GitFilterTag,
  type ReviewFilterState,
} from "./branch-table-utils";
import { branchPageHref } from "./branch-views";
import { newChatUnavailable } from "./BranchPageHeader";
import { GIT_EXCEPTION_ICONS, ReviewChip } from "./header-chips";
import type { Project } from "./use-branch-data";

const GLOBAL_COL = {
  project: "hidden w-[152px] shrink-0 items-center @min-[48rem]/table:flex",
  branch: "flex min-w-0 flex-1 flex-col justify-center py-1",
  sessions: "hidden w-[84px] shrink-0 items-center justify-end @min-[36rem]/table:flex",
  review: "hidden w-[112px] shrink-0 items-center @min-[44rem]/table:flex",
  git: "hidden w-[164px] shrink-0 items-center @min-[58rem]/table:flex",
  lastActive: "hidden w-[108px] shrink-0 items-center justify-end @min-[40rem]/table:flex",
  actions: "flex w-[4.5rem] shrink-0 items-center justify-end gap-1 @min-[64rem]/table:w-[9.5rem]",
} as const;

const UNDER_NAME = {
  project: "@min-[48rem]/table:hidden",
  sessions: "@min-[36rem]/table:hidden",
  lastActive: "@min-[40rem]/table:hidden",
  review: "@min-[44rem]/table:hidden",
  git: "@min-[58rem]/table:hidden",
} as const;

type GlobalBranchRow = {
  key: string;
  project: Project;
  projectName: string;
  branchName: string;
  live: LiveBranchRow;
  state: BranchRowState;
  primary: boolean;
  sessionCount: number;
  lastActivity: number;
  review: BranchReviewView | null;
  reviewStatus: ReviewFilterState;
  gitTags: GitFilterTag[];
  gitSortKey: string;
  idle: boolean;
};

export function AllBranchesPage() {
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  useDocumentTitle("All branches");
  if (userQuery.isLoading) {
    return (
      <div role="status" className="min-h-0 flex-1 p-8 text-sm text-muted-foreground">
        Loading branches…
      </div>
    );
  }
  if (userQuery.data?.status !== 200) return <Onboarding prompt="" onSuccess={() => void userQuery.refetch()} />;
  return <AllBranchesView />;
}

function AllBranchesView() {
  const openArchiveDialog = useArchiveDialogs();
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const projects = useMemo(() => (projectsQuery.data?.status === 200 ? projectsQuery.data.payload : []), [projectsQuery.data]);
  const liveProjects = useMemo(() => projects.filter((project) => !isArchivedProject(project)), [projects]);
  const labelOf = useMemo(() => projectLabels(projects), [projects]);

  const branchQueries = useQueries({
    queries: liveProjects.map((project) => ({
      queryKey: ["getProjectBranches", project.id],
      queryFn: () => client.getProjectBranches({ params: { projectId: project.id } }),
    })),
  });

  const loading = projectsQuery.isLoading || (liveProjects.length > 0 && branchQueries.every((query) => query.isLoading));
  const failedLists = branchQueries.filter((query) => query.isError).length;
  const refreshing = projectsQuery.isFetching || branchQueries.some((query) => query.isFetching);
  const refresh = () => {
    void projectsQuery.refetch();
    for (const query of branchQueries) void query.refetch();
  };

  const rows = useMemo<GlobalBranchRow[]>(() => {
    const out: GlobalBranchRow[] = [];
    for (let index = 0; index < liveProjects.length; index++) {
      const project = liveProjects[index]!;
      const payload = branchQueries[index]?.data?.status === 200 ? branchQueries[index]!.data!.payload : undefined;
      if (!payload) continue;
      const projectName = labelOf(project.id);
      const creatingNames = new Set(
        (payload.creations ?? []).filter((creation) => creation.status === "provisioning").map((creation) => creation.branchName),
      );
      for (const live of payload.branches) {
        const primary = live.state.primary;
        const lifecycle: BranchLifecycle =
          live.deletion?.status === "failed"
            ? "deletion-failed"
            : live.deletion
              ? "deleting"
              : creatingNames.has(live.branchName)
                ? "creating"
                : live.lifecycle === "archiving"
                  ? "archiving"
                  : "live";
        const state: BranchRowState = {
          known: true,
          branchId: live.id,
          primary,
          primaryBranch: payload.primaryBranch ?? null,
          git: live.state,
          lifecycle,
          deletionError: live.deletion?.status === "failed" ? (live.deletion.error ?? null) : null,
        };
        const review = primary ? null : branchReviewView(live.state.review, null);
        const reviewStatus: ReviewFilterState = review ? (review.kind === "provider" ? review.state : "linked") : "none";
        const { tags: gitTags, sortKey: gitSortKey } = computeGitTags({ primary, live, state });
        const lastActivity = Math.max(timestamp(live.createdAt), timestamp(live.lastSessionAt));
        out.push({
          key: `${project.id}:${live.branchName}`,
          project,
          projectName,
          branchName: live.branchName,
          live,
          state,
          primary,
          sessionCount: live.sessionCount,
          lastActivity,
          review,
          reviewStatus,
          gitTags,
          gitSortKey,
          idle: !primary && isIdleBranch(live),
        });
      }
    }
    return out.sort(
      (left, right) =>
        right.lastActivity - left.lastActivity ||
        left.projectName.localeCompare(right.projectName) ||
        left.branchName.localeCompare(right.branchName),
    );
  }, [liveProjects, branchQueries, labelOf]);

  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<string>>(new Set());
  const selectable = useCallback((row: GlobalBranchRow) => !row.primary && row.live.deletion?.status !== "pending", []);
  const [deleting, setDeleting] = useState<BranchDeletionTarget[] | null>(null);

  const deletionTarget = useCallback(
    (row: GlobalBranchRow): BranchDeletionTarget => ({
      projectId: row.project.id,
      branchName: row.branchName,
      branchId: row.live.id,
      sessionIds: [],
      deletion: row.live.deletion,
    }),
    [],
  );

  const archiveRows = useCallback(
    (targets: readonly GlobalBranchRow[]) =>
      openArchiveDialog({
        kind: "archive",
        branches: targets.map(
          (row): ArchiveBranchTarget => ({
            projectId: row.project.id,
            projectSlug: row.project.slug,
            branchName: row.branchName,
            branchId: row.live.id,
          }),
        ),
      }),
    [openArchiveDialog],
  );

  const columns = useMemo<readonly DataTableColumn<GlobalBranchRow>[]>(
    () => [
      {
        id: "project",
        label: "Project",
        className: GLOBAL_COL.project,
        sortable: true,
        defaultDirection: "asc",
        sortValue: (row) => row.projectName,
        render: (row) => (
          <AppLink
            href={projectViewHref(row.project.id, "branches")}
            title={row.project.slug}
            className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-sm text-xs text-muted-foreground transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <FolderGit2 className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{row.projectName}</span>
          </AppLink>
        ),
      },
      {
        id: "branch",
        label: "Branch",
        className: GLOBAL_COL.branch,
        sortable: true,
        defaultDirection: "asc",
        sortValue: (row) => row.branchName,
        render: (row) => {
          const href = branchPageHref(row.project.id, row.branchName);
          return (
            <>
              <AppLink
                href={href}
                data-row-primary-link=""
                className="flex min-w-0 rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <BranchName name={row.branchName} className="flex-1 text-[12.5px] font-medium" />
              </AppLink>
              <span className={cn("mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] empty:hidden", DATA_TABLE_QUIET_TEXT_CLASS, UNDER_NAME.project)}>
                <span className={cn("inline-flex items-center gap-1", UNDER_NAME.project)}>
                  <FolderGit2 className="size-3 shrink-0" aria-hidden="true" />
                  {row.projectName}
                </span>
                <span className={UNDER_NAME.sessions}>{countSessions(row.sessionCount)}</span>
                {Number.isFinite(row.lastActivity) ? (
                  <span className={UNDER_NAME.lastActive}>{relativeTime(new Date(row.lastActivity).toISOString())}</span>
                ) : null}
              </span>
              {row.review ? (
                <span className={cn("mt-1 flex", UNDER_NAME.review)}>
                  <ReviewChip review={row.review} none={null} branchName={row.branchName} className="max-w-full" fit />
                </span>
              ) : null}
              <span className={cn("mt-1 block empty:hidden", UNDER_NAME.git)}>
                <GlobalGitState row={row} />
              </span>
            </>
          );
        },
      },
      {
        id: "sessions",
        label: "Sessions",
        align: "right",
        className: GLOBAL_COL.sessions,
        sortable: true,
        defaultDirection: "desc",
        sortValue: (row) => row.sessionCount,
        render: (row) => (
          <span
            title={countSessions(row.sessionCount)}
            className={cn("text-xs tabular-nums", row.sessionCount === 0 ? DATA_TABLE_QUIET_TEXT_CLASS : "text-foreground")}
          >
            {row.sessionCount}
          </span>
        ),
      },
      {
        id: "review",
        label: "Review",
        className: GLOBAL_COL.review,
        sortable: true,
        defaultDirection: "asc",
        sortCompare: (a, b) =>
          REVIEW_ORDER[a.reviewStatus] - REVIEW_ORDER[b.reviewStatus] ||
          (a.review?.label ?? "").localeCompare(b.review?.label ?? "", undefined, { numeric: true, sensitivity: "base" }),
        render: (row) =>
          row.review ? (
            <ReviewChip review={row.review} none={null} branchName={row.branchName} className="max-w-full" fit />
          ) : (
            <span className={DATA_TABLE_QUIET_TEXT_CLASS}>—</span>
          ),
      },
      {
        id: "git",
        label: "Git",
        className: GLOBAL_COL.git,
        sortable: true,
        defaultDirection: "asc",
        sortValue: (row) => row.gitSortKey,
        render: (row) => <GlobalGitState row={row} empty={<span className={DATA_TABLE_QUIET_TEXT_CLASS}>—</span>} />,
      },
      {
        id: "lastActive",
        label: "Last active",
        align: "right",
        className: GLOBAL_COL.lastActive,
        sortable: true,
        defaultDirection: "desc",
        sortValue: (row) => (Number.isFinite(row.lastActivity) ? row.lastActivity : null),
        render: (row) =>
          Number.isFinite(row.lastActivity) ? (
            <time
              className={cn("text-[11px] tabular-nums", DATA_TABLE_QUIET_TEXT_CLASS)}
              dateTime={new Date(row.lastActivity).toISOString()}
              title={new Date(row.lastActivity).toLocaleString()}
            >
              {relativeTime(new Date(row.lastActivity).toISOString())}
            </time>
          ) : (
            <span className={DATA_TABLE_QUIET_TEXT_CLASS}>—</span>
          ),
      },
      {
        id: "actions",
        label: "Actions",
        srOnlyLabel: true,
        align: "right",
        className: GLOBAL_COL.actions,
        render: (row) => <GlobalBranchRowActions row={row} />,
      },
    ],
    [],
  );

  const quickFilters = useMemo<readonly DataTableQuickFilter<GlobalBranchRow>[]>(
    () => [
      {
        id: "open-pr",
        label: "Open PR",
        icon: <GitPullRequest className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />,
        title: "Branches with an open or draft review",
        matches: (row) => row.reviewStatus === "open" || row.reviewStatus === "draft",
      },
      {
        id: "merged",
        label: "Merged",
        icon: <GitMerge className="text-violet-600 dark:text-violet-400" aria-hidden="true" />,
        title: "Branches whose review is merged or whose work is in the primary branch",
        matches: (row) => row.reviewStatus === "merged" || row.gitTags.includes("merged"),
      },
      {
        id: "no-remote",
        label: "No remote",
        icon: <CloudOff className="text-amber-700 dark:text-amber-400" aria-hidden="true" />,
        title: "Branches not pushed to a remote branch yet",
        matches: (row) => row.gitTags.includes("no-remote"),
      },
      {
        id: "uncommitted",
        label: "Uncommitted",
        icon: <FileDiff className="text-muted-foreground" aria-hidden="true" />,
        title: "Branches with uncommitted changes in their checkout",
        matches: (row) => row.gitTags.includes("uncommitted"),
      },
      {
        id: "idle",
        label: `Idle ${IDLE_SUGGESTION_DAYS}d+`,
        icon: <Clock className="text-muted-foreground" aria-hidden="true" />,
        title: `Non-primary branches with no conversation for ${IDLE_SUGGESTION_DAYS}+ days`,
        matches: (row) => row.idle,
      },
    ],
    [],
  );

  const filters = useMemo<readonly DataTableFilterField<GlobalBranchRow>[]>(() => {
    const projectOpts = liveProjects
      .map((project) => ({ value: project.id, label: labelOf(project.id) }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return [
      {
        id: "project",
        label: "Project",
        icon: FolderGit2,
        type: "select",
        options: projectOpts,
        getValue: (row) => row.project.id,
      },
      {
        id: "review",
        label: "Review",
        icon: GitPullRequest,
        type: "select",
        options: [
          { value: "open", label: "Open" },
          { value: "draft", label: "Draft" },
          { value: "merged", label: "Merged" },
          { value: "closed", label: "Closed" },
          { value: "linked", label: "Linked" },
          { value: "none", label: "No review" },
        ],
        getValue: (row) => row.reviewStatus,
      },
      {
        id: "git",
        label: "Git state",
        icon: GitBranch,
        type: "select",
        options: [
          { value: "primary", label: "Primary" },
          { value: "unpushed", label: "Unpushed commits" },
          { value: "behind", label: "Behind remote" },
          { value: "uncommitted", label: "Uncommitted changes" },
          { value: "no-remote", label: "No remote branch" },
          { value: "merged", label: "Merged" },
          { value: "deletion-failed", label: "Deletion failed" },
        ],
        getValue: (row) => row.gitTags,
      },
      {
        id: "sessions",
        label: "Sessions",
        icon: MessageSquare,
        type: "boolean",
        notWords: ["Has sessions", "No sessions"],
        getValue: (row) => row.sessionCount > 0,
      },
      {
        id: "lastActive",
        label: "Last active",
        icon: Clock,
        type: "period",
        getTimestamp: (row) => (Number.isFinite(row.lastActivity) ? row.lastActivity : null),
      },
    ];
  }, [liveProjects, labelOf]);

  return (
    <main className="h-full min-h-0 overflow-y-auto" aria-labelledby="all-branches-heading">
      <div className="w-full space-y-3 px-4 pt-4 pb-12">
        <header className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 id="all-branches-heading" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <GitBranch className="size-4 text-muted-foreground" aria-hidden="true" />
              All branches
              {!loading ? (
                <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                  {rows.length}
                </span>
              ) : null}
            </h1>
            <div className="flex items-center gap-2">
              <AppLink
                href={`${APP_ROUTE_PATHS.archived}?tab=branches`}
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Archive className="size-3.5" aria-hidden="true" />
                Archived branches
              </AppLink>
              <Button variant="outline" size="xs" onClick={refresh} disabled={refreshing} aria-label="Refresh branches">
                <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} aria-hidden="true" />
                <span className="max-sm:hidden">Refresh</span>
              </Button>
            </div>
          </div>
          <p className="max-w-3xl text-sm text-muted-foreground max-md:hidden">
            Every live branch across your projects. Filter by project, review or git state, start a session, or archive merged and idle branches in bulk.
          </p>
        </header>

        {projectsQuery.isError || failedLists > 0 ? (
          <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
            <p>
              {projectsQuery.isError
                ? "Could not load your projects."
                : `Could not load branches for ${failedLists} ${failedLists === 1 ? "project" : "projects"}.`}
            </p>
          </div>
        ) : null}

        {loading ? (
          <div role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Loading branches…
          </div>
        ) : (
          <DataTable
            rows={rows}
            getRowKey={(row) => row.key}
            columns={columns}
            ariaLabel="All branches across projects"
            maxHeight="tall"
            itemNoun={["branch", "branches"]}
            searchPlaceholder="Search branches, projects and reviews"
            searchAriaLabel="Search branches by name, project or review"
            searchText={(row) =>
              [row.branchName, row.projectName, row.project.name, row.review?.label ?? "", row.review?.title ?? ""].join(" ")
            }
            quickFilters={quickFilters}
            filters={filters}
            selectable={selectable}
            getRowSelectLabel={(row) => `Select ${row.branchName} in ${row.projectName}`}
            selectedKeys={selectedKeys}
            onSelectedKeysChange={setSelectedKeys}
            selectionLabel="Selected branches"
            selectionActions={({ selectedRows }) => {
              const archivable = selectedRows.filter((row) => !row.live.deletion);
              return (
                <>
                  <Button
                    variant="ghost"
                    size="xs"
                    disabled={!archivable.length || canonicalMutationsDisabled}
                    title={canonicalMutationsDisabled ? disabledReason : archivable.length ? undefined : "No selected branch can be archived"}
                    onClick={() => archiveRows(archivable)}
                  >
                    <Archive />
                    Archive{archivable.length > 1 ? ` ${archivable.length}` : ""}
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    disabled={!selectedRows.length || canonicalMutationsDisabled}
                    title={canonicalMutationsDisabled ? disabledReason : undefined}
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/10"
                    onClick={() => setDeleting(selectedRows.map(deletionTarget))}
                  >
                    <Trash2 />
                    Delete{selectedRows.length > 1 ? ` ${selectedRows.length}` : ""}…
                  </Button>
                </>
              );
            }}
            emptyState={
              <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                {liveProjects.length === 0 ? "No live projects yet." : "No branches yet."}
              </p>
            }
          />
        )}
      </div>

      <DeleteBranchesDialog
        targets={deleting ?? []}
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        onDeleted={(deleted) =>
          setSelectedKeys((previous) => {
            const next = new Set(previous);
            for (const target of deleted) next.delete(`${target.projectId}:${target.branchName}`);
            return next;
          })
        }
      />
    </main>
  );
}

function GlobalGitState({ row, empty = null }: { row: GlobalBranchRow; empty?: ReactNode }) {
  const marks: ReactNode[] = [];
  if (row.primary) marks.push(<span key="primary" className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">Primary</span>);
  const mark = branchGitMark(row.state, { working: false });
  const git = row.state.git;
  const changing = mark?.kind === "deletion-failed" || mark?.kind === "changing";
  if (git?.remote && !changing) {
    for (const exception of gitExceptions(git, undefined, relativeTime)) {
      const Icon = GIT_EXCEPTION_ICONS[exception.kind];
      marks.push(
        <span key={exception.kind} title={exception.description} className="inline-flex items-center gap-1 text-muted-foreground">
          <Icon className={cn("size-3 shrink-0", exception.tone === "warn" && "text-amber-700 dark:text-amber-400")} aria-hidden="true" />
          {exception.words}
        </span>,
      );
    }
    if (git.ownWork.uncommitted === true) {
      marks.push(
        <span key="changes" title="The branch's checkout has changes that aren't committed." className="inline-flex items-center gap-1 text-muted-foreground">
          <FileDiff className="size-3 shrink-0" aria-hidden="true" />
          Uncommitted changes
        </span>,
      );
    }
  }
  const words = mark ? columnMarkWords(mark, row.state) : null;
  if (mark && words) {
    const title =
      mark.kind === "deletion-failed"
        ? `Deleting this branch failed${row.state.deletionError ? `: ${row.state.deletionError}` : ""}. Retry deletion… is in its menu.`
        : mark.label;
    marks.push(
      <span
        key="git"
        title={title}
        className={mark.kind === "deletion-failed" ? "inline-flex items-center gap-1 text-destructive" : "inline-flex items-center gap-1 text-muted-foreground"}
      >
        <GitMarkView mark={mark} />
        {words}
      </span>,
    );
  }
  return marks.length ? <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">{marks}</span> : empty;
}

function GlobalBranchRowActions({ row }: { row: GlobalBranchRow }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  // New Chat with the row's project and branch chosen.
  const openNewChat = useOpenNewChat();
  const newSession = () => openNewChat({ projectId: row.project.id, branchName: row.branchName });
  const newSessionReason = newChatUnavailable(row.state, null) ?? null;
  const branchMenu = useBranchMenu({
    target: { projectId: row.project.id, projectSlug: row.project.slug, branchName: row.branchName },
    state: row.state,
    facts: { sessions: row.sessionCount, busy: 0, processes: 0 },
  });
  const label = `New session on ${row.branchName}`;

  return (
    <span className="flex items-center justify-end gap-1">
      <span className="flex shrink-0 opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 pointer-coarse:opacity-100 max-md:opacity-100">
        <button
          type="button"
          onClick={newSession}
          disabled={!!newSessionReason}
          aria-label={label}
          title={newSessionReason ?? label}
          className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0"
        >
          <MessageSquarePlus aria-hidden="true" />
          <span className="hidden @min-[64rem]/table:inline">New session</span>
        </button>
      </span>
      <RowMenu
        open={open}
        onOpenChange={setOpen}
        label={`Actions for branch ${row.branchName}`}
        trigger={
          <button
            type="button"
            aria-label={`Branch actions for ${row.branchName}`}
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:bg-muted"
          >
            <EllipsisVertical className="size-3.5" />
          </button>
        }
      >
        <MenuItem icon={<MessageSquarePlus />} reason={newSessionReason} onSelect={newSession}>
          New session
        </MenuItem>
        <MenuItem icon={<MessagesSquare />} onSelect={() => navigate({ to: APP_ROUTE_PATHS.branchRoot, params: { projectId: row.project.id, branchName: row.branchName } })}>
          Open branch
        </MenuItem>
        <MenuItem
          icon={<FolderGit2 />}
          onSelect={() => navigate({ to: APP_ROUTE_PATHS.projectBranches, params: { projectId: row.project.id } })}
        >
          Project branches ({row.projectName})
        </MenuItem>
        <MenuSeparator />
        {branchMenu.items}
      </RowMenu>
      {branchMenu.dialogs}
    </span>
  );
}
