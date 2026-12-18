import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@richie-router/react";
import { GitBranch, Loader2, MessageSquarePlus } from "lucide-react";
import { api, queryClient } from "@/api/client";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { lostAnswerReason, operationGoesOn, requestOutcomeUnknown } from "@/api/request-outcome";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { openNewChat, refreshNewChatBranches } from "@/app/chat/new-chat-selection";
import { projectDisplayName } from "@/app/sidebar/project-names";
import { isProjectWorktreeWorkingTreeMode, type ProjectWorktreeWorkingTreeMode } from "../../../shared/project-worktree";
// A typed name follows the server's rule; names r5d suggests keep their own style (../branch-name).
import { BRANCH_NAME_MAX_BYTES, branchNameConflict, branchNameConflictReason, branchNameProblem, unassignedCodePointsProblem } from "@ricsam/r5d-api/branch-names";
import { storageNameRefusal, unassignedCodePointsNote, useBranchNameStorage } from "@/app/branch-name-storage";
import { RemoteBranchSourcePicker, remoteSourcePushLine } from "@/app/branch/RemoteBranchSourcePicker";
import { useRemoteBranchSummary } from "@/app/branch/remote-branches-data";
import { useCreationStep } from "@/app/branch/creation-progress";
import type { Project } from "@/app/branch/use-branch-data";
import { PRODUCT_NAME } from "@/app/product-name";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { ProjectHistoryNotice } from "./ProjectHistoryNotice";
import { repositoryViewQueryKey } from "./SshRemoteSetup";

const WORKING_TREE_STORAGE_KEY = "r5d:new-branch:working-tree";

function readStoredWorkingTree(): ProjectWorktreeWorkingTreeMode {
  try {
    const value = typeof window === "undefined" ? null : window.localStorage.getItem(WORKING_TREE_STORAGE_KEY);
    return value && isProjectWorktreeWorkingTreeMode(value) ? value : "carry";
  } catch {
    return "carry";
  }
}

function storeWorkingTree(value: ProjectWorktreeWorkingTreeMode) {
  try {
    window.localStorage.setItem(WORKING_TREE_STORAGE_KEY, value);
  } catch {
    // Storage unavailable: the choice just isn't remembered.
  }
}

const WORKING_TREE_OPTIONS: Array<{ mode: ProjectWorktreeWorkingTreeMode; label: string; describe: (source: string) => string }> = [
  { mode: "carry", label: "Bring uncommitted changes", describe: (source) => `Copies ${source}’s committed files and the uncommitted changes ${PRODUCT_NAME} has published.` },
  { mode: "clean", label: "Clean from last commit", describe: (source) => `Checks out only the commit ${PRODUCT_NAME} has published for ${source}. Its uncommitted changes stay on ${source}.` },
];

export type NewBranchChoice = {
  branchName: string;
  source: { type: "worktree" | "remote"; branchName: string };
  workingTree: ProjectWorktreeWorkingTreeMode;
};

type RemoteStatus = Project["repositoryConnectionSummary"]["status"];

/**
 * Whether a branch of the project's repository can be the source. The server starts a branch from the remote only while
 * the project's remote is connected, so the dialog follows the project list's word on it (`repositoryConnectionSummary`,
 * which the change feed refreshes whenever the remote's state changes), as New Chat's branch menu does: `pending` until
 * the list has loaded, so an option that would then turn unavailable never shows as one to choose; `unavailable`, with
 * the remote's status, for a project without a remote or one still being set up or whose import failed. A list that
 * can't be read, or doesn't hold the project, leaves it to the server, which refuses with its reason.
 */
type RepositorySource = { state: "available" } | { state: "pending" } | { state: "unavailable"; status: RemoteStatus };

function repositorySourceOf(project: Project | undefined, listPending: boolean): RepositorySource {
  const summary = project?.repositoryConnectionSummary;
  if (!summary) return listPending ? { state: "pending" } : { state: "available" };
  return summary.connected && summary.status === "active" ? { state: "available" } : { state: "unavailable", status: summary.status };
}

/** Why a branch of the repository can't be the source while the remote stands so, and what to do about it in the
 * project's Repository settings: add a remote, finish setting it up (Check access, then connect it), or retry its
 * import. */
function repositorySourceReason(status: RemoteStatus): { why: string; next: string } {
  if (status === "disconnected") return { why: "this project has no remote", next: "Add one in" };
  if (status === "connecting") return { why: "the project’s remote is still being set up", next: "Finish it in" };
  if (status === "invalid") return { why: "the import of the project’s remote failed", next: "Retry import in" };
  return { why: "the project’s remote isn’t connected", next: "See" };
}

/** The reason in words alone: the unavailable option's title. */
function repositorySourceTitle(status: RemoteStatus): string {
  const { why, next } = repositorySourceReason(status);
  return `A repository branch can’t be the source: ${why}. ${next} its Repository settings.`;
}

/** The reason as a line under the source switch, with a link to the project's Repository settings. `branch`: the
 * repository branch the dialog was asked to start from, which it can't take (the source is then a worktree); else the
 * line answers a tap on the unavailable Repository branch. */
function RepositorySourceNote({ id, projectId, status, branch, onNavigate }: {
  id: string;
  projectId: string;
  status: RemoteStatus;
  branch: string | null;
  onNavigate: () => void;
}) {
  const { why, next } = repositorySourceReason(status);
  return (
    <p id={id} role="status" className="text-xs text-muted-foreground">
      {branch ? <span className="break-all font-mono text-foreground">{branch}</span> : "A repository branch"} can’t be the source: {why}. {next}{" "}
      <Link
        to={APP_ROUTE_PATHS.projectSettingsSection}
        params={{ projectId, section: "repository" }}
        onClick={onNavigate}
        className="font-medium text-foreground underline underline-offset-2"
      >
        its Repository settings
      </Link>
      .
    </p>
  );
}

/** How long a creation whose answer was lost is asked for again, with the
 * same requestId: the server continues the same creation and answers its
 * outcome (a long carry can outlast one request's wait for it). */
export const BRANCH_CREATION_REPEAT_MS = 10 * 60_000;
const repeatDelay = (attempt: number) => Math.min(10_000, 1_000 * 2 ** attempt);
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface NewBranchDialogProps {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSourceBranch?: string;
  initialBranchName?: string;
  /** Start from this branch of the project's repository (a teammate's branch) instead of a worktree. */
  initialRemoteBranch?: string;
  /**
   * "create" (the default) creates the branch and reports it once it is
   * ready: the request answers with the ready branch, or the refusal. Its main
   * button, "Create and start a session" (design 4 of the project list), then
   * opens New Chat with the project and the branch chosen, where the session's
   * first message starts it; "Create branch" only creates it. "choose" (New
   * Chat) only picks the name, the source and the working tree: New Chat's
   * queue creates the branch when its message is sent.
   */
  mode?: "create" | "choose";
  /** Called only after the branch is ready and the branch cache is refreshed (before New Chat opens on it, if it does). */
  onBranchCreated?: (branchName: string) => void;
  /** "choose": the branch the user picked. */
  onChoose?: (choice: NewBranchChoice) => void;
  /** Names of branches about to be created elsewhere (New Chat's queued messages), which this one can't take. */
  reservedNames?: readonly string[];
  onBusyChange?: (busy: boolean) => void;
}

/** Keep mounted and project fixed while creating, even when the dialog is closed. */
export function NewBranchDialog({ projectId, open, onOpenChange, initialSourceBranch, initialBranchName, initialRemoteBranch, mode = "create", onBranchCreated, onChoose, reservedNames = [], onBusyChange }: NewBranchDialogProps) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const navigate = useNavigate();
  const id = useId();
  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {}, enabled: open });
  const project = useMemo(
    () => (projectsQuery.data?.status === 200 ? projectsQuery.data.payload : []).find((candidate) => candidate.id === projectId),
    [projectsQuery.data, projectId],
  );
  const projectName = project ? projectDisplayName(project) : null;
  const repositorySource = repositorySourceOf(project, projectsQuery.isPending);
  const [branchName, setBranchName] = useState("");
  const [worktreeBranchName, setWorktreeBranchName] = useState("");
  // What the person chose (or the dialog was opened with): a branch of the repository is the source only while it can
  // be (`sourceShown`).
  const [sourceType, setSourceType] = useState<"worktree" | "remote">(() => (initialRemoteBranch ? "remote" : "worktree"));
  const [remoteBranchName, setRemoteBranchName] = useState(initialRemoteBranch ?? "");
  // Why a branch of the repository can't be the source, shown under the switch: after a tap on the unavailable
  // Repository branch (`branch` null), or naming the repository branch the dialog was asked to start from.
  const [remoteNote, setRemoteNote] = useState<{ branch: string | null } | null>(null);
  const [workingTree, setWorkingTree] = useState<ProjectWorktreeWorkingTreeMode>(readStoredWorkingTree);
  const [creationError, setCreationError] = useState<string | null>(null);
  // While a lost answer is asked for again: why it was lost.
  const [creationProgress, setCreationProgress] = useState<string | null>(null);
  // The branch whose creation request runs; it keeps running when the dialog closes.
  const [creating, setCreating] = useState<string | null>(null);
  // That creation's request id, by which the branch list names it while it runs, with its step.
  const [creationId, setCreationId] = useState<string | null>(null);
  const creationStep = useCreationStep(projectId, creating ? creationId : null);
  // Whether the creation that runs goes on to New Chat on the branch ("Create and start a session").
  const [startsSession, setStartsSession] = useState(false);
  const [busy, setBusy] = useState(false);
  // The source the form shows: a branch of the repository while one can be the source (or while a creation from one
  // runs), nothing yet while that isn't known, else a worktree.
  const sourceShown: "worktree" | "remote" | "pending" = sourceType === "worktree" ? "worktree"
    : busy || repositorySource.state === "available" ? "remote"
    : repositorySource.state === "pending" ? "pending" : "worktree";
  // The remote's name for the line under a repository branch source (where pushes go).
  const remoteSummary = useRemoteBranchSummary(projectId, open && sourceShown === "remote");
  const busyRef = useRef(false);
  const wasOpen = useRef(false);
  const callbacks = useRef({ onBranchCreated, onOpenChange, onBusyChange, navigate });
  callbacks.current = { onBranchCreated, onOpenChange, onBusyChange, navigate };
  const createBranchMutation = api.createProjectBranch.useMutation();
  const managedBranchesQuery = api.getProjectBranches.useQuery({
    queryKey: ["getProjectBranches", projectId], queryData: { params: { projectId } }, enabled: open || busy,
  });
  const managedBranches = useMemo(
    () => (managedBranchesQuery.data?.payload.branches ?? []).filter((branch) => !branch.deletion).map((branch) => branch.branchName),
    [managedBranchesQuery.data],
  );
  // A project without branches may have no history yet (its remote's repository isn't imported, or it has no
  // remote): there is nothing to start a branch from, so the dialog says where the repository stands
  // instead of a form that can't succeed (ProjectHistoryNotice), as New Chat does.
  const withoutBranches = open && !busy && !!managedBranchesQuery.data && !managedBranchesQuery.isError && managedBranches.length === 0;
  const repositoryQuery = api.getProjectRepoConnection.useQuery({
    queryKey: repositoryViewQueryKey(projectId),
    queryData: { params: { projectId } },
    enabled: withoutBranches,
  });
  const historyView = withoutBranches && repositoryQuery.data?.status === 200 && !repositoryQuery.data.payload.initialized ? repositoryQuery.data.payload : null;
  // Whether this installation's storage keeps any name the rule takes yet (branch-name-storage.ts).
  const storageTakesAnyName = useBranchNameStorage(open);
  const changeBusy = (value: boolean) => {
    busyRef.current = value;
    setBusy(value);
    callbacks.current.onBusyChange?.(value);
  };
  useEffect(() => {
    if (open && !wasOpen.current && !busyRef.current) {
      setBranchName(initialBranchName ?? "");
      setWorktreeBranchName(initialSourceBranch ?? "");
      setSourceType(initialRemoteBranch ? "remote" : "worktree");
      setRemoteBranchName(initialRemoteBranch ?? "");
      setRemoteNote(null);
      setWorkingTree(readStoredWorkingTree());
      setCreationError(null);
    }
    wasOpen.current = open;
  }, [open, initialBranchName, initialSourceBranch, initialRemoteBranch]);
  // Asked to start from a branch of the repository (a remote branch's New branch from it…) while the remote isn't
  // connected, or the remote stopped being connected meanwhile: the source is a worktree, and the line under the switch
  // names the branch and says why. The dialog stays on the worktree should the remote connect later.
  const remoteUnavailable = repositorySource.state === "unavailable";
  useEffect(() => {
    if (!open || busy || sourceType !== "remote" || !remoteUnavailable) return;
    setSourceType("worktree");
    setRemoteNote({ branch: remoteBranchName.trim() || null });
  }, [open, busy, sourceType, remoteUnavailable, remoteBranchName]);
  // The line's branch, also in the render before that fallback (undefined: no line); nothing to say while a creation runs.
  const noteBranch = remoteNote ? remoteNote.branch : sourceType === "remote" && remoteUnavailable ? remoteBranchName.trim() || null : undefined;
  const noteShown = remoteUnavailable && !busy && noteBranch !== undefined;
  useEffect(() => {
    if (!open || busy || managedBranchesQuery.isLoading || managedBranchesQuery.isError || managedBranches.includes(worktreeBranchName)) return;
    // The source the dialog was opened from, else the project's primary branch, else its first.
    const primary = managedBranchesQuery.data?.payload.primaryBranch ?? null;
    setWorktreeBranchName(managedBranches.includes(initialSourceBranch ?? "") ? initialSourceBranch! : primary && managedBranches.includes(primary) ? primary : (managedBranches[0] ?? ""));
  }, [open, busy, managedBranches, managedBranchesQuery.isLoading, managedBranchesQuery.isError, managedBranchesQuery.data, worktreeBranchName, initialSourceBranch]);
  /** The branch is ready: refresh the branch list (a few tries; it refreshes
   * on its own later anyway), then report it; with `startSession`, open New
   * Chat with the project and the branch chosen, as a branch row's New
   * session does, once the list New Chat reads has the branch. */
  const finishCreation = async (createdBranch: string, startSession: boolean) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await queryClient.invalidateQueries({ queryKey: ["getProjectBranches", projectId] }, { throwOnError: true });
        break;
      } catch {
        await pause(repeatDelay(attempt));
      }
    }
    void queryClient.invalidateQueries({ queryKey: ["getProjectChats", projectId] });
    callbacks.current.onBranchCreated?.(createdBranch);
    if (startSession) {
      // The dialog's own copy of the list may be one no page shows any more (Continue in background, then elsewhere).
      await refreshNewChatBranches(projectId);
      openNewChat(callbacks.current.navigate, { projectId, branchName: createdBranch });
    }
    setCreating(null);
    setCreationId(null);
    setCreationError(null);
    setCreationProgress(null);
    setStartsSession(false);
    changeBusy(false);
    callbacks.current.onOpenChange(false);
  };
  const handleOpenChange = (value: boolean) => onOpenChange(value);
  const trimmedName = branchName.trim();
  // Whether Unicode assigns every code point is the server's to say: its tables may be newer than this browser's, so
  // the dialog shows that predicate (`unassignedNote`) without blocking Create.
  const nameProblem = trimmedName ? branchNameProblem(trimmedName, { unassigned: false }) : "is empty";
  const validName = !nameProblem;
  // The names the new one must not take. While this dialog creates its branch, the list carries that creation, then
  // the branch itself: the checks are for a name still to be chosen, so they rest until the creation ends, and
  // while the dialog is closed or animates closed, its branch just created.
  const resting = busy || !open;
  const listed = resting ? undefined : managedBranchesQuery.data?.payload;
  const reserved = resting ? [] : reservedNames;
  // An archived branch's name stays reserved until it is unarchived or deleted.
  const archivedName = (listed?.archived ?? []).some((branch) => branch.branchName === trimmedName);
  const duplicateName =
    (listed?.branches ?? []).some((branch) => branch.branchName === trimmedName) ||
    (listed?.creations ?? []).some((operation) => operation.branchName === trimmedName) ||
    archivedName ||
    reserved.includes(trimmedName);
  // A branch whose checkout the new one's would share or nest with, also where a file system ignores case: the
  // server refuses the name (branch_name_case_conflict, branch_path_overlap).
  const conflictAmong = (names: readonly string[]) => (validName && !duplicateName ? branchNameConflict(trimmedName, names) : null);
  const liveConflict = conflictAmong((listed?.branches ?? []).map((branch) => branch.branchName));
  const archivedConflict = liveConflict ? null : conflictAmong((listed?.archived ?? []).map((branch) => branch.branchName));
  const creationConflict = liveConflict || archivedConflict ? null
    : conflictAmong([...(listed?.creations ?? []).map((operation) => operation.branchName), ...reserved]);
  const conflictReason = liveConflict ? branchNameConflictReason(trimmedName, liveConflict)
    : archivedConflict ? branchNameConflictReason(trimmedName, archivedConflict, "the archived branch")
      : creationConflict ? branchNameConflictReason(trimmedName, creationConflict, "the branch being created") : null;
  // A name storage can't keep yet: the server would refuse it (storage_upgrade_required).
  const storageRefusal = validName && !duplicateName && !conflictReason ? storageNameRefusal(trimmedName, storageTakesAnyName) : null;
  const unassignedNote = validName && !duplicateName && !conflictReason && !storageRefusal ? unassignedCodePointsProblem(trimmedName) : null;
  const selectedSource = sourceShown === "remote" ? { type: "remote" as const, branchName: remoteBranchName.trim() } : { type: "worktree" as const, branchName: worktreeBranchName };
  const canCreate = !busy && !canonicalMutationsDisabled && validName && !duplicateName && !conflictReason && !storageRefusal && Boolean(selectedSource.branchName)
    && (sourceShown === "remote" || (sourceShown === "worktree" && !managedBranchesQuery.isLoading && !managedBranchesQuery.isError && managedBranches.includes(worktreeBranchName)));
  const choosing = mode === "choose";
  const handleCreate = async (startSession: boolean) => {
    // Synchronous guard also covers repeated Enter events before React renders.
    if (busyRef.current || !canCreate) return;
    if (choosing) {
      onChoose?.({ branchName: trimmedName, source: selectedSource, workingTree: selectedSource.type === "remote" ? "clean" : workingTree });
      onOpenChange(false);
      return;
    }
    changeBusy(true);
    setStartsSession(startSession);
    setCreationError(null);
    setCreationProgress(null);
    setCreating(trimmedName);
    // The creation runs in the request and answers with the ready branch, or
    // the refusal with its reason (a taken name, a source that never
    // synchronized, storage that did not answer before anything was created,
    // ...), shown at once. A lost answer (a network error, the edge's 502 or
    // 504 after its 100 s limit, a 503 while the creation is still in
    // progress or continues on a new release) asks again with the same
    // requestId: the server continues the same creation and answers its
    // outcome; it never creates the branch twice.
    const body = { requestId: crypto.randomUUID(), branchName: trimmedName, source: selectedSource, workingTree: selectedSource.type === "remote" ? "clean" as const : workingTree };
    setCreationId(body.requestId);
    const until = Date.now() + BRANCH_CREATION_REPEAT_MS;
    const stop = (error: string) => {
      setCreationError(error);
      setCreationProgress(null);
      setCreating(null);
      setCreationId(null);
      setStartsSession(false);
      changeBusy(false);
    };
    for (let attempt = 0; ; attempt++) {
      let result: Awaited<ReturnType<typeof createBranchMutation.mutateAsync>>;
      try {
        result = await createBranchMutation.mutateAsync({ params: { projectId }, body });
      } catch (error) {
        if (requestOutcomeUnknown(error) && Date.now() < until) {
          // The creation goes on (it outlasted the request's wait): the dialog shows its step, and asking
          // again waits for it. Any other lost answer says so.
          const goesOn = operationGoesOn(error);
          setCreationProgress(goesOn ? null : `No answer yet (${lostAnswerReason(error)}). Asking again with the same request, which continues the same creation.`);
          await pause(goesOn ? 1_000 : repeatDelay(attempt));
          continue;
        }
        stop(requestOutcomeUnknown(error)
          ? `Creating ${body.branchName} did not answer (${lostAnswerReason(error)}). The branch list shows whether it was created.`
          : apiErrorMessage(error, "Failed to create branch"));
        if (requestOutcomeUnknown(error)) void queryClient.invalidateQueries({ queryKey: ["getProjectBranches", projectId] });
        // Storage can't keep the name yet: read its answer again, so the line under the name says so.
        if (apiErrorCode(error) === "storage_upgrade_required") void queryClient.invalidateQueries({ queryKey: ["getBranchNameStorage"] });
        return;
      }
      // `queued` answers only a request that asked to wait; the web UI never does.
      if (result.status !== 200) return stop(result.payload.message);
      // Tracked files over the file limit stay with Git: say so, they are
      // not synchronized to other workers.
      const left = result.payload.leftToGit;
      if (left)
        toast(`${left.count} tracked file${left.count === 1 ? "" : "s"} over 128 MiB in ${result.payload.branchName} ${left.count === 1 ? "is" : "are"} not synchronized; each worker restores ${left.count === 1 ? "it" : "them"} from the checkout's Git (${left.files.slice(0, 3).map((file) => file.path.split("/").pop()).join(", ")}${left.count > 3 ? ", …" : ""}).`);
      await finishCreation(result.payload.branchName, startSession);
      return;
    }
  };
  // What runs, in words: the branch being created.
  const busyWords = `Creating ${creating ?? trimmedName}…`;
  // What the creation does now, while it runs.
  const stepWords = busy && creationStep ? `${creationStep}.` : null;
  return (
    <>
      {!open && (busy || creationError) && (
        <div className="space-y-1 px-2 py-2 text-sm">
          {busy && <p role="status" className="text-muted-foreground">{busyWords}</p>}
          {stepWords && <p role="status" className="text-xs text-muted-foreground">{stepWords}</p>}
          {busy && creationProgress && <p role="status" className="text-xs text-muted-foreground">{creationProgress}</p>}
          {creationError && <p role="alert" className="text-destructive">{creationError}</p>}
          <button type="button" className="underline" onClick={() => onOpenChange(true)}>View branch creation</button>
        </div>
      )}
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-words">{choosing ? "New branch" : projectName ? `New branch in ${projectName}` : "New branch"}</DialogTitle>
          <DialogDescription>
            {historyView ? "There is no branch to start one from yet."
              : sourceShown !== "worktree" ? `Start from a branch of the project’s repository, fetched ${choosing ? "when the branch is created" : "now"}. The new branch starts clean.`
              : workingTree === "carry" ? "Start from the source branch’s synchronized files, including published uncommitted changes."
                : "Start from the source branch’s last commit, without its uncommitted changes."}
            {choosing && !historyView ? " The branch is created when you send your message." : null}
          </DialogDescription>
        </DialogHeader>
        {/* Without history there is nothing to start a branch from: the notice says where the repository stands. Else
            Enter does the main action: "Create and start a session", or in New Chat "Use this branch". */}
        {historyView ? (
          <div className="mt-4 space-y-4">
            <ProjectHistoryNotice project={{ id: projectId, slug: projectName ?? "This project" }} view={historyView} purpose="branch" onNavigate={() => handleOpenChange(false)} />
            <div className="flex justify-end">
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>Close</Button>
            </div>
          </div>
        ) : (
        <form className="space-y-4 mt-4 min-w-0" onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); void handleCreate(true); }}>
          <fieldset disabled={busy} className="space-y-4 min-w-0 disabled:opacity-70">
            <div className="space-y-2">
              <label htmlFor={`${id}-name`} className="text-sm font-medium">Branch name</label>
              <Input id={`${id}-name`} autoFocus value={branchName} onChange={(event) => { setBranchName(event.target.value); setCreationError(null); }} placeholder="ft/esm-support" maxLength={BRANCH_NAME_MAX_BYTES} aria-describedby={`${id}-name-help`} aria-invalid={Boolean(branchName && (!validName || duplicateName || conflictReason || storageRefusal))} />
              <p id={`${id}-name-help`} className={cn("text-xs", branchName && (!validName || duplicateName || conflictReason || storageRefusal || unassignedNote) ? "text-destructive" : "text-muted-foreground")}>
                {archivedName
                  ? `Branch ${trimmedName} is archived: unarchive it, delete it, or choose another name.`
                  : duplicateName
                    ? "A branch with this name already exists or is being created."
                    : branchName && nameProblem
                      ? `The name ${nameProblem}.`
                      : conflictReason
                        ? `${conflictReason}. Choose another name.`
                        : storageRefusal
                          ? storageRefusal
                          : unassignedNote
                            ? unassignedCodePointsNote(unassignedNote)
                            : `A name GitHub accepts for a branch, with a few exceptions, such as release/2.4.0 or feat#12, up to ${BRANCH_NAME_MAX_BYTES} bytes.`}
              </p>
            </div>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={`${id}-source`} className="text-sm font-medium">{sourceShown === "worktree" ? "Source worktree" : "Branch on the repository"}</label>
                <div className="inline-flex rounded-md border bg-background p-0.5" role="group" aria-label="Branch source">
                  {(["worktree", "remote"] as const).map((type) => {
                    // While a branch of the repository can't be the source (or before that is known), its option stays
                    // in view, greyed: its title says why, and so does a tap, under the switch, with where to fix it.
                    const unavailable = type === "remote" && repositorySource.state !== "available";
                    const pressed = sourceShown === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        aria-pressed={pressed}
                        aria-disabled={unavailable || undefined}
                        aria-describedby={unavailable && noteShown ? `${id}-remote-note` : undefined}
                        title={type === "remote" && repositorySource.state === "unavailable" ? repositorySourceTitle(repositorySource.status) : undefined}
                        onClick={() => {
                          if (unavailable) {
                            if (repositorySource.state === "unavailable") setRemoteNote((note) => note ?? { branch: null });
                            return;
                          }
                          setSourceType(type);
                          setCreationError(null);
                        }}
                        className={cn(
                          "rounded px-2 py-1 text-xs transition-colors",
                          pressed ? "bg-primary text-primary-foreground" : unavailable ? "cursor-default text-muted-foreground opacity-50" : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {type === "worktree" ? `${PRODUCT_NAME} branch` : "Repository branch"}
                      </button>
                    );
                  })}
                </div>
              </div>
              {noteShown && repositorySource.state === "unavailable" ? (
                <RepositorySourceNote id={`${id}-remote-note`} projectId={projectId} status={repositorySource.status} branch={noteBranch ?? null} onNavigate={() => handleOpenChange(false)} />
              ) : null}
              {sourceShown === "remote" ? <>
                <RemoteBranchSourcePicker projectId={projectId} id={`${id}-source`} value={remoteBranchName} onChange={(name) => { setRemoteBranchName(name); setCreationError(null); }} disabled={busy} />
                <p className="text-xs text-muted-foreground">{remoteSourcePushLine(trimmedName, remoteBranchName, remoteSummary?.remoteName ?? "the repository")}</p>
              </> : sourceShown === "pending" ? (
                <div role="status" className="flex h-9 items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Checking the project’s remote…</div>
              ) : managedBranchesQuery.isLoading ? (
                <div role="status" className="flex h-9 items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading worktrees…</div>
              ) : (
                <Select value={worktreeBranchName} onValueChange={(value) => { setWorktreeBranchName(value); setCreationError(null); }} disabled={busy || managedBranchesQuery.isError}>
                  <SelectTrigger id={`${id}-source`} className="w-full min-w-0"><SelectValue placeholder="Select a source worktree" /></SelectTrigger>
                  <SelectContent>{managedBranches.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
                </Select>
              )}
              {sourceShown === "worktree" && <>
                <RadioGroup aria-label="Working tree" value={workingTree} disabled={busy} onValueChange={(value) => { if (isProjectWorktreeWorkingTreeMode(value)) { setWorkingTree(value); storeWorkingTree(value); setCreationError(null); } }} className="grid-cols-1 sm:grid-cols-2 gap-2">
                  {WORKING_TREE_OPTIONS.map((option) => (
                    <label key={option.mode} htmlFor={`${id}-${option.mode}`} className={cn("flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors hover:bg-muted/60", workingTree === option.mode && "border-primary bg-muted/40")}>
                      <RadioGroupItem id={`${id}-${option.mode}`} value={option.mode} />{option.label}
                    </label>
                  ))}
                </RadioGroup>
                <p className="text-xs text-muted-foreground">{WORKING_TREE_OPTIONS.find((option) => option.mode === workingTree)?.describe(selectedSource.branchName || "the source branch")}</p>
                {managedBranchesQuery.isError && <p role="alert" className="text-xs text-destructive">{apiErrorMessage(managedBranchesQuery.error, "Failed to load worktrees")}</p>}
                {!managedBranchesQuery.isLoading && !managedBranchesQuery.isError && managedBranches.length === 0 && <p className="text-xs text-destructive">No worktrees are available.</p>}
              </>}
            </div>
          </fieldset>
          {busy && (
            <p role="status" className="text-sm text-muted-foreground">
              {busyWords} {startsSession ? "You can close this dialog: New Chat opens on the branch when it is ready." : "You can close this dialog while it continues."}
            </p>
          )}
          {stepWords && <p role="status" className="text-xs text-muted-foreground">{stepWords}</p>}
          {busy && creationProgress && <p role="status" className="text-xs text-muted-foreground">{creationProgress}</p>}
          {creationError && <p role="alert" className="text-sm text-destructive">{creationError}</p>}
          {/* On a phone New branch…'s buttons stack, the main one on top; New Chat's stay as they were. While a branch is
              created, Continue in background, Creating branch… and Create and start a session are wider than the dialog:
              they wrap rather than run out of it. */}
          <div className={choosing ? "flex justify-end gap-2" : "flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end"}>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>{busy ? "Continue in background" : "Cancel"}</Button>
            {choosing ? (
              <Button type="submit" disabled={!canCreate} title={disabledReason}>
                <GitBranch className="h-4 w-4 mr-2" />
                Use this branch
              </Button>
            ) : (
              <>
                <Button type="button" variant="outline" disabled={!canCreate} title={disabledReason} onClick={() => void handleCreate(false)}>
                  {busy && !startsSession ? <Loader2 className="h-4 w-4 animate-spin" /> : <GitBranch className="h-4 w-4" />}
                  {busy && !startsSession ? "Creating branch…" : "Create branch"}
                </Button>
                <Button type="submit" disabled={!canCreate} title={disabledReason}>
                  {busy && startsSession ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageSquarePlus className="h-4 w-4" />}
                  {busy && startsSession ? "Creating branch…" : "Create and start a session"}
                </Button>
              </>
            )}
          </div>
        </form>
        )}
      </DialogContent>
    </Dialog>
    </>
  );
}
