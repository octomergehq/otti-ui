/**
 * A project's Branches page, `/project/<id>/branches`, where the project's page opens, under the project's header
 * (`src/app/project/ProjectHeader.tsx`), which names the project and the view: every branch of the project in one
 * unified DataTable, with its sessions, review, git state and last activity, New chat (on hover and focus, always on
 * touch), its menu, Shift multi-select with floating bulk Archive/Delete bar, column sorting, quick filters, structured
 * filter chips, and bounded scrollable viewport. With a remote, a switch at the start of its toolbar shows the other
 * half of the live branches instead, those only on the remote (`#remote`, `RemoteBranchesView.tsx`). Its second part,
 * `#put-away`, "Archived", is what was put away: the branches you archived, per team of yours the branches archived for
 * it ("Archived for <team>"), and teammates' branches you archived for yourself ("Archived for you").
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useDocumentTitle } from "@/app/document-title";
import { Link, useLocation, useNavigate, useParams } from "@richie-router/react";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Clock,
  CloudOff,
  EllipsisVertical,
  ExternalLink,
  FileDiff,
  GitBranch,
  GitBranchPlus,
  GitMerge,
  GitPullRequest,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  MessagesSquare,
  Trash2,
  UserMinus,
  Users,
} from "lucide-react";
import { api } from "@/api/client";
import { Onboarding } from "@/app/chat/onboarding";
import { useOpenNewChat } from "@/app/chat/new-chat-selection";
import { useArchiveDialogs } from "@/app/archive/archive-dialogs";
import {
  archivedBranchTarget,
  archivedByLabel,
  countFiles,
  formatDay,
  formatSize,
  heldBy,
  isArchivedProject,
  type ArchiveBranchTarget,
  type ArchivedBranchRow,
  type LiveBranchRow,
} from "@/app/archive/archive-model";
import { useCurrentUserId } from "@/app/archive/use-archive";
import { NewBranchDialog } from "@/app/components/new-branch-dialog";
import { getMobileChatHeaderSessionName } from "@/app/components/MobileChatHeader";
import {
  teamBranchesOf,
  useOwnBranchTeams,
  useTeammateSessions,
  type ProjectTeamArchive,
  type SidebarTeamBranch,
  type TeammateSession,
  type TeammateSessionTree,
  type YourTeam,
} from "@/app/components/TeammateSessions";
import { buildSessionFamilies } from "@/app/components/session-family";
import { useDeletesBranches, useProjectTeam } from "@/app/project/project-team";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useBranchMenu } from "@/app/sidebar/BranchMenu";
import { BranchName } from "@/app/sidebar/BranchName";
import {
  branchGitMark,
  useProjectBranches,
  type BranchLifecycle,
  type BranchRowState,
} from "@/app/sidebar/branch-state";
import { MenuCaption, MenuItem, MenuSeparator, RowMenu } from "@/app/sidebar/menu";
import { GitMarkView } from "@/app/sidebar/row-parts";
import { TeamBranchDialogs, teamArchiveLabel, useTeamBranchUnarchive, type TeamBranchDialog } from "@/app/teams/team-branch-actions";
import { archiveForMe, unarchiveForMe, type ReaderChoiceSubject } from "@/app/teams/reader-choices";
import { AppLink, relativeTime } from "@/app/teams/team-ui";
import { Button } from "@/components/ui/button";
import {
  DATA_TABLE_QUIET_TEXT_CLASS,
  DATA_TABLE_ROW_CLASS,
  DATA_TABLE_SELECT_CELL_CLASS,
  DataTable,
  type DataTableColumn,
  type DataTableFilterField,
  type DataTableQuickFilter,
} from "@/components/ui/data-table";
import { cn } from "@/lib/utils";
import { scrollIntoScroller } from "@/lib/scroll";
import { sessionExecutionOf, personFirstName } from "../../../shared/session-execution";
import { teamBranchPath } from "../../../shared/teams";
import { countChats, countChatsAndSubagents } from "@/app/chat-counts";
import { DeleteBranchesDialog, type BranchDeletionTarget } from "./branch-deletion";
import { ChatCounts, compareChatCounts } from "./ChatCounts";
import { branchReviewView, reviewFromLinks, reviewNoun, type BranchReviewView } from "./branch-review";
import { useGitProviders } from "@/app/git-providers/git-providers";
import { branchPageHref } from "./branch-views";
import { gitExceptions } from "./branch-git";
import { GIT_EXCEPTION_ICONS, ReviewChip } from "./header-chips";
import { newChatUnavailable } from "./BranchPageHeader";
import { useBranchRemote, useProject, useProjectProcessCounts, type ProjectChat } from "./use-branch-data";
import { RepositoryMatchBanner } from "@/app/components/RepositoryMatchNotice";
import { BranchesViewSwitch, RemoteBranchesView, type BranchesView } from "./RemoteBranchesView";
import { useRemoteBranchRead, useRemoteBranchSummary } from "./remote-branches-data";
import { creationStepText } from "./creation-progress";
import {
  REVIEW_ORDER,
  columnMarkWords,
  computeGitTags,
  timestamp,
  type GitFilterTag,
  type ReviewFilterState,
} from "./branch-table-utils";

const countBranches = (count: number) => `${count} ${count === 1 ? "branch" : "branches"}`;
const heldWords = ({ chats, subagents }: { chats: number; subagents: number }) => countChatsAndSubagents(chats, subagents);

/** Column layout classes inside `@container/table`, keeping headers and cells aligned. */
const LIVE_COL = {
  branch: "flex min-w-0 flex-1 flex-col justify-center py-1",
  sessions: "hidden w-[88px] shrink-0 items-center justify-end @min-[36rem]/table:flex",
  review: "hidden w-[112px] shrink-0 items-center @min-[44rem]/table:flex",
  git: "hidden w-[168px] shrink-0 items-center @min-[52rem]/table:flex",
  lastActive: "hidden w-[112px] shrink-0 items-center justify-end @min-[40rem]/table:flex",
  actions: "flex w-[4.5rem] shrink-0 items-center justify-end gap-1 @min-[58rem]/table:w-[9.5rem]",
} as const;

const UNDER_NAME = {
  sessions: "@min-[36rem]/table:hidden",
  lastActive: "@min-[40rem]/table:hidden",
  review: "@min-[44rem]/table:hidden",
  git: "@min-[52rem]/table:hidden",
} as const;

export function ProjectBranchesPage() {
  const params = useParams() as { projectId: string };
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  if (userQuery.isLoading)
    return (
      <div role="status" className="min-h-0 flex-1 p-8 text-sm text-muted-foreground">
        Loading branches…
      </div>
    );
  if (userQuery.data?.status !== 200) return <Onboarding prompt="" onSuccess={() => void userQuery.refetch()} />;
  return <ProjectBranches key={params.projectId} projectId={params.projectId} />;
}

/** A branch of the table: a managed branch of the project, or a name whose branch is gone and whose chats remain. */
type BranchRow = {
  branchName: string;
  live: LiveBranchRow | undefined;
  state: BranchRowState;
  /** The owner's sessions on it: the chats, and the sub-agents that work on it. */
  sessions: ProjectChat[];
  chats: number;
  subagents: number;
  /** How many of teammates' chats work on it, themselves or through a sub-agent. */
  teammateChats: number;
  busy: number;
  primary: boolean;
  lastActivity: number;
  review: BranchReviewView | null;
  reviewStatus: ReviewFilterState;
  gitTags: GitFilterTag[];
  gitSortKey: string;
  /** Teams of yours that read it, and what you may do for each. */
  teams: SidebarTeamBranch[];
};

function ProjectBranches({ projectId }: { projectId: string }) {
  const project = useProject(projectId);
  const remote = useBranchRemote(projectId);
  const location = useLocation();
  const openArchiveDialog = useArchiveDialogs();
  const branchesQuery = useProjectBranches(projectId);
  const chatsQuery = api.getProjectChats.useQuery({ queryKey: ["getProjectChats", projectId], queryData: { params: { id: projectId } } });
  const teammates = useTeammateSessions(projectId, true);
  const deletes = useDeletesBranches(projectId);
  const processCounts = useProjectProcessCounts(projectId);
  const payload = branchesQuery.data?.status === 200 ? branchesQuery.data.payload : undefined;
  const chats = useMemo(() => (chatsQuery.data?.status === 200 ? chatsQuery.data.payload : []), [chatsQuery.data]);
  const primaryBranch = payload ? payload.primaryBranch : remote === undefined ? undefined : (remote?.primaryBranch ?? null);
  const words = useGitProviders();
  const noun = reviewNoun(remote, words);

  const ownByBranch = useMemo(() => {
    const groups = new Map<string, ProjectChat[]>();
    for (const chat of chats) {
      if (chat.target.type !== "project" || chat.target.projectId !== projectId) continue;
      groups.set(chat.target.branchName, [...(groups.get(chat.target.branchName) ?? []), chat]);
    }
    return groups;
  }, [chats, projectId]);
  const families = useMemo(() => buildSessionFamilies(chats), [chats]);
  const ancestorsOf = useMemo(() => (sessionId: string) => families.ancestorsOf(sessionId), [families]);
  const chatsByBranch = useMemo(() => Object.fromEntries(ownByBranch), [ownByBranch]);
  const ownTeams = useOwnBranchTeams(chatsByBranch, ancestorsOf);

  const rows = useMemo<BranchRow[]>(() => {
    if (!payload) return [];
    const archivedNames = new Set((payload.archived ?? []).map((branch) => branch.branchName));
    const liveByName = new Map(payload.branches.map((branch) => [branch.branchName, branch]));
    const creatingNames = new Set(
      (payload.creations ?? []).filter((creation) => creation.status === "provisioning").map((creation) => creation.branchName),
    );
    const orphanNames = [...ownByBranch.entries()]
      .filter(([name, sessions]) => !liveByName.has(name) && !archivedNames.has(name) && sessions.some((chat) => chat.branchId === null))
      .map(([name]) => name);
    const names = [...payload.branches.map((branch) => branch.branchName), ...orphanNames];

    return names
      .map((branchName): BranchRow => {
        const live = liveByName.get(branchName);
        const sessions = ownByBranch.get(branchName) ?? [];
        const subagents = sessions.filter((chat) => families.parentOf(chat.id)).length;
        const theirs = teammates.byBranch.get(branchName) ?? [];
        const teammateChats = new Set(theirs.map((session) => teammates.families.ancestorsOf(session.id).at(-1)?.id ?? session.id)).size;
        const busy = sessions.filter((chat) => sessionExecutionOf(chat).busy).length;
        const lastActivity = Math.max(
          timestamp(live?.createdAt),
          timestamp(live?.lastSessionAt),
          ...sessions.map((chat) => timestamp(chat.updatedAt)),
          ...theirs.map((session) => timestamp(session.updatedAt)),
        );
        const primary = live ? live.state.primary : branchName === primaryBranch;
        const lifecycle: BranchLifecycle = live?.deletion?.status === "failed"
          ? "deletion-failed"
          : live?.deletion
            ? "deleting"
            : creatingNames.has(branchName)
              ? "creating"
              : "live";
        const state: BranchRowState = {
          known: true,
          branchId: live?.id ?? null,
          primary,
          primaryBranch: payload.primaryBranch ?? null,
          git: live?.state ?? null,
          lifecycle,
          deletionError: live?.deletion?.status === "failed" ? (live.deletion.error ?? null) : null,
        };
        const review = primary
          ? null
          : branchReviewView(
              live?.state.review,
              reviewFromLinks(
                {
                  own: sessions.map((chat) => ({ id: chat.id, name: getMobileChatHeaderSessionName(chat), updatedAt: chat.updatedAt, workItems: chat.workItems })),
                  teammates: theirs.map((session) => ({ id: session.id, name: getMobileChatHeaderSessionName(session), updatedAt: session.updatedAt, workItems: session.workItems, ownerName: session.owner.name })),
                },
                live?.state.review?.noun ?? noun,
                words.kindOf,
              ),
            );
        const reviewStatus: ReviewFilterState = review ? (review.kind === "provider" ? review.state : "linked") : "none";
        const { tags: gitTags, sortKey: gitSortKey } = computeGitTags({ primary, live, state });
        return {
          branchName,
          live,
          state,
          sessions,
          chats: sessions.length - subagents,
          subagents,
          teammateChats,
          busy,
          primary,
          lastActivity,
          review,
          reviewStatus,
          gitTags,
          gitSortKey,
          teams: teamBranchesOf(teammates, branchName, ownTeams.get(branchName)),
        };
      })
      .sort((left, right) => Number(right.primary) - Number(left.primary) || right.lastActivity - left.lastActivity || left.branchName.localeCompare(right.branchName));
  }, [payload, ownByBranch, families, teammates, primaryBranch, noun, ownTeams, words.kindOf]);

  const [selectedBranches, setSelectedBranches] = useState<ReadonlySet<string>>(new Set());
  const selectable = useCallback(
    (row: BranchRow) => !row.primary && primaryBranch !== undefined && row.live?.deletion?.status !== "pending",
    [primaryBranch],
  );
  const [deleting, setDeleting] = useState<BranchDeletionTarget[] | null>(null);
  const [newBranchOpen, setNewBranchOpen] = useState(false);
  const [newBranchBusy, setNewBranchBusy] = useState(false);

  const deletionTarget = useCallback(
    (row: BranchRow): BranchDeletionTarget => {
      const going = (row.live ? row.sessions : row.sessions.filter((chat) => chat.branchId === null)).map((chat) => ({ id: chat.id, subagent: !!families.parentOf(chat.id) }));
      const subagents = going.filter((session) => session.subagent).length;
      return { projectId, branchName: row.branchName, branchId: row.live?.id ?? null, chats: going.length - subagents, subagents, leftBehind: row.live ? undefined : going, deletion: row.live?.deletion };
    },
    [projectId, families],
  );
  const archiveRows = useCallback(
    (targets: readonly BranchRow[]) =>
      openArchiveDialog({
        kind: "archive",
        branches: targets.flatMap((row): ArchiveBranchTarget[] =>
          row.live ? [{ projectId, projectSlug: project?.project.slug ?? "", branchName: row.branchName, branchId: row.live.id }] : [],
        ),
      }),
    [openArchiveDialog, projectId, project?.project.slug],
  );

  // What was put away
  const archived = useMemo(() => [...(payload?.archived ?? [])].sort((left, right) => timestamp(right.archivedAt) - timestamp(left.archivedAt)), [payload]);
  const sessionsOn = useCallback((name: string) => [...(teammates.byBranch.get(name) ?? []), ...(teammates.archivedByBranch.get(name) ?? [])], [teammates.byBranch, teammates.archivedByBranch]);
  const teamSections = useMemo(() => {
    const byTeam = new Map<string, { team: YourTeam; branches: TeamArchivedBranch[] }>();
    for (const archive of teammates.teamArchives) {
      const sessions = sessionsOn(archive.branchName);
      if (!sessions.length) continue;
      const section = byTeam.get(archive.team.slug) ?? { team: archive.team, branches: [] };
      section.branches.push({ name: archive.branchName, sessions, people: branchPeople(sessions, teammates.families), archive });
      byTeam.set(archive.team.slug, section);
    }
    return [...byTeam.values()]
      .map((section) => ({ ...section, branches: section.branches.sort((left, right) => timestamp(right.archive.archivedAt) - timestamp(left.archive.archivedAt)) }))
      .sort((left, right) => left.team.name.localeCompare(right.team.name) || left.team.slug.localeCompare(right.team.slug));
  }, [teammates.teamArchives, teammates.families, sessionsOn]);
  const archivedForYou = useMemo(
    () =>
      teammates.branchChoices
        .filter((choice) => choice.choice === "archived")
        .map((choice) => {
          const sessions = sessionsOn(choice.branchName);
          return { name: choice.branchName, at: choice.at, sessions, people: branchPeople(sessions, teammates.families) };
        })
        .sort((left, right) => timestamp(right.at) - timestamp(left.at)),
    [teammates.branchChoices, teammates.families, sessionsOn],
  );
  const putAwayCount = archived.length + teamSections.reduce((sum, section) => sum + section.branches.length, 0) + archivedForYou.length;

  const putAwayRef = useRef<HTMLElement>(null);
  const scrolledTo = useRef(false);
  const loaded = !!payload && chatsQuery.isSuccess;
  useEffect(() => {
    if (!loaded || scrolledTo.current || location.hash.replace(/^#/, "") !== "put-away") return;
    scrolledTo.current = true;
    if (putAwayRef.current) scrollIntoScroller(putAwayRef.current, "start");
  }, [loaded, location.hash]);

  const projectName = project?.name ?? "Project";
  const projectSlug = project?.project.slug ?? "";
  const archivedProject = !!project && isArchivedProject(project.project);

  const navigate = useNavigate();
  const remoteSummary = useRemoteBranchSummary(remote ? projectId : undefined, !archivedProject);
  useRemoteBranchRead(projectId, !archivedProject);
  const remoteView: BranchesView = remote && location.hash.replace(/^#/, "") === "remote" ? "remote" : "r5d";
  const viewSwitch = remote ? (
    <BranchesViewSwitch
      view={remoteView}
      inR5d={rows.filter((row) => row.live).length}
      remoteName={remoteSummary?.remoteName ?? (remote.provider === "github" ? "GitHub" : (remote.host ?? "the remote"))}
      notMerged={remoteSummary?.notMerged}
      onChange={(view) => void navigate({ to: APP_ROUTE_PATHS.projectBranches, params: { projectId }, ...(view === "remote" ? { hash: "remote" } : {}), replace: true })}
    />
  ) : null;

  useDocumentTitle("Branches");

  const liveColumns = useMemo<readonly DataTableColumn<BranchRow>[]>(
    () => [
      {
        id: "branch",
        label: "Branch",
        className: LIVE_COL.branch,
        sortable: true,
        defaultDirection: "asc",
        sortValue: (row) => row.branchName,
        render: (row) => {
          const href = branchPageHref(projectId, row.branchName);
          return (
            <>
              <AppLink
                href={href}
                data-row-primary-link=""
                className="flex min-w-0 rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <BranchName name={row.branchName} className="flex-1 text-[12.5px] font-medium" />
              </AppLink>
              <span className={cn("mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] empty:hidden", DATA_TABLE_QUIET_TEXT_CLASS, UNDER_NAME.lastActive)}>
                <span className={UNDER_NAME.sessions}>{countChatsAndSubagents(row.chats, row.subagents)}</span>
                {row.teammateChats ? <span className={UNDER_NAME.sessions}>+{row.teammateChats} teammates'</span> : null}
                {Number.isFinite(row.lastActivity) ? <span>{relativeTime(new Date(row.lastActivity).toISOString())}</span> : null}
              </span>
              {row.review ? (
                <span className={cn("mt-1 flex", UNDER_NAME.review)}>
                  <ReviewChip review={row.review} none={null} branchName={row.branchName} className="max-w-full" fit />
                </span>
              ) : null}
              <span className={cn("mt-1 block empty:hidden", UNDER_NAME.git)}>
                <GitState row={row} state={row.state} working={row.busy > 0} />
              </span>
            </>
          );
        },
      },
      {
        id: "sessions",
        label: "Chats",
        align: "right",
        className: LIVE_COL.sessions,
        sortable: true,
        defaultDirection: "desc",
        sortCompare: (left, right) => compareChatCounts(left, right) || left.teammateChats - right.teammateChats,
        render: (row) => (
          <ChatCounts chats={row.chats} subagents={row.subagents}>
            {row.teammateChats ? (
              <span className={cn("inline-flex items-center gap-0.5 text-[11px]", DATA_TABLE_QUIET_TEXT_CLASS)} title={`${countChats(row.teammateChats)} of teammates`}>
                <Users className="size-3" aria-hidden="true" />
                {row.teammateChats}
                <span className="sr-only"> of teammates</span>
              </span>
            ) : null}
          </ChatCounts>
        ),
      },
      {
        id: "review",
        label: "Review",
        className: LIVE_COL.review,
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
        className: LIVE_COL.git,
        sortable: true,
        defaultDirection: "asc",
        sortValue: (row) => row.gitSortKey,
        render: (row) => <GitState row={row} state={row.state} working={row.busy > 0} empty={<span className={DATA_TABLE_QUIET_TEXT_CLASS}>—</span>} />,
      },
      {
        id: "lastActive",
        label: "Last active",
        align: "right",
        className: LIVE_COL.lastActive,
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
        className: LIVE_COL.actions,
        render: (row) => (
          <BranchRowActions
            projectId={projectId}
            projectSlug={projectSlug}
            row={row}
            repositoryKey={teammates.repositoryKey}
            processes={processCounts.get(row.branchName) ?? 0}
            onDelete={() => setDeleting([deletionTarget(row)])}
          />
        ),
      },
    ],
    [projectId, projectSlug, teammates.repositoryKey, processCounts, deletionTarget],
  );

  const liveQuickFilters = useMemo<readonly DataTableQuickFilter<BranchRow>[]>(() => {
    const items: DataTableQuickFilter<BranchRow>[] = [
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
    ];
    if (remote) {
      items.push({
        id: "no-remote",
        label: "No remote",
        icon: <CloudOff className="text-amber-700 dark:text-amber-400" aria-hidden="true" />,
        title: "Branches not pushed to a remote branch yet",
        matches: (row) => row.gitTags.includes("no-remote"),
      });
    }
    items.push({
      id: "uncommitted",
      label: "Uncommitted",
      icon: <FileDiff className="text-muted-foreground" aria-hidden="true" />,
      title: "Branches with uncommitted changes in their checkout",
      matches: (row) => row.gitTags.includes("uncommitted"),
    });
    return items;
  }, [remote]);

  const liveFilters = useMemo<readonly DataTableFilterField<BranchRow>[]>(
    () => [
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
          { value: "gone", label: "Branch gone" },
          { value: "deletion-failed", label: "Deletion failed" },
        ],
        getValue: (row) => row.gitTags,
      },
      {
        id: "sessions",
        label: "Chats",
        icon: MessageSquare,
        type: "boolean",
        notWords: ["Has chats or sub-agents", "No chats or sub-agents"],
        getValue: (row) => row.sessions.length + row.teammateChats > 0,
      },
      {
        id: "lastActive",
        label: "Last active",
        icon: Clock,
        type: "period",
        getTimestamp: (row) => (Number.isFinite(row.lastActivity) ? row.lastActivity : null),
      },
    ],
    [],
  );

  const creationRows = useMemo(() => {
    const creations = payload?.creations ?? [];
    if (!creations.length) return null;
    return creations.map((creation) => {
      const step = creationStepText(creation.progress);
      return (
        <div key={`creating:${creation.id}`} role="row" className={cn(DATA_TABLE_ROW_CLASS, "min-h-9 border-t border-border first:border-t-0")}>
          <div role="gridcell" className={DATA_TABLE_SELECT_CELL_CLASS} />
          <div role="gridcell" className="flex min-w-0 flex-1 items-center gap-2 text-muted-foreground">
            <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
            <span className="truncate font-mono text-[12.5px]">{creation.branchName}</span>
            <span role="status" className="truncate text-xs">
              {step ? `Creating… ${step}` : "Creating…"}
            </span>
          </div>
        </div>
      );
    });
  }, [payload?.creations]);

  return (
    <main className="min-h-0 flex-1 overflow-y-auto" aria-labelledby="project-branches-heading">
      <div className="w-full space-y-8 px-4 pt-4 pb-12">
        <h1 id="project-branches-heading" className="sr-only">
          {projectName}: branches
        </h1>

        {branchesQuery.isError || chatsQuery.isError ? (
          <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <p>Could not load the project's {branchesQuery.isError ? "branches" : "chats"}.</p>
          </div>
        ) : null}

        {/* How the project's URL and its GitHub repository part: a split holds its branches' remote state and
            reviews until a choice; a rename the URL still leads to offers Sync. */}
        {remote ? <RepositoryMatchBanner projectId={projectId} url={remote.url} provider={remote.provider} match={remote.match} /> : null}

        {!loaded ? (
          <div role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading branches…
          </div>
        ) : (
          <>
            {archivedProject ? null : remoteView === "remote" ? (
              <RemoteBranchesView projectId={projectId} leading={viewSwitch} />
            ) : (
              <section aria-labelledby="project-branches-live" className="space-y-3">
                <h2 id="project-branches-live" className="sr-only">
                  Live branches
                </h2>
                <DataTable
                  rows={rows}
                  getRowKey={(row) => row.branchName}
                  columns={liveColumns}
                  ariaLabel={`Branches of ${projectName}`}
                  maxHeight="tall"
                  itemNoun={["branch", "branches"]}
                  searchPlaceholder="Search branches and chats"
                  searchAriaLabel="Search branches by name, chat or review"
                  searchText={(row) =>
                    [
                      row.branchName,
                      row.review?.label ?? "",
                      row.review?.title ?? "",
                      ...row.sessions.map((chat) => getMobileChatHeaderSessionName(chat)),
                    ].join(" ")
                  }
                  quickFilters={liveQuickFilters}
                  filters={liveFilters}
                  toolbarStart={viewSwitch}
                  toolbarEnd={
                    <div className="flex items-center gap-1.5">
                      <AppLink
                        href={APP_ROUTE_PATHS.branches}
                        title="All branches, in every project"
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs text-slate-600 hover:bg-muted hover:text-foreground max-md:h-8 dark:text-slate-300"
                      >
                        <GitBranch className="size-3.5" aria-hidden="true" />
                        All branches
                      </AppLink>
                      <Button
                        variant="outline"
                        size="xs"
                        disabled={newBranchBusy}
                        onClick={() => setNewBranchOpen(true)}
                      >
                        <GitBranchPlus />
                        New branch…
                      </Button>
                    </div>
                  }
                  selectable={selectable}
                  getRowSelectLabel={(row) => `Select ${row.branchName}`}
                  selectedKeys={selectedBranches}
                  onSelectedKeysChange={setSelectedBranches}
                  selectionLabel="Selected branches"
                  selectionActions={({ selectedRows }) => {
                    const archivable = selectedRows.filter((row) => row.live && !row.live.deletion);
                    return (
                      <>
                        <Button
                          variant="ghost"
                          size="xs"
                          disabled={!archivable.length}
                          title={archivable.length ? undefined : "No selected branch can be archived"}
                          onClick={() => archiveRows(archivable)}
                        >
                          <Archive />
                          Archive{archivable.length > 1 ? ` ${archivable.length}` : ""}
                        </Button>
                        {deletes ? (
                          <Button
                            variant="ghost"
                            size="xs"
                            disabled={!selectedRows.length}
                            className="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/10"
                            onClick={() => setDeleting(selectedRows.map(deletionTarget))}
                          >
                            <Trash2 />
                            Delete{selectedRows.length > 1 ? ` ${selectedRows.length}` : ""}…
                          </Button>
                        ) : null}
                      </>
                    );
                  }}
                  prependRows={creationRows}
                  emptyState={
                    <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                      No branch yet.
                    </p>
                  }
                />
              </section>
            )}

            <section id="put-away" ref={putAwayRef} aria-labelledby="put-away-heading" className="@container/put-away scroll-mt-4 space-y-4">
              <h2 id="put-away-heading" className="flex items-baseline gap-2 text-base font-semibold">
                Archived
                <span className="text-xs font-normal tabular-nums text-muted-foreground">{putAwayCount}</span>
              </h2>
              {putAwayCount === 0 ? <p className="text-sm text-muted-foreground">No archived branches.</p> : null}
              {archived.length ? <ArchivedBranches project={{ id: projectId, slug: projectSlug }} branches={archived} projectArchived={archivedProject} /> : null}
              {teamSections.map((section) => (
                <TeamArchivedBranches key={section.team.slug} team={section.team} branches={section.branches} teammates={teammates} ownTeams={ownTeams} />
              ))}
              {archivedForYou.length ? <ArchivedForYou branches={archivedForYou} repositoryKey={teammates.repositoryKey} /> : null}
              <Link to={APP_ROUTE_PATHS.archived} className="inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                All archived work…
              </Link>
            </section>
          </>
        )}
      </div>
      <NewBranchDialog projectId={projectId} open={newBranchOpen} onOpenChange={setNewBranchOpen} onBusyChange={setNewBranchBusy} />
      <DeleteBranchesDialog
        targets={deleting ?? []}
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        onDeleted={(deleted) =>
          setSelectedBranches((previous) => {
            const next = new Set(previous);
            for (const target of deleted) next.delete(target.branchName);
            return next;
          })
        }
      />
    </main>
  );
}

function GitState({ row, state, working, empty = null }: { row: BranchRow; state: BranchRowState; working: boolean; empty?: ReactNode }) {
  const marks: ReactNode[] = [];
  if (row.primary) marks.push(<span key="primary" className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">Primary</span>);
  const mark = branchGitMark(state, { working });
  const git = state.git;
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
    if (git.ownWork.uncommitted === true)
      marks.push(
        <span key="changes" title="The branch's checkout has changes that aren't committed." className="inline-flex items-center gap-1 text-muted-foreground">
          <FileDiff className="size-3 shrink-0" aria-hidden="true" />
          Uncommitted changes
        </span>,
      );
  }
  const words = mark ? columnMarkWords(mark, state) : null;
  if (mark && words) {
    const title =
      mark.kind === "deletion-failed"
        ? `Deleting this branch failed${state.deletionError ? `: ${state.deletionError}` : ""}. Retry deletion… is in its menu.`
        : mark.label;
    marks.push(
      <span key="git" title={title} className={mark.kind === "deletion-failed" ? "inline-flex items-center gap-1 text-destructive" : "inline-flex items-center gap-1 text-muted-foreground"}>
        <GitMarkView mark={mark} />
        {words}
      </span>,
    );
  }
  if (!row.live) marks.push(<span key="gone" className="text-muted-foreground" title="The branch is gone; its chats remain">Branch gone</span>);
  for (const entry of row.teams.filter((team) => team.own && team.archive))
    marks.push(
      <span
        key={`team:${entry.team.slug}`}
        title={`${teamArchiveLabel(entry.team.name, entry.archive!)}. It's your work: it stays in your lists. ${entry.team.name}'s members find it in ${entry.team.name}'s Archive.`}
        className="inline-flex items-center gap-1 text-muted-foreground"
      >
        <Archive className="size-3.5" aria-hidden="true" />
        <span className="sr-only">Archived for {entry.team.name}</span>
      </span>,
    );
  return marks.length ? <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">{marks}</span> : empty;
}

/** Row action controls that need per-branch hooks (`useBranchMenu`). New chat opens New Chat with the project and
 * the row's branch chosen (`useOpenNewChat`). */
function BranchRowActions({
  projectId,
  projectSlug,
  row,
  repositoryKey,
  processes,
  onDelete,
}: {
  projectId: string;
  projectSlug: string;
  row: BranchRow;
  repositoryKey: string | null;
  processes: number;
  onDelete: () => void;
}) {
  const openNewChat = useOpenNewChat();
  const newSession: NewSession | null = row.live
    ? { open: () => openNewChat({ projectId, branchName: row.branchName }), reason: newChatUnavailable(row.state, null) ?? null }
    : null;
  return (
    <span className="flex items-center justify-end gap-1">
      {newSession ? <NewSessionButton branchName={row.branchName} newSession={newSession} /> : null}
      <BranchRowMenu
        projectId={projectId}
        projectSlug={projectSlug}
        row={row}
        state={row.state}
        busy={row.busy}
        processes={processes}
        repositoryKey={repositoryKey}
        newSession={newSession}
        onDeleteSessions={onDelete}
      />
    </span>
  );
}

type NewSession = { open: () => void; reason: string | null };

function NewSessionButton({ branchName, newSession }: { branchName: string; newSession: NewSession }) {
  const label = `New chat on ${branchName}`;
  return (
    <span className="flex shrink-0 opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 pointer-coarse:opacity-100 max-md:opacity-100">
      <button
        type="button"
        onClick={newSession.open}
        disabled={!!newSession.reason}
        aria-label={label}
        title={newSession.reason ?? label}
        className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0"
      >
        <MessageSquarePlus aria-hidden="true" />
        <span className="hidden @min-[58rem]/table:inline">New chat</span>
      </button>
    </span>
  );
}

function BranchRowMenu({
  projectId,
  projectSlug,
  row,
  state,
  busy,
  processes,
  repositoryKey,
  newSession,
  onDeleteSessions,
}: {
  projectId: string;
  projectSlug: string;
  row: BranchRow;
  state: BranchRowState;
  busy: number;
  processes: number;
  repositoryKey: string | null;
  newSession: NewSession | null;
  onDeleteSessions: () => void;
}) {
  const navigate = useNavigate();
  const deletes = useDeletesBranches(projectId);
  const [open, setOpen] = useState(false);
  const branchMenu = useBranchMenu({ target: { projectId, projectSlug, branchName: row.branchName }, state, facts: { sessions: row.sessions.length, busy, processes } });
  const [teamDialog, setTeamDialog] = useState<TeamBranchDialog | null>(null);
  const { pending, unarchive } = useTeamBranchUnarchive();
  const manageable = repositoryKey ? row.teams.filter((entry) => entry.canManage) : [];
  return (
    <>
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
        {newSession ? (
          <MenuItem icon={<MessageSquarePlus />} reason={newSession.reason} onSelect={newSession.open}>
            New chat
          </MenuItem>
        ) : null}
        <MenuItem icon={<MessagesSquare />} onSelect={() => navigate({ to: APP_ROUTE_PATHS.branchRoot, params: { projectId, branchName: row.branchName } })}>
          Open branch
        </MenuItem>
        <MenuSeparator />
        {row.live ? (
          branchMenu.items
        ) : deletes ? (
          <MenuItem icon={<Trash2 />} destructive hint="The branch is gone; its chats remain." onSelect={onDeleteSessions}>
            Delete its chats…
          </MenuItem>
        ) : null}
        {manageable.map(({ team, archive }) => {
          const target = { team, repositoryKey: repositoryKey!, branchName: row.branchName };
          return (
            <div key={team.slug} role="group" aria-label={`For everyone in ${team.name}`}>
              <MenuSeparator />
              <MenuCaption>For everyone in {team.name}</MenuCaption>
              {archive ? (
                <MenuItem icon={<ArchiveRestore />} disabled={pending} onSelect={() => void unarchive(target)}>
                  Unarchive for {team.name}
                </MenuItem>
              ) : (
                <MenuItem icon={<Archive />} onSelect={() => setTeamDialog({ kind: "archive", target })}>
                  Archive for {team.name}…
                </MenuItem>
              )}
              <MenuItem icon={<UserMinus />} destructive onSelect={() => setTeamDialog({ kind: "remove", target })}>
                Remove from {team.name}…
              </MenuItem>
            </div>
          );
        })}
      </RowMenu>
      {row.live ? branchMenu.dialogs : null}
      <TeamBranchDialogs dialog={teamDialog} onClose={() => setTeamDialog(null)} />
    </>
  );
}

function PutAwayHeading({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      <p className="text-xs text-muted-foreground">{description}</p>
    </div>
  );
}

/**
 * Yours: the branches you archived, in the shared DataTable with Shift multi-select,
 * sorting, search, and bounded scroll.
 */
function ArchivedBranches({ project, branches, projectArchived }: { project: { id: string; slug: string }; branches: readonly ArchivedBranchRow[]; projectArchived: boolean }) {
  const openDialog = useArchiveDialogs();
  const userId = useCurrentUserId();
  const team = useProjectTeam(project.id);
  const deletes = useDeletesBranches(project.id);

  const columns = useMemo<readonly DataTableColumn<ArchivedBranchRow>[]>(
    () => [
      {
        id: "branch",
        label: "Branch",
        className: "flex min-w-0 flex-1 flex-col justify-center py-1",
        sortable: true,
        defaultDirection: "asc",
        sortValue: (branch) => branch.branchName,
        render: (branch) => {
          const busy = branch.restoring ? "Unarchiving…" : branch.deleting ? "Deleting…" : null;
          return (
            <>
              <AppLink href={branchPageHref(project.id, branch.branchName)} data-row-primary-link="" className="flex min-w-0 hover:underline">
                <BranchName name={branch.branchName} className="flex-1 text-[12.5px] font-medium" />
              </AppLink>
              <span className={cn("mt-0.5 text-[11px] @min-[44rem]/table:hidden", DATA_TABLE_QUIET_TEXT_CLASS)}>
                {busy ?? `Archived ${formatDay(branch.archivedAt)} by ${archivedByLabel(branch, userId)}`}
                {branch.sessionCount !== undefined ? ` · ${heldWords(heldBy([branch]))}` : ""}
              </span>
            </>
          );
        },
      },
      {
        id: "size",
        label: "Size",
        align: "right",
        className: "hidden w-[112px] shrink-0 items-center justify-end @min-[48rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (branch) => branch.bytes,
        render: (branch) => (
          <span className={cn("text-[11px] tabular-nums", DATA_TABLE_QUIET_TEXT_CLASS)} title={countFiles(branch.files)}>
            {formatSize(branch.bytes)}
          </span>
        ),
      },
      {
        id: "sessions",
        label: "Chats",
        align: "right",
        className: "hidden w-[88px] shrink-0 items-center justify-end @min-[38rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortCompare: (left, right) => compareChatCounts(heldBy([left]), heldBy([right])),
        render: (branch) => <ChatCounts {...heldBy([branch])} />,
      },
      {
        id: "archivedAt",
        label: "Archived",
        align: "right",
        className: "hidden w-[160px] shrink-0 items-center justify-end @min-[44rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (branch) => timestamp(branch.archivedAt),
        render: (branch) => {
          const busy = branch.restoring ? "Unarchiving…" : branch.deleting ? "Deleting…" : null;
          return (
            <span className={cn("truncate text-[11px] tabular-nums", DATA_TABLE_QUIET_TEXT_CLASS)}>
              {busy ?? `${formatDay(branch.archivedAt)} · ${archivedByLabel(branch, userId)}`}
            </span>
          );
        },
      },
      ...(projectArchived
        ? []
        : [
            {
              id: "actions",
              label: "Actions",
              srOnlyLabel: true,
              align: "right" as const,
              className: "flex w-[124px] shrink-0 items-center justify-end gap-1",
              render: (branch: ArchivedBranchRow) => {
                const busy = branch.restoring ? "Unarchiving…" : branch.deleting ? "Deleting…" : undefined;
                const target = archivedBranchTarget(project, branch);
                return (
                  <>
                    <Button variant="outline" size="xs" disabled={!!busy} title={busy} onClick={() => openDialog({ kind: "unarchive", branches: [target] })}>
                      <ArchiveRestore />
                      Unarchive
                    </Button>
                    {deletes ? (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Delete archived branch ${branch.branchName}`}
                        title={busy ?? `Delete archived branch ${branch.branchName}`}
                        disabled={!!busy}
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => openDialog({ kind: "delete", branches: [target] })}
                      >
                        <Trash2 />
                      </Button>
                    ) : null}
                  </>
                );
              },
            },
          ]),
    ],
    [project, projectArchived, userId, openDialog, deletes],
  );

  const filters = useMemo<readonly DataTableFilterField<ArchivedBranchRow>[]>(
    () => [
      {
        id: "archivedAt",
        label: "Archived",
        icon: Clock,
        type: "period",
        getTimestamp: (branch) => branch.archivedAt,
      },
      {
        id: "hasSessions",
        label: "Chats",
        icon: MessageSquare,
        type: "boolean",
        notWords: ["Has chats or sub-agents", "No chats or sub-agents"],
        getValue: (branch) => (branch.sessionCount ?? 0) > 0,
      },
    ],
    [],
  );

  return (
    <div className="space-y-2">
      <PutAwayHeading
        title={team ? team.name : "Yours"}
        description={
          projectArchived
            ? "The project's branches: no checkout on any worker; their files, commits and chats stay readable. They come back with the project."
            : `Branches ${team ? "your team" : "you"} archived: no checkout on any worker; their files, commits and chats stay readable.`
        }
      />
      <DataTable
        rows={branches}
        getRowKey={(branch) => branch.id}
        columns={columns}
        ariaLabel={team ? `${team.name}'s archived branches` : "Your archived branches"}
        maxHeight="compact"
        defaultSort={{ column: "archivedAt", direction: "desc" }}
        itemNoun={["branch", "branches"]}
        searchPlaceholder="Search branches"
        searchAriaLabel="Search archived branches"
        searchText={(branch) => `${branch.branchName} ${archivedByLabel(branch, userId)}`}
        filters={filters}
        selectable={!projectArchived ? (branch) => !branch.restoring && !branch.deleting : false}
        getRowSelectLabel={(branch) => `Select ${branch.branchName}`}
        selectionLabel="Selected archived branches"
        selectionActions={
          projectArchived
            ? undefined
            : ({ selectedRows }) => {
                const targets = selectedRows.map((branch) => archivedBranchTarget(project, branch));
                return (
                  <>
                    <Button variant="ghost" size="xs" onClick={() => openDialog({ kind: "unarchive", branches: targets })}>
                      <ArchiveRestore />
                      Unarchive{targets.length > 1 ? ` ${targets.length}` : ""}
                    </Button>
                    {deletes ? (
                      <Button
                        variant="ghost"
                        size="xs"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/10"
                        onClick={() => openDialog({ kind: "delete", branches: targets })}
                      >
                        <Trash2 />
                        Delete{targets.length > 1 ? ` ${targets.length}` : ""}…
                      </Button>
                    ) : null}
                  </>
                );
              }
        }
      />
    </div>
  );
}

/** `people`: whose chats and sub-agents are on it, and how many. */
type TeamArchivedBranch = { name: string; sessions: TeammateSession[]; people: string; archive: ProjectTeamArchive };

function branchPeople(sessions: readonly TeammateSession[], families: TeammateSessionTree["families"]): string {
  if (!sessions.length) return "No chats now";
  const owners = [...new Map(sessions.map((session) => [session.owner.id, session.owner.name])).values()];
  const subagents = sessions.filter((session) => families.parentOf(session.id)).length;
  return `${owners.join(", ")} · ${countChatsAndSubagents(sessions.length - subagents, subagents)}`;
}

function branchSubject(repositoryKey: string, branchName: string, sessions: readonly TeammateSession[]): ReaderChoiceSubject {
  const owners = [...new Set(sessions.map((session) => session.owner.name))];
  return { target: { kind: "branch", repositoryKey, branchName }, name: branchName, ownerName: owners.length === 1 ? personFirstName(owners[0]!) : null };
}

function TeamArchivedBranches({
  team,
  branches,
  teammates,
  ownTeams,
}: {
  team: YourTeam;
  branches: readonly TeamArchivedBranch[];
  teammates: TeammateSessionTree;
  ownTeams: ReadonlyMap<string, ReadonlyMap<string, YourTeam>>;
}) {
  const { pending, unarchive } = useTeamBranchUnarchive();
  const [dialog, setDialog] = useState<TeamBranchDialog | null>(null);
  const userId = useCurrentUserId();
  const admin = teammates.teams.some((entry) => entry.slug === team.slug && entry.role === "admin");
  const unarchived = new Set(teammates.branchChoices.filter((choice) => choice.choice === "kept").map((choice) => choice.branchName));

  const columns = useMemo<readonly DataTableColumn<TeamArchivedBranch>[]>(
    () => [
      {
        id: "branch",
        label: "Branch",
        className: "flex min-w-0 flex-1 flex-col justify-center py-1",
        sortable: true,
        defaultDirection: "asc",
        sortValue: (branch) => branch.name,
        render: (branch) => {
          const kept = unarchived.has(branch.name);
          const { archivedBy, archivedAt } = branch.archive;
          return (
            <>
              <span className="flex min-w-0 items-center gap-1.5">
                <BranchName name={branch.name} className="flex-1 text-[12.5px] font-medium" />
              </span>
              <span className={cn("mt-0.5 text-[11px]", DATA_TABLE_QUIET_TEXT_CLASS)}>
                {branch.people} · archived {archivedBy ? `by ${archivedBy.id === userId ? "you" : archivedBy.name}, ` : ""}
                {formatDay(archivedAt)}
                {kept ? " · In your list" : ""}
              </span>
            </>
          );
        },
      },
      {
        id: "archivedAt",
        label: "Archived",
        align: "right",
        className: "hidden w-[96px] shrink-0 items-center justify-end @min-[44rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (branch) => timestamp(branch.archive.archivedAt),
        render: (branch) => (
          <span className={cn("text-[11px] tabular-nums", DATA_TABLE_QUIET_TEXT_CLASS)}>
            {formatDay(branch.archive.archivedAt)}
          </span>
        ),
      },
      {
        id: "actions",
        label: "Actions",
        srOnlyLabel: true,
        align: "right",
        className: "flex shrink-0 flex-wrap items-center justify-end gap-1",
        render: (branch) => {
          const repositoryKey = branch.sessions[0]?.repositoryKey ?? teammates.repositoryKey;
          const kept = unarchived.has(branch.name);
          const subject = repositoryKey ? branchSubject(repositoryKey, branch.name, branch.sessions) : null;
          const canManage = admin || !!ownTeams.get(branch.name)?.has(team.slug);
          const target = repositoryKey ? { team, repositoryKey, branchName: branch.name } : null;
          return (
            <>
              {repositoryKey ? (
                <Button asChild variant="ghost" size="xs">
                  <AppLink href={teamBranchPath(team.slug, repositoryKey, branch.name)}>
                    <ExternalLink />
                    Team page
                  </AppLink>
                </Button>
              ) : null}
              {subject ? (
                kept ? (
                  <Button variant="outline" size="xs" aria-label={`Archive ${branch.name} for me`} onClick={() => void archiveForMe([subject])}>
                    <Archive />
                    Archive for me
                  </Button>
                ) : (
                  <Button variant="outline" size="xs" aria-label={`Unarchive ${branch.name} for me`} onClick={() => void unarchiveForMe([subject])}>
                    <ArchiveRestore />
                    Unarchive for me
                  </Button>
                )
              ) : null}
              {canManage && target ? (
                <>
                  <Button variant="outline" size="xs" disabled={pending} onClick={() => void unarchive(target)}>
                    <ArchiveRestore />
                    Unarchive for {team.name}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Remove ${branch.name} from ${team.name}`}
                    title={`Remove ${branch.name} from ${team.name}…`}
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setDialog({ kind: "remove", target })}
                  >
                    <UserMinus />
                  </Button>
                </>
              ) : null}
            </>
          );
        },
      },
    ],
    [admin, ownTeams, pending, team, teammates.repositoryKey, unarchive, unarchived, userId],
  );

  return (
    <div className="space-y-2">
      <PutAwayHeading
        title={`Archived for ${team.name}`}
        description={`Teammates' branches archived for everyone in ${team.name}. Unarchive for me keeps one in your lists only.`}
      />
      <DataTable
        rows={branches}
        getRowKey={(branch) => branch.name}
        columns={columns}
        ariaLabel={`Branches archived for ${team.name}`}
        maxHeight="compact"
        defaultSort={{ column: "archivedAt", direction: "desc" }}
        itemNoun={["branch", "branches"]}
        searchPlaceholder="Search branches"
        searchAriaLabel={`Search branches archived for ${team.name}`}
        searchText={(branch) => `${branch.name} ${branch.people}`}
      />
      <TeamBranchDialogs dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}

type ArchivedForYouRow = { name: string; at: string; sessions: TeammateSession[]; people: string };

function ArchivedForYou({ branches, repositoryKey }: { branches: readonly ArchivedForYouRow[]; repositoryKey: string | null }) {
  const columns = useMemo<readonly DataTableColumn<ArchivedForYouRow>[]>(
    () => [
      {
        id: "branch",
        label: "Branch",
        className: "flex min-w-0 flex-1 flex-col justify-center py-1",
        sortable: true,
        defaultDirection: "asc",
        sortValue: (branch) => branch.name,
        render: (branch) => (
          <>
            <BranchName name={branch.name} className="flex-1 text-[12.5px] font-medium" />
            <span className={cn("mt-0.5 text-[11px]", DATA_TABLE_QUIET_TEXT_CLASS)}>
              {branch.people} · archived for you, {formatDay(branch.at)}
            </span>
          </>
        ),
      },
      {
        id: "archivedAt",
        label: "Archived",
        align: "right",
        className: "hidden w-[96px] shrink-0 items-center justify-end @min-[40rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (branch) => timestamp(branch.at),
        render: (branch) => <span className={cn("text-[11px] tabular-nums", DATA_TABLE_QUIET_TEXT_CLASS)}>{formatDay(branch.at)}</span>,
      },
      {
        id: "actions",
        label: "Actions",
        srOnlyLabel: true,
        align: "right",
        className: "flex shrink-0 items-center justify-end",
        render: (branch) => {
          const key = branch.sessions[0]?.repositoryKey ?? repositoryKey;
          const subject = key ? branchSubject(key, branch.name, branch.sessions) : null;
          return subject ? (
            <Button variant="outline" size="xs" aria-label={`Unarchive ${branch.name} for me`} onClick={() => void unarchiveForMe([subject])}>
              <ArchiveRestore />
              Unarchive for me
            </Button>
          ) : null;
        },
      },
    ],
    [repositoryKey],
  );

  return (
    <div className="space-y-2">
      <PutAwayHeading
        title="Archived for you"
        description="Teammates' branches you put away, their chats now and later; they don't know."
      />
      <DataTable
        rows={branches}
        getRowKey={(branch) => branch.name}
        columns={columns}
        ariaLabel="Branches archived for you"
        maxHeight="compact"
        defaultSort={{ column: "archivedAt", direction: "desc" }}
        itemNoun={["branch", "branches"]}
        searchPlaceholder="Search branches"
        searchAriaLabel="Search branches archived for you"
        searchText={(branch) => `${branch.name} ${branch.people}`}
      />
    </div>
  );
}
