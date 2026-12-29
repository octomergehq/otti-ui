import { useCallback, useEffect, useState, useMemo, useRef } from "react";
import { keepPreviousData, useIsFetching, useQuery } from "@tanstack/react-query";
import { FileWarning, GitCommitHorizontal, Loader2, Upload } from "lucide-react";
import { api as globalApi, workspaceApiForSession, isErrorResponse, queryClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { LoadingBar } from "@/components/ui/loading-bar";
import { Textarea } from "@/components/ui/textarea";
import { toast, toastsAbove } from "@/components/ui/toast";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { useWorkspaceRemediations } from "@/app/workspace-remediation";
import { remoteSummaryWords, useBranchRowState } from "@/app/sidebar/branch-state";
import { relativeTime } from "@/app/teams/team-ui";
import { useElementWidth } from "@/platform-hooks/use-element-width";
import { routeWorkspaceSessionId } from "@/platform-lib/workspace-request-context";
import type { BranchState } from "../../../shared/branch-state";
import { firstChangedFile, RepositoryChangedFiles } from "./repository-changed-files";
import { RepositoryFileDiff, repositoryDiffText } from "./repository-file-diff";
import { RepositoryDiffModeToggle } from "./repository-diff-mode";
import {
  COMMIT_BESIDE_WIDTH,
  RepositoryCommitView,
  RepositoryCompareView,
  RepositoryHistoryView,
  RepositoryListWithCommit,
  remoteSummary,
  useBranchHeads,
  useRepositoryComparison,
} from "./repository-history-views";
import {
  RepositoryCommitBar,
  RepositoryRemoteBar,
  RepositoryToolbar,
  StaleNote,
  UnavailableReason,
  type RepositoryCompareTab,
  type RepositoryView,
} from "./repository-toolbar";
import { repeatRead, repositoryReads, repositorySourceKey, teamRepositoryStateRead, useTeamRepositoryFacts, type RepositorySource, type TeamRepositoryFacts } from "./repository-source";
import {
  buildRepositoryPullRequest,
  refreshRepositoryGitQueries,
  repositoryPullIsPending,
  RepositoryPullButton,
  RepositoryPullStatus,
  useRepositoryPullOutcome,
} from "./repository-pull";
import {
  buildRepositoryGitOperationRequest,
  repositoryGitOperationIntentKey,
  repositoryGitOperationPushRetryAvailable,
  repositoryGitOperationsPollInterval,
  REPOSITORY_GIT_OPERATIONS_ACTIVE_POLL_MS,
  repositoryGitOperationsQueryKey,
  repositoryGitOperationsSettledKey,
  RepositoryGitOperationNotes,
  useRepositoryGitOperationOutcome,
  withRepositoryGitOperation,
  type RepositoryGitOperation,
  type RepositoryGitOperationsState,
} from "./repository-git-operations";
import { apiAnswered, apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { primaryBranchOf, useProjectBranchList } from "@/app/archive/use-archive";
import { refreshBranchStateNow, useBranchRepositoryState } from "@/app/branch/use-branch-data";
import type { PanelHeadSlots } from "./panel-head";

type RepositoryCommitDiffToken = {
  branchId: string;
  mirrorHead: string;
  workspaceHead: string;
  treeHash: string;
};

/** A snapshot's key: its source (`repositorySourceKey`: the owner's project ID, or a team's read), branch, incarnation,
 * heads and tree. */
export function repositoryDiffSnapshotKey(scope: string, branchName: string, diff: RepositoryCommitDiffToken): string {
  return `${scope}:${branchName}:${diff.branchId}:${diff.mirrorHead}:${diff.workspaceHead}:${diff.treeHash}`;
}

export function isRepositoryCommitReady(input: {
  hasSnapshot: boolean;
  previewIsCurrent: boolean;
  filesChanged: number;
  hasMessage: boolean;
  mutationPending: boolean;
  operationsUnavailable: boolean;
  queryError: boolean;
  reviewAcknowledgementRequired: boolean;
  reviewAcknowledged: boolean;
}): boolean {
  return (
    input.hasSnapshot &&
    input.previewIsCurrent &&
    input.filesChanged > 0 &&
    input.hasMessage &&
    !input.mutationPending &&
    !input.operationsUnavailable &&
    !input.queryError &&
    (!input.reviewAcknowledgementRequired || input.reviewAcknowledged)
  );
}

export function repositoryDiffPanelScopeKey(projectId: string, branchName: string, sessionId?: string): string {
  return JSON.stringify(sessionId ? [projectId, branchName, sessionId] : [projectId, branchName]);
}

/**
 * Where the panel opens: on the working tree's uncommitted changes (Compare's Working tree) while it has any, on every
 * branch; else a branch on Compare's Files changed, against the primary branch, and the primary branch on History, its
 * Compare on the Working tree until a branch is chosen. Only the opening: changes that come or go while the panel shows
 * never move it.
 */
function repositoryPanelOpening(input: { onPrimary: boolean; uncommitted: boolean }): { view: RepositoryView; tab: RepositoryCompareTab } {
  if (input.uncommitted) return { view: "compare", tab: "worktree" };
  return input.onPrimary ? { view: "history", tab: "worktree" } : { view: "compare", tab: "files" };
}

const NO_FILES: readonly never[] = [];
/** An answer the page waits a minute for: the server gives one within half of that. Then it is taken as lost, and the
 * operation, if there is one, shows by itself. */
const withinAMinute = <T,>(answer: Promise<T>): Promise<T> =>
  Promise.race([answer, new Promise<never>((_, lost) => setTimeout(() => lost(new Error("The server did not answer")), 60_000))]);
/** A file's diff the editor shows: each side text, or absent. */
const isTextFileDiff = (diff: { original: { kind: string }; modified: { kind: string } }) =>
  (diff.original.kind === "text" || diff.original.kind === "missing") && (diff.modified.kind === "text" || diff.modified.kind === "missing");

function PanelLoading() {
  return (
    <div className="flex flex-1 items-center justify-center p-6 text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
    </div>
  );
}

/**
 * The Git page and the chat's Synced changes panel. `readOnly` for an
 * archived branch (the archive plan, 4.1): its changes and history are read
 * from its archive record, and nothing commits, pushes or pulls until it is
 * unarchived.
 *
 * Two views: Compare, where a branch opens, the branch against the
 * project's primary branch with its working tree's uncommitted changes and
 * the commit form as Compare's third tab; and History, where the primary
 * branch opens. Either opens on Compare's Working tree while the working
 * tree has uncommitted changes (`repositoryPanelOpening`). One toolbar
 * (repository-toolbar.tsx) chooses the view and Compare's branch and tab,
 * and holds the remote, Pull, Push and Refresh; beside a chat (`panelHead`,
 * the panel's head) the view and the branch stand in the head instead.
 */
export function RepositoryDiffPanel(props: {
  projectId: string;
  branchName: string;
  readOnly?: boolean;
  panelHead?: PanelHeadSlots | null;
}) {
  const sessionId = routeWorkspaceSessionId();
  // Which branch is primary and whether the working tree has changes decide where the panel opens: it waits for the
  // branch list (the sidebar's) and the header's read of the changes (its Git button's), both usually read already. A
  // read of the changes that fails opens it as if there were none.
  const branches = useProjectBranchList(props.projectId);
  const changes = useBranchRepositoryState(props.projectId, props.branchName);
  if (branches.isPending || changes?.isLoading) return <PanelLoading />;
  const primaryBranch = (branches.data?.status === 200 ? primaryBranchOf(branches.data.payload) : undefined) ?? null;
  return (
    <OwnerRepositoryDiffPanel
      key={repositoryDiffPanelScopeKey(props.projectId, props.branchName, sessionId)}
      {...props}
      sessionId={sessionId}
      primaryBranch={primaryBranch}
      uncommitted={(changes?.filesChanged ?? 0) > 0}
    />
  );
}

const ARCHIVED_NOTE = "This branch is archived: its changes are read-only. Unarchive it to commit, push or pull.";

function OwnerRepositoryDiffPanel({
  projectId,
  branchName,
  sessionId,
  readOnly = false,
  primaryBranch,
  uncommitted,
  panelHead,
}: {
  projectId: string;
  branchName: string;
  sessionId?: string;
  readOnly?: boolean;
  primaryBranch: string | null;
  uncommitted: boolean;
  panelHead?: PanelHeadSlots | null;
}) {
  const api = useMemo(() => workspaceApiForSession(sessionId), [sessionId]);
  const source = useMemo<RepositorySource>(() => ({ kind: "owner", api, projectId, branchName, sessionId }), [api, projectId, branchName, sessionId]);
  return (
    <RepositoryDiffPanelContent
      source={source}
      readOnly={readOnly}
      readOnlyNote={readOnly ? ARCHIVED_NOTE : null}
      primaryBranch={primaryBranch}
      uncommitted={uncommitted}
      panelHead={panelHead}
    />
  );
}

/**
 * The Git view of a session shared with a team, for a member of the team: the same
 * panel, read-only, over the session's current branch as the team reads it (`RepositorySource` `team`): Compare
 * against the project's primary branch, History, a commit and the Working tree. No commit form, Push, Pull or
 * operations; the remote line is the branch's stored state. The reader's facts are read again while it shows.
 */
export function TeamRepositoryDiffPanel({
  team,
  sessionId,
  panelHead,
}: {
  team: string;
  sessionId: string;
  panelHead?: PanelHeadSlots | null;
}) {
  const factsQuery = useTeamRepositoryFacts(team, sessionId);
  const facts = factsQuery.data;
  // Whether the working tree has changes decides where the panel opens, as the owner's: it waits for the reader's read of
  // them (the strip's Git badge's, usually read already). A read that fails opens it as if there were none.
  const changes = useQuery({ ...teamRepositoryStateRead(team, sessionId, facts?.branchName ?? ""), enabled: facts !== undefined });
  if (!facts) {
    if (!factsQuery.error) return <PanelLoading />;
    return (
      <div role="alert" className="flex flex-1 items-center justify-center px-6 text-center text-sm text-destructive">
        {apiErrorMessage(factsQuery.error, "Could not read this chat's branch")}
      </div>
    );
  }
  if (changes.isPending) return <PanelLoading />;
  // Another branch (the session moved), or another primary branch, opens the panel anew, as another branch does.
  return (
    <TeamRepositoryDiffContent
      key={JSON.stringify([facts.branchName, facts.primaryBranch])}
      team={team}
      sessionId={sessionId}
      facts={facts}
      uncommitted={(changes.data?.filesChanged ?? 0) > 0}
      panelHead={panelHead}
    />
  );
}

function TeamRepositoryDiffContent({
  team,
  sessionId,
  facts,
  uncommitted,
  panelHead,
}: {
  team: string;
  sessionId: string;
  facts: TeamRepositoryFacts;
  uncommitted: boolean;
  panelHead?: PanelHeadSlots | null;
}) {
  const { branchName, primaryBranch } = facts;
  const source = useMemo<RepositorySource>(() => ({ kind: "team", team, sessionId, branchName, primaryBranch }), [team, sessionId, branchName, primaryBranch]);
  return (
    <RepositoryDiffPanelContent
      source={source}
      readOnly
      readOnlyNote={facts.readOnlyReason}
      primaryBranch={primaryBranch}
      uncommitted={uncommitted}
      branchState={facts.state}
      panelHead={panelHead}
    />
  );
}

function RepositoryDiffPanelContent({
  source,
  readOnly,
  readOnlyNote,
  primaryBranch,
  uncommitted,
  branchState = null,
  panelHead,
}: {
  source: RepositorySource;
  /** Nothing commits, pushes or pulls: an archived branch, or a team's read of a shared session's branch. */
  readOnly: boolean;
  /** Why, in the Working tree's place for the commit form. */
  readOnlyNote: string | null;
  primaryBranch: string | null;
  /** Whether the working tree had uncommitted changes when the panel opened: it opens on them (`repositoryPanelOpening`). */
  uncommitted: boolean;
  /** A team's reader's stored state of the branch (the owner's comes from the project's branch list). */
  branchState?: BranchState | null;
  /** The head of the panel beside a chat, where the toolbar puts the view and the branch it compares with (null until
   * it is laid out); none on the Git page. */
  panelHead?: PanelHeadSlots | null;
}) {
  // The owner's project: its commit, push and pull, which a team's reader never reads or starts.
  const owner = source.kind === "owner" ? source : null;
  const { branchName } = source;
  const projectId = owner?.projectId ?? "";
  const sessionId = owner?.sessionId;
  const api = owner?.api ?? globalApi;
  const reads = repositoryReads(source);
  const scopeKey = repositorySourceKey(source);
  // A wide panel shows a commit beside the list it was opened from.
  const [panelRef, panelWidth] = useElementWidth<HTMLDivElement>();
  const commitBeside = panelWidth >= COMMIT_BESIDE_WIDTH;
  // The primary branch opens on its history and another branch compares with the primary branch (with nothing chosen
  // when the project has none to compare with), unless the working tree has changes (`repositoryPanelOpening`).
  const onPrimary = branchName === primaryBranch;
  const opening = repositoryPanelOpening({ onPrimary, uncommitted });
  const [activeView, setActiveView] = useState<RepositoryView>(opening.view);
  // The commit each committed-history view shows instead of its list.
  const [openCommits, setOpenCommits] = useState<{ history?: string; compare?: string }>({});
  // Whether an open commit's header shows its whole message: kept while other commits open (the arrow keys of a list
  // beside it, a parent), folded again when the panel opens anew.
  const [commitMessageOpen, setCommitMessageOpen] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(100);
  const [compareBase, setCompareBase] = useState<string | null>(onPrimary ? null : primaryBranch);
  // The primary branch compares with nothing until a branch is chosen: its working tree first.
  const [compareTab, setCompareTab] = useState<RepositoryCompareTab>(opening.tab);
  // Where each list was scrolled to when a commit opened from it.
  const historyScroll = useRef(0);
  const compareScroll = useRef(0);
  const [message, setMessage] = useState("");
  const [push, setPush] = useState(false);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [limitedPreviewSnapshotKey, setLimitedPreviewSnapshotKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // The commit, push or pull that this page saw fail last.
  const [failedId, setFailedId] = useState<string | null>(null);
  const [acknowledgedDiffKey, setAcknowledgedDiffKey] = useState<string | null>(null);
  const { ofWorker } = useWorkspaceRemediations();
  // The remote line reads the branch's stored state, as the header over the page does;
  // Push still reads the remote's head live. A team's reader has it from its facts (`branchState`), never the
  // project's branch list.
  const branchRow = useBranchRowState(owner?.projectId, branchName, owner ? undefined : { enabled: false, listed: branchState });

  const stateQuery = useQuery({ ...reads.state(), refetchInterval: repeatRead(30_000) });
  const diffQuery = useQuery({ ...reads.diff(), refetchInterval: repeatRead(10_000) });
  // History is keyed by the branch's stored head and its remote's (useBranchHeads): a commit on the branch from anywhere
  // (an agent, a shell, another worker) or a push of it reads History again within seconds, as the rest of the panel
  // follows the branch, and a head elsewhere in the project moving reads nothing.
  const heads = useBranchHeads(source);
  const ownHeads = heads.of(branchName);
  const historyQuery = useQuery({
    ...reads.history(historyLimit, ownHeads),
    enabled: activeView === "history" && heads.settled,
    staleTime: 30_000,
    // Show more, a commit and a push keep the commits shown while the list is read again.
    placeholderData: keepPreviousData,
  });
  const compareFetching = useIsFetching({ queryKey: reads.compareKey }) > 0;
  // The branches to compare with and the comparison: the toolbar counts with them and Compare shows them.
  const comparison = useRepositoryComparison(source, compareBase, activeView === "compare");
  // Commit and push run as server-owned operations; the page renders the
  // branch's operations from the server and polls quickly while any is active.
  const gitOperationsQueryKey = repositoryGitOperationsQueryKey(projectId, branchName, sessionId);
  /** The commit, push or pull request that waits for its answer. */
  const inFlight = useRef<string | null>(null);
  const gitOperationsQuery = api.getProjectBranchRepositoryGitOperations.useQuery({
    queryKey: gitOperationsQueryKey,
    queryData: { params: { projectId, branchName } },
    enabled: owner !== null && !readOnly,
    refetchInterval: (query) =>
      inFlight.current ? REPOSITORY_GIT_OPERATIONS_ACTIVE_POLL_MS : repeatRead(repositoryGitOperationsPollInterval(query.state.data?.status === 200 ? query.state.data.payload : undefined))(query),
  });
  const startGitOperation = api.startProjectBranchRepositoryGitOperation.useMutation();
  // The request whose operation the server hasn't shown yet: a retry sends it again.
  const gitRequest = useRef<{ key: string; request: ReturnType<typeof buildRepositoryGitOperationRequest> } | null>(null);
  // Local overlay only until the server acknowledges the request.
  const [requestSent, setRequestSent] = useState<"commit" | "push" | "pull" | null>(null);
  const gitState = gitOperationsQuery.data?.status === 200 ? gitOperationsQuery.data.payload : undefined;
  const gitOperations = gitState?.operations ?? [];
  const gitBusy = requestSent === "commit" || requestSent === "push" || gitOperations.length > 0;
  const gitSettledKey = repositoryGitOperationsSettledKey(gitState);
  /** The request has its answer, or its outcome shows although the answer got lost: nothing waits for it. */
  const answered = useCallback((requestId: string | undefined) => {
    if (!requestId || inFlight.current !== requestId) return;
    inFlight.current = null;
    setRequestSent(null);
  }, []);
  // How a commit, push or pull that this page started, or saw under way, ended: done in a toast, or why not over the
  // buttons, in place of what was said when its answer got lost.
  const onEnd = useCallback(
    (operation: Pick<RepositoryGitOperation, "id" | "status" | "message"> & { requestId?: string }) => {
      setActionError(null);
      answered(operation.requestId);
      if (operation.status === "succeeded") toast(operation.message);
      else if (operation.status === "failed") setFailedId(operation.id);
    },
    [answered],
  );
  const watchGitOutcome = useRepositoryGitOperationOutcome(
    gitState,
    useCallback(
      (operation: RepositoryGitOperation) => {
        // A commit that was refused keeps its message for the next try.
        if (operation.commit?.status === "succeeded") setMessage((text) => (text.trim() === operation.input.commitMessage ? "" : text));
        onEnd(operation);
      },
      [onEnd],
    ),
  );
  const lastGitSettled = useRef<string | null>(null);
  useEffect(() => {
    if (gitSettledKey === null) return;
    const previous = lastGitSettled.current;
    lastGitSettled.current = gitSettledKey;
    // The first observation after load is already reflected in fresh reads.
    if (previous === null || previous === gitSettledKey) return;
    void refreshRepositoryGitQueries((input) => queryClient.invalidateQueries(input), projectId, branchName);
  }, [gitSettledKey, projectId, branchName]);
  useEffect(() => {
    // Once the server shows the request's operation, its identity is settled, and that its answer got lost is no news.
    const pending = gitRequest.current;
    if (!pending || !gitState) return;
    const known = [...gitState.operations, ...(gitState.latest ? [gitState.latest] : [])];
    if (!known.some(({ requestId }) => requestId === pending.request.body.requestId)) return;
    gitRequest.current = null;
    setActionError(null);
  }, [gitState]);
  const pullQueryKey = ["getProjectBranchRepositoryPull", projectId, branchName, sessionId];
  const pullQuery = api.getProjectBranchRepositoryPull.useQuery({
    queryKey: pullQueryKey,
    queryData: { params: { projectId, branchName } },
    enabled: owner !== null && !readOnly,
    refetchInterval: 2_000,
  });
  const pullMutation = api.pullProjectBranchRepositoryHead.useMutation();
  const pullRequest = useRef<ReturnType<typeof buildRepositoryPullRequest> | null>(null);
  const pullState = pullQuery.data?.status === 200 ? pullQuery.data.payload : undefined;
  const pullOperation = pullState?.operation;
  const pullPending = requestSent === "pull" || repositoryPullIsPending(pullOperation);
  // The worker a pull runs on, where the server can't pull by itself yet: being repaired, it takes none until that is done.
  const pullWorker = pullState?.target.workerLabel ?? null;
  const repair = ofWorker(pullWorker);
  const pullBlockedReason = repair
    ? `${repair.needsUser ? `The repair of worker ${pullWorker}, where this would run, needs you` : `Worker ${pullWorker}, where this would run, is being repaired`}: you can pull there again once that is done.`
    : null;
  const watchPullOutcome = useRepositoryPullOutcome(pullOperation, onEnd);
  useEffect(() => {
    // Its request is settled: the next Pull is another one, and that its answer got lost is no news.
    if (!pullOperation?.requestId || pullOperation.requestId !== pullRequest.current?.body.requestId) return;
    pullRequest.current = null;
    setActionError(null);
  }, [pullOperation]);
  const lastPullRefresh = useRef<string | null>(null);
  useEffect(() => {
    if (!pullOperation || !["succeeded", "failed", "unknown"].includes(pullOperation.status)) return;
    const revision = `${pullOperation.id}:${pullOperation.status}`;
    if (lastPullRefresh.current === revision) return;
    lastPullRefresh.current = revision;
    void refreshRepositoryGitQueries((input) => queryClient.invalidateQueries(input), projectId, branchName);
  }, [pullOperation, projectId, branchName]);

  const state = stateQuery.data;
  const diff = diffQuery.data;
  const history = historyQuery.data;
  const firstFile = firstChangedFile(state?.files ?? NO_FILES);
  const selectedFile = state?.files.find(({ path }) => path === selectedFilePath) ?? firstFile;
  // A binary file and a repository inside the checkout have no diff to read.
  const selectedHasDiff = Boolean(selectedFile && !selectedFile.binary && !selectedFile.nested);
  // What a commit would hold: a repository inside the checkout is listed, and left out of it.
  const committable = !state ? 0 : state.filesTruncated ? state.filesChanged : state.files.filter((file) => !file.nested).length;
  const fileDiffQuery = useQuery({
    ...reads.fileDiff({
      path: selectedFile?.path,
      branchId: state?.branchId,
      mirrorHead: state?.mirrorHead,
      workspaceHead: state?.workspaceHead,
      treeHash: state?.treeHash,
    }),
    enabled: Boolean(state && selectedHasDiff),
    staleTime: Infinity,
    gcTime: 30_000,
    // The file on screen stays while the next one loads (its row shimmers, a bar runs over it).
    placeholderData: keepPreviousData,
  });
  const fileDiff = fileDiffQuery.data;
  const queryError =
    (stateQuery.error ? apiErrorMessage(stateQuery.error, "Could not read the synced repository state") : null) ??
    (diffQuery.error ? apiErrorMessage(diffQuery.error, "Could not load the synced diff") : null);
  const fileDiffError = fileDiffQuery.error
    ? apiErrorMessage(fileDiffQuery.error, `Could not load the synced diff for ${selectedFile?.path ?? "this file"}`)
    : null;
  const historyError = historyQuery.error ? apiErrorMessage(historyQuery.error, "Could not load the commit history") : null;
  const gitUnavailableReason =
    (gitOperationsQuery.error
      ? apiErrorMessage(gitOperationsQuery.error, "Could not check commit and push availability. Refresh or reconnect.")
      : null) ?? (!gitState ? "Checking commit and push availability…" : gitState.unavailableReason);
  const pushUnavailableReason = gitUnavailableReason ?? gitState?.pushUnavailableReason ?? null;
  // The last pull was cut short with its files here and the branch behind: they are listed as uncommitted, and another
  // pull finishes it.
  const pullUnfinished = Boolean(pullOperation?.unfinished && state?.filesChanged && state.workspaceHead === pullOperation.unfinished);
  const pullDisabledReason =
    pullBlockedReason ??
    (pullQuery.error ? apiErrorMessage(pullQuery.error, "Could not check pull availability. Refresh or reconnect.") : null) ??
    (!pullState ? "Checking pull availability…" : pullState.unavailableReason) ??
    (gitBusy ? "Wait for the current commit or push to finish." : null) ??
    (committable > 0 && !pullUnfinished ? "Commit your changes before pulling." : null);
  const loading = !state || !diff;
  const filePreviewIsCurrent = Boolean(
    !selectedFile ||
    !selectedHasDiff ||
    (state &&
      fileDiff &&
      fileDiff.path === selectedFile.path &&
      fileDiff.branchId === state.branchId &&
      fileDiff.mirrorHead === state.mirrorHead &&
      fileDiff.workspaceHead === state.workspaceHead &&
      fileDiff.treeHash === state.treeHash),
  );
  const selectedFilePreviewUnavailable = Boolean(
    selectedHasDiff &&
    fileDiff &&
    filePreviewIsCurrent &&
    !(
      (fileDiff.original.kind === "text" || fileDiff.original.kind === "missing") &&
      (fileDiff.modified.kind === "text" || fileDiff.modified.kind === "missing")
    ),
  );
  /** The chosen file's diff still loads; meanwhile the last one shown stays, if it is text. */
  const fileDiffLoading = Boolean(selectedHasDiff && !fileDiffError && !filePreviewIsCurrent && (fileDiffQuery.isFetching || !fileDiff));
  const shownFileDiff = fileDiff && isTextFileDiff(fileDiff) ? fileDiff : null;
  // The files listed are what a commit holds, whatever changed since they were read (an agent at work).
  const currentSnapshotKey = state ? repositoryDiffSnapshotKey(scopeKey, branchName, state) : null;
  useEffect(() => {
    if (selectedFilePreviewUnavailable && currentSnapshotKey) setLimitedPreviewSnapshotKey(currentSnapshotKey);
  }, [currentSnapshotKey, selectedFilePreviewUnavailable]);
  const snapshotHasDiscoveredLimitedPreview = Boolean(
    currentSnapshotKey && (limitedPreviewSnapshotKey === currentSnapshotKey || selectedFilePreviewUnavailable),
  );
  const reviewLimitReasons = [
    diff?.truncated ? `the repository-wide raw diff exceeds ${Math.round(diff.maxBytes / 1024)} KB` : null,
    state?.filesTruncated ? `the file list is limited to the first ${state.files.length} of ${state.filesChanged} files` : null,
    state?.files.some(({ binary }) => binary) ? "one or more changed files are binary" : null,
    snapshotHasDiscoveredLimitedPreview
      ? selectedFilePreviewUnavailable && selectedFile
        ? `${selectedFile.path} cannot be shown completely in the diff`
        : "one or more inspected files cannot be shown completely in the diff"
      : null,
  ].filter((value): value is string => Boolean(value));
  const reviewAcknowledgementRequired = reviewLimitReasons.length > 0;
  const reviewAcknowledgementKey = reviewAcknowledgementRequired ? currentSnapshotKey : null;
  const reviewAcknowledged = Boolean(reviewAcknowledgementKey && acknowledgedDiffKey === reviewAcknowledgementKey);
  const pendingReviewAcknowledgement = reviewAcknowledgementRequired && !reviewAcknowledged;
  const canCommit = isRepositoryCommitReady({
    hasSnapshot: Boolean(state && diff),
    previewIsCurrent: filePreviewIsCurrent,
    filesChanged: committable,
    hasMessage: Boolean(message.trim()),
    mutationPending: gitBusy || pullPending || pullUnfinished,
    operationsUnavailable: Boolean(gitUnavailableReason),
    queryError: Boolean(queryError || fileDiffError),
    reviewAcknowledgementRequired,
    reviewAcknowledged,
  });
  // What a cut-short pull left is finished by a pull, not committed: the remote has it already.
  const commitFormDisabled = committable === 0 || gitBusy || pullPending || pullUnfinished;
  const pushDisabled =
    !state ||
    !state.remote.connectionId ||
    Boolean(queryError) ||
    gitBusy ||
    pullPending ||
    Boolean(pushUnavailableReason);
  // Why Push is unavailable, in its tooltip and a tap on it (UnavailableReason).
  const pushDisabledReason = !pushDisabled
    ? null
    : (pushUnavailableReason ??
      queryError ??
      (!state
        ? "Reading the branch's changes…"
        : !state.remote.connectionId
          ? "This project has no remote; add one in the project's settings before pushing."
          : gitBusy
            ? "Wait for the current commit or push to finish."
            : pullPending
              ? "Wait for the pull to finish."
              : null));
  const pushRetryAvailable = !gitBusy && repositoryGitOperationPushRetryAvailable(gitState?.latest, state);

  const refresh = async () => {
    clearFailure();
    // How the branch stands against its remote is the server's stored state: somebody else may have pushed since.
    if (owner !== null && !readOnly) refreshBranchStateNow(projectId, branchName);
    await Promise.all([
      stateQuery.refetch(),
      diffQuery.refetch(),
      // An archived branch has no commit, push or pull to check.
      ...(readOnly ? [] : [pullQuery.refetch(), gitOperationsQuery.refetch()]),
      heads.refetch(),
      ...(activeView === "history" ? [historyQuery.refetch()] : []),
      ...(activeView === "compare" ? [queryClient.invalidateQueries({ queryKey: reads.compareKey })] : []),
      ...(selectedHasDiff ? [fileDiffQuery.refetch()] : []),
    ]);
  };
  const historyFetching = (activeView === "history" && historyQuery.isFetching) || (activeView === "compare" && compareFetching);
  /** Opens a view; the open view again, or `list`, shows its list instead of a commit. */
  const showView = (view: RepositoryView, list = false) => {
    if (list || view === activeView) setOpenCommits((open) => ({ ...open, [view]: undefined }));
    setActiveView(view);
  };
  /** The uncommitted changes: Compare's Working tree, instead of a commit opened from Compare. */
  const showWorkingTree = () => {
    setOpenCommits((open) => ({ ...open, compare: undefined }));
    setCompareTab("worktree");
    setActiveView("compare");
  };
  // Commit… under Files changed: Working tree, beside the changes it commits, with the focus in its message.
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const [focusMessage, setFocusMessage] = useState(false);
  const startCommit = () => {
    showWorkingTree();
    setFocusMessage(true);
  };
  useEffect(() => {
    if (!focusMessage || activeView !== "compare" || compareTab !== "worktree") return;
    // Not scrolled to: a focus that scrolls moves the chat beside the panel (revealInList).
    messageRef.current?.focus({ preventScroll: true });
    setFocusMessage(false);
  }, [focusMessage, activeView, compareTab]);
  /** One of Compare's tabs. Beside a wide panel's comparison, an open commit shows while its Commits are listed; a
   * narrow panel's commit stands in the place of the comparison and its tabs, until its back button closes it. */
  const showCompareTab = (tab: RepositoryCompareTab) => setCompareTab(tab);
  /** Another branch to compare with: its comparison, not the working tree, from the top. */
  const changeCompareBase = (base: string) => {
    compareScroll.current = 0;
    setCompareBase(base);
    setOpenCommits((open) => ({ ...open, compare: undefined }));
    setCompareTab((tab) => (tab === "worktree" ? "files" : tab));
  };
  const openCommit = (view: RepositoryView) => (hash: string) => setOpenCommits((open) => ({ ...open, [view]: hash }));

  /** Forgets why the last try failed: it is tried again, or read anew. */
  const clearFailure = () => {
    setActionError(null);
    setFailedId(null);
  };
  /** Why the last commit, push or pull failed. Not once another one ended after it, also in another tab ("Pull first"). */
  const failure =
    actionError ??
    (failedId && gitState?.latest?.id === failedId && !(pullOperation?.status === "succeeded" && pullOperation.createdAt > gitState.latest.createdAt)
      ? gitState.latest.message
      : failedId && pullOperation?.id === failedId
        ? `Pull failed: ${pullOperation.message}`
        : null);
  /** Why the server took no commit, push or pull: over the buttons until the next try, or for a moment in a toast where
   * it only has to wait for another one. */
  const notTaken = (what: "commit" | "push" | "pull", error: unknown) => {
    const unconfirmed = `The server did not confirm the ${what}. Try again; it is not done twice.`;
    const reason = apiAnswered(error) ? apiErrorMessage(error, unconfirmed) : unconfirmed;
    if (apiErrorCode(error) === "operation_in_progress") toast.info(reason);
    else setActionError(reason);
  };

  /** Hands one commit or push to the server, which carries it out: it is done when the server answers, or still under
   * way after a while. Its progress and outcome come from the operation read model, in this tab and any other, also when
   * the answer gets lost. */
  const submitGitOperation = async (
    kind: "commit" | "push",
    build: (requestId: string) => ReturnType<typeof buildRepositoryGitOperationRequest>,
  ) => {
    if (inFlight.current) return;
    // Retain this exact identity after an uncertain HTTP response; never
    // create a second operation merely because the first response was lost.
    const candidate = build(crypto.randomUUID());
    const key = repositoryGitOperationIntentKey(candidate);
    if (gitRequest.current?.key !== key) gitRequest.current = { key, request: candidate };
    const { request } = gitRequest.current;
    inFlight.current = request.body.requestId;
    clearFailure();
    setRequestSent(kind);
    watchGitOutcome(request.body.requestId);
    try {
      const { operation } = (await withinAMinute(startGitOperation.mutateAsync(request))).payload;
      // The same commit or push from another tab is under way: this one is that one.
      if (operation.requestId !== request.body.requestId) watchGitOutcome(operation.requestId);
      queryClient.setQueryData(gitOperationsQueryKey, (previous: { status: number; payload: RepositoryGitOperationsState } | undefined) =>
        previous?.status === 200 ? { ...previous, payload: withRepositoryGitOperation(previous.payload, operation) } : previous,
      );
      gitRequest.current = null;
    } catch (error) {
      // The page showed its operation meanwhile: the answer only got lost.
      if (gitRequest.current?.request !== request) return;
      // A definitive refusal admitted no operation; allow corrected inputs.
      if (isErrorResponse(error) && [400, 401, 403, 404, 409, 422].includes(error.status)) gitRequest.current = null;
      notTaken(kind, error);
      await gitOperationsQuery.refetch();
    } finally {
      answered(request.body.requestId);
    }
  };

  const commit = async () => {
    if (!state || !gitState || !canCommit) return;
    const target = gitState.target;
    await submitGitOperation("commit", (requestId) =>
      buildRepositoryGitOperationRequest({ kind: "commit", requestId, target, state, message, push }),
    );
  };

  const retryPush = async () => {
    if (!gitState || gitBusy || pullPending) return;
    clearFailure();
    const refreshed = await stateQuery.refetch();
    if (refreshed.error) {
      setActionError(apiErrorMessage(refreshed.error, "Could not refresh the server-synced repository state before retrying the push"));
      return;
    }
    const freshState = refreshed.data;
    if (!freshState || !repositoryGitOperationPushRetryAvailable(gitState.latest, freshState)) {
      setActionError("The branch, commit, or connected remote changed. Review the current state before pushing.");
      return;
    }
    const target = gitState.target;
    await submitGitOperation("push", (requestId) =>
      buildRepositoryGitOperationRequest({ kind: "push", requestId, target, state: freshState }),
    );
  };

  const pull = async () => {
    if (!pullState || pullDisabledReason || pullPending || inFlight.current) return;
    clearFailure();
    // Retain this exact identity after an uncertain HTTP response; never create
    // a second operation merely because the first response was lost.
    const request = (pullRequest.current ??= buildRepositoryPullRequest(pullState.target, crypto.randomUUID()));
    inFlight.current = request.body.requestId;
    setRequestSent("pull");
    watchPullOutcome(request.body.requestId);
    try {
      const { operation } = (await withinAMinute(pullMutation.mutateAsync(request))).payload;
      // A pull that another tab started: this one is that one.
      if (operation.requestId && operation.requestId !== request.body.requestId) watchPullOutcome(operation.requestId);
      queryClient.setQueryData(pullQueryKey, { status: 200, payload: { ...pullState, operation } });
      pullRequest.current = null;
    } catch (error) {
      // The page showed its operation meanwhile: the answer only got lost.
      if (pullRequest.current !== request) return;
      // A definitive refusal admitted no new operation; allow corrected inputs.
      if (isErrorResponse(error) && [400, 401, 403, 404, 409, 422].includes(error.status)) pullRequest.current = null;
      notTaken("pull", error);
      await pullQuery.refetch();
    } finally {
      answered(request.body.requestId);
    }
  };

  const pushHead = async () => {
    if (!state || !gitState || pushDisabled) return;
    const target = gitState.target;
    await submitGitOperation("push", (requestId) => buildRepositoryGitOperationRequest({ kind: "push", requestId, target, state }));
  };

  // The uncommitted changes: Compare's Working tree. Its commit form is the panel's bottom bar under it.
  const textDiffView = (shownDiff: NonNullable<typeof fileDiff>) => (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <div className="flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border bg-muted/30 px-3 py-2 font-mono text-xs text-foreground">
        <span className="min-w-0 basis-full [overflow-wrap:anywhere] @min-[640px]:flex-1 @min-[640px]:basis-auto @min-[640px]:truncate" title={shownDiff.path}>
          {shownDiff.path}
        </span>
        <span className="shrink-0 text-[10px] text-muted-foreground">
          {shownDiff.original.kind === "missing" ? "missing" : `${shownDiff.original.objectType} ${shownDiff.original.mode}`}
          {" → "}
          {shownDiff.modified.kind === "missing" ? "missing" : `${shownDiff.modified.objectType} ${shownDiff.modified.mode}`}
        </span>
        <RepositoryDiffModeToggle />
      </div>
      <RepositoryFileDiff
        path={shownDiff.path}
        original={repositoryDiffText(shownDiff.original)}
        modified={repositoryDiffText(shownDiff.modified)}
        snapshotKey={repositoryDiffSnapshotKey(scopeKey, branchName, shownDiff)}
        className="min-h-0 flex-1"
      />
    </div>
  );
  const workingTreeView = (
    <RepositoryChangedFiles
      files={state?.files ?? []}
      filesChanged={state?.filesChanged ?? 0}
      truncated={state?.filesTruncated ?? false}
      selectedPath={selectedFile?.path ?? null}
      loadingPath={fileDiffLoading ? (selectedFile?.path ?? null) : null}
      shownPath={fileDiffLoading ? (shownFileDiff?.path ?? null) : null}
      onSelect={setSelectedFilePath}
    >
      <div className="min-h-0 flex-1">
        {queryError ? (
          <div role="alert" className="flex h-full items-center justify-center px-6 text-center text-sm text-destructive">
            {queryError}
          </div>
        ) : loading ? (
          <div role="status" className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading diff…
          </div>
        ) : !selectedFile ? (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
            No server-synced changes to display.
          </div>
        ) : selectedFile.nested ? (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
            {selectedFile.path} is a Git repository of its own. It isn't part of this branch's commits.
          </div>
        ) : selectedFile.binary ? (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
            {selectedFile.path} is binary and cannot be shown as a diff.
          </div>
        ) : fileDiffError ? (
          <div role="alert" className="flex h-full items-center justify-center px-6 text-center text-sm text-destructive">
            {fileDiffError}
          </div>
        ) : fileDiffLoading || (fileDiff && filePreviewIsCurrent && isTextFileDiff(fileDiff)) ? (
          // The chosen file's diff, or while it loads the one on screen before it (the first one: nothing), a bar along
          // its top until the chosen one shows. One editor throughout, which takes the next file in.
          <div className="relative h-full min-h-0 min-w-0" aria-busy={fileDiffLoading || undefined}>
            {shownFileDiff ? textDiffView(shownFileDiff) : null}
            {fileDiffLoading && (
              <span role="status" className="sr-only">
                Loading {selectedFile.path}…
              </span>
            )}
            <LoadingBar active={fileDiffLoading} label={`Loading ${selectedFile.path}`} />
          </div>
        ) : fileDiff && !filePreviewIsCurrent ? (
          <div
            role="status"
            className="flex h-full items-center justify-center px-6 text-center text-sm text-amber-700 dark:text-amber-300"
          >
            {owner
              ? "The synced state changed while this file was loading. Refresh before committing."
              : "The synced state changed while this file was loading. Refresh to see it."}
          </div>
        ) : fileDiff ? (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
            {fileDiff.original.kind === "oversized" || fileDiff.modified.kind === "oversized"
              ? `${fileDiff.path} is too large to show as a diff (${Math.round(fileDiff.maxBytesPerSide / 1024)} KB per-side limit).`
              : fileDiff.original.kind === "binary" || fileDiff.modified.kind === "binary"
                ? `${fileDiff.path} is binary and cannot be shown as a diff.`
                : `${fileDiff.path} uses a Git object type that cannot be shown as a diff.`}
          </div>
        ) : (
          <div className="relative h-full">
            <span role="status" className="sr-only">
              Loading {selectedFile.path}…
            </span>
            <LoadingBar active label={`Loading ${selectedFile.path}`} />
          </div>
        )}
      </div>
      {reviewAcknowledgementRequired && !readOnly ? (
        <div
          id="repository-limited-preview-reason"
          className="flex shrink-0 items-center gap-2 border-t border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
        >
          <FileWarning className="size-3.5 shrink-0" aria-hidden="true" />
          Some changes cannot be fully previewed: {reviewLimitReasons.join("; ")}. Acknowledge this before committing.
        </div>
      ) : null}
    </RepositoryChangedFiles>
  );

  /** Over the bottom bar, whatever runs or needs a word: a commit or push under way (or unknown), a pull whose outcome is
   * unknown, why the last commit, push or pull failed. None where the branch is read-only. */
  const notes = readOnly ? null : (
    <>
      <RepositoryGitOperationNotes operations={gitOperations} latest={gitState?.latest ?? null} />
      <RepositoryPullStatus operation={pullOperation} unfinished={pullUnfinished && !failure} />
      {failure ? (
        <p role="alert" className="text-xs text-destructive [overflow-wrap:anywhere]">
          {failure}
        </p>
      ) : null}
    </>
  );
  const stale = Boolean(state?.stale);
  // Why commit and push are unavailable, once the server said (not while it is asked, nor beside the same words over the diff).
  const commitUnavailableReason = !queryError && (gitState || gitOperationsQuery.error) ? gitUnavailableReason : null;

  const commitForm = readOnly ? (
    <p className="shrink-0 border-t border-border bg-background px-3 py-2 text-xs text-muted-foreground">{readOnlyNote}</p>
  ) : (
    <div className="shrink-0 space-y-2 border-t border-border bg-background p-3 @min-[640px]:max-h-[45dvh] @min-[640px]:overflow-y-auto @min-[640px]:overscroll-contain">
      {notes}
      {commitUnavailableReason ? (
        <p role="status" className="text-xs text-muted-foreground">
          {commitUnavailableReason}
        </p>
      ) : null}
      {pushRetryAvailable ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void retryPush()}
          disabled={pushDisabled}
          title="Refresh remote state and push this exact commit again as a new push"
        >
          <Upload className="size-4" />
          Retry push
        </Button>
      ) : null}
      {reviewAcknowledgementRequired ? (
        <label className="flex min-w-0 cursor-pointer items-start gap-2 text-xs text-amber-700 dark:text-amber-300">
          <Checkbox
            checked={reviewAcknowledged}
            onCheckedChange={(checked) => setAcknowledgedDiffKey(checked === true ? reviewAcknowledgementKey : null)}
            disabled={gitBusy}
            aria-describedby="repository-limited-preview-reason"
          />
          <span>I understand that this commit may include changes not fully shown in the preview.</span>
        </label>
      ) : null}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <Textarea
          ref={messageRef}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Describe your changes…"
          rows={1}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void commit();
            }
          }}
          className="col-span-2 min-h-11 max-h-24 min-w-0 resize-none overflow-y-auto md:min-h-9 @min-[640px]:col-span-1"
          maxLength={1000}
          disabled={commitFormDisabled}
          aria-label="Commit message"
        />
        <Button
          type="button"
          size="sm"
          className="col-start-2 row-start-2 h-11 md:h-8 @min-[640px]:row-start-1"
          onClick={() => void commit()}
          disabled={!canCommit}
          aria-describedby={pendingReviewAcknowledgement ? "repository-limited-preview-reason" : undefined}
          title={pendingReviewAcknowledgement ? "Acknowledge the limited file preview before committing." : undefined}
        >
          {requestSent === "commit" || gitOperations.some(({ phase }) => phase === "committing") ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <GitCommitHorizontal className="size-4" />
          )}
          {push ? "Commit & push" : "Commit"}
        </Button>
        <label className="col-start-1 row-start-2 flex min-h-11 min-w-0 cursor-pointer items-center gap-2 text-xs text-muted-foreground md:min-h-6">
          <Checkbox
            checked={push}
            onCheckedChange={(checked) => setPush(checked === true)}
            disabled={gitBusy}
          />
          <Upload className="size-3.5" />
          <span>Push after commit</span>
        </label>
      </div>
      <p className="flex flex-wrap items-center gap-x-2 text-[11px] leading-4 text-muted-foreground">
        <span>Commits all synced changes. Changes still syncing are not included.</span>
        {stale ? <StaleNote /> : null}
      </p>
    </div>
  );

  // Pull and Push, under the views that list commits.
  const pullAndPush = readOnly ? null : (
    <>
      <RepositoryPullButton
        pending={pullPending}
        uncertain={pullOperation?.status === "unknown"}
        disabledReason={pullDisabledReason}
        onPull={() => void pull()}
      />
      <UnavailableReason reason={pushDisabledReason} explain="Push unavailable">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-11 md:h-8"
          onClick={() => void pushHead()}
          disabled={pushDisabled}
          title={pushDisabledReason ?? "Push the selected project branch to its remote"}
        >
          {requestSent === "push" || gitOperations.some(({ phase }) => phase === "pushing") ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Upload className="size-3.5" />
          )}
          Push
        </Button>
      </UnavailableReason>
    </>
  );

  // The bottom bar: what to do with what the view shows. Under commits (History, Commits) the branch against its remote
  // with Pull and Push; under Files changed Commit…, which takes the message in Working tree; under Working tree its
  // commit form.
  const bottomBar =
    activeView === "history" || compareTab === "commits" ? (
      <RepositoryRemoteBar
        remote={remoteSummaryWords(branchRow, relativeTime) ?? (state ? remoteSummary(state.remote) : null)}
        stale={stale}
        onShowHistory={() => showView("history", true)}
        actions={pullAndPush}
        notes={notes}
      />
    ) : compareTab === "files" ? (
      readOnly ? null : (
        <RepositoryCommitBar uncommitted={state} stale={stale} onCommit={startCommit} notes={notes} />
      )
    ) : (
      commitForm
    );

  const refreshing = stateQuery.isFetching || diffQuery.isFetching || historyFetching;
  // A commit opened from Compare in a narrow panel stands in its list's place, with its header in the tabs' place.
  const compareCommitInPlace = activeView === "compare" && Boolean(openCommits.compare) && !commitBeside;
  // On a phone Back goes from a commit to the list it was opened from.
  const commitInPlace = compareCommitInPlace || (activeView === "history" && Boolean(openCommits.history));
  useBackCloses(commitInPlace, () => setOpenCommits((open) => ({ ...open, [activeView]: undefined })));
  return (
    <div ref={panelRef} className="@container flex h-full min-h-0 min-w-0 flex-col overflow-y-auto overscroll-contain bg-background">
      <RepositoryToolbar
        branchName={branchName}
        view={activeView}
        onViewChange={(view) => showView(view)}
        compare={{
          base: compareBase,
          choices: comparison.branches.choices,
          choicesLoaded: comparison.branches.loaded,
          onBaseChange: changeCompareBase,
          tab: compareTab,
          onTabChange: showCompareTab,
          compared: comparison.compared,
          commitInPlace: compareCommitInPlace,
        }}
        uncommitted={state}
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        head={panelHead}
      />
      {activeView === "history" ? (
        <RepositoryListWithCommit
          side={commitBeside}
          commit={
            openCommits.history ? (
              <RepositoryCommitView
                key={openCommits.history}
                source={source}
                hash={openCommits.history}
                backLabel="History"
                variant={commitBeside ? "pane" : "page"}
                messageOpen={commitMessageOpen}
                onMessageOpenChange={setCommitMessageOpen}
                onBack={() => setOpenCommits((open) => ({ ...open, history: undefined }))}
                onOpenCommit={openCommit("history")}
              />
            ) : null
          }
        >
          <RepositoryHistoryView
            branchName={branchName}
            history={history}
            loading={!history && (historyQuery.isPending || historyQuery.isFetching)}
            error={historyError}
            // A placeholder of fewer commits: Show more's list loading, not a commit's.
            loadingMore={historyQuery.isPlaceholderData && history?.maxCommits !== historyLimit}
            scrollMemory={historyScroll}
            selectedHash={openCommits.history}
            onShowMore={() => setHistoryLimit((limit) => Math.min(1000, (history?.commits.length ?? limit) + 100))}
            onOpenCommit={openCommit("history")}
          />
        </RepositoryListWithCommit>
      ) : (
        <RepositoryListWithCommit
          side={commitBeside}
          commit={
            // Beside the comparison, a commit shows while its Commits are listed.
            openCommits.compare && (!commitBeside || compareTab === "commits") ? (
              <RepositoryCommitView
                key={openCommits.compare}
                source={source}
                hash={openCommits.compare}
                backLabel="Compare"
                variant={commitBeside ? "pane" : "page"}
                messageOpen={commitMessageOpen}
                onMessageOpenChange={setCommitMessageOpen}
                onBack={() => setOpenCommits((open) => ({ ...open, compare: undefined }))}
                onOpenCommit={openCommit("compare")}
              />
            ) : null
          }
        >
          <RepositoryCompareView
            source={source}
            base={compareBase}
            tab={compareTab}
            comparison={comparison}
            workingTree={workingTreeView}
            scrollMemory={compareScroll}
            selectedHash={openCommits.compare}
            onOpenCommit={openCommit("compare")}
          />
        </RepositoryListWithCommit>
      )}
      <div ref={toastsAbove} className="shrink-0">
        {bottomBar}
      </div>
    </div>
  );
}
