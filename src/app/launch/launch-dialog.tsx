import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useNavigate } from "@richie-router/react";
import { AlertTriangle, ExternalLink, Link2, Loader2, Send } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { NewConversationPrompt } from "@/app/chat/prompt";
import { launchDraftOwner } from "@/app/chat/draft-storage";
import { SHARE_SCOPE_LABELS, type ChatLaunch } from "@/app/chat/chat-launch";
import { enqueueNewChat, newChatQueueSnapshot, subscribeNewChatQueue, type NewChatDestination, type NewChatQueueEntry, type NewChatSubmission } from "@/app/chat/new-chat-queue";
import { NewChatQueueList } from "@/app/chat/new-chat-queue-view";
import { handOverMovedNewChatDraft } from "@/app/chat/new-chat-drafts";
import { promptWorkers, workerSelectable } from "@/app/chat/worker-selection";
import { useTargetShares, type ShareTarget } from "@/app/teams/share-dialog";
import { TeamShareCount, useTeamShareLimits } from "@/app/teams/share-limit";
import { WorkItemLinks } from "@/app/components/WorkItemLinks";
import { repositoryViewQueryKey, RetryImportPanel } from "@/app/components/SshRemoteSetup";
import { continuing, importProgressText, importStateOf } from "@/app/components/ssh-remote-helpers";
import { AddCandidateProject, type RemoteCandidate } from "@/app/git-providers/remote-candidate";
import { gitProviderPieces } from "@/app/git-providers/registry";
import { promptBranchName } from "../branch-name";
import { launchMessageBytes, launchRemoteOf, MAX_LAUNCH_MESSAGE_BYTES, relabelLaunchItems, type LaunchPayload, type LaunchWorkItem } from "../../../shared/launch-link";
import { workItemNoun, workItemOf } from "../../../shared/work-items";
import { useGitProviders } from "@/app/git-providers/git-providers";
import { repositorySourceOfView, RepositorySourceNote, repositorySourceTitle, type RepositorySource } from "@/app/branch/repository-source";
import type { HostKindLookup } from "../../../shared/git-host-kinds";
import { teamSharesText } from "../../../shared/billing-plans";
import { teamMembersPath, type ShareScope } from "../../../shared/teams";
import { launchBranchName, r5dBranchNameFor, remoteLaunchBranchName, suggestLaunchBranchName, uniqueBranchName, type LaunchBranchName } from "./launch-branch";
import { launchFirstMessage } from "./launch-message";
import { WorkItemSnapshotActions } from "./work-item-snapshot";
import { modelSelectionOf, type ModelSelection } from "../../../shared/model-selection";
import { launchModelSelection } from "./launch-model";
import { clearLaunchLink, loadLaunchSelection, saveLaunchEntry, saveLaunchSelection, type StoredLaunchLink } from "./launch-storage";
import { apiErrorMessage } from "@/api/api-error";
// What the server accepts as a branch name: every name the dialog's Name field takes.
import { BRANCH_NAME_MAX_BYTES, branchNameConflict, branchNameConflictReason, branchNameProblem, isBranchName, unassignedCodePointsProblem } from "@ricsam/r5d-api/branch-names";
import { storageNameRefusal, unassignedCodePointsNote, useBranchNameStorage } from "@/app/branch-name-storage";
import { PRODUCT_NAME } from "@/app/product-name";

/**
 * The launch confirmation dialog. Everything is
 * prefilled from the link and editable; nothing starts, and no branch is
 * created, until the user chooses Start chat, and the dialog never submits
 * by itself. The first message is composed in New Chat's composer, prefilled
 * with exactly what the agent will receive, and Start chat hands it to New
 * Chat's first-message queue (new-chat-queue.ts) with where it goes and the
 * link's work items and share: the queue creates the new branch first, then the
 * session on it, then sends. The dialog then shows the message's queue entry,
 * and opens its session once it is sent. A step that fails leaves the message in
 * the queue, saved in this browser, with Retry and Move to drafts, here and
 * under New Chat; closing the dialog leaves it there too.
 */
export function LaunchDialog({ link, onCancel }: { link: StoredLaunchLink; onCancel: () => void }) {
  const navigate = useNavigate();
  const payload = link.payload;
  // Items only a URL labelled get the account's host rules' labels (a GitLab merge request is !12).
  const { kindOf } = useGitProviders();
  const items = useMemo(() => relabelLaunchItems(payload.workItems ?? [], kindOf), [payload.workItems, kindOf]);
  const remote = launchRemoteOf(payload, kindOf);
  const [sending, setSending] = useState(false);
  // The queue entry the first message went to, kept with the link: from then on the dialog shows the entry, not a
  // composer that would start the launch again, and the project, branch, worker and share are the entry's.
  const [entryId, setEntryIdState] = useState<string | null>(link.entryId);
  const setEntryId = useCallback((id: string | null) => {
    setEntryIdState(id);
    saveLaunchEntry(link.id, id);
  }, [link.id]);
  const queue = useSyncExternalStore(subscribeNewChatQueue, newChatQueueSnapshot, newChatQueueSnapshot);
  const entry = entryId ? (queue.entries.find((candidate) => candidate.id === entryId) ?? null) : null;
  // The entry left the queue: removed (×), or moved to New Chat's drafts in another tab.
  const entryGone = Boolean(entryId) && !entry;

  // Sent: the link is done, and its session opens.
  const opened = useRef(false);
  useEffect(() => {
    if (!entry || entry.status !== "done" || opened.current) return;
    opened.current = true;
    clearLaunchLink();
    void queryClient.invalidateQueries({ queryKey: ["getRecentChats"] });
    // A launch's chat is always in a project: the launch's entries name one.
    if (!entry.project) return;
    void queryClient.invalidateQueries({ queryKey: ["getProjectChats", entry.project.id] });
    void queryClient.invalidateQueries({ queryKey: ["getProjectBranches", entry.project.id] });
    void navigate({ to: APP_ROUTE_PATHS.branchChat, params: { projectId: entry.project.id, branchName: entry.branchName, sessionId: entry.id } });
  }, [entry, navigate]);

  /** Move to drafts: the message is one of New Chat's drafts now, with the link's work items and share, and New Chat
   * opens it with its worker and browser. */
  const moveToDrafts = useCallback((moved: NewChatQueueEntry, draftId: string) => {
    opened.current = true;
    handOverMovedNewChatDraft({ id: draftId, message: moved.message, workerLabel: moved.workerLabel, ...(moved.browserId ? { browserId: moved.browserId } : {}) });
    clearLaunchLink();
    void navigate({ to: APP_ROUTE_PATHS.newChat });
  }, [navigate]);

  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const remoteQuery = api.resolveLaunchRemote.useQuery({
    queryKey: ["resolveLaunchRemote", remote ?? ""],
    queryData: { query: { url: remote ?? "" } },
    enabled: Boolean(remote) && !entry,
    retry: false,
  });
  const resolved = remoteQuery.data?.status === 200 ? remoteQuery.data.payload : null;
  const refetchRemote = remoteQuery.refetch;
  const onProjectAdded = useCallback(() => void refetchRemote(), [refetchRemote]);
  const projects = projectsQuery.data?.status === 200 ? projectsQuery.data.payload : [];
  const [pickedProjectId, setPickedProjectId] = useState("");
  const projectId = entry?.project?.id ?? resolved?.project?.id ?? (pickedProjectId || null);
  const project = projects.find((candidate) => candidate.id === projectId) ?? null;
  // A matched project still importing its repository: its import runs in the
  // request that started it, and the change feed refreshes this view once it
  // is done. One added here is ready when its creation answers.
  const connectionQuery = api.getProjectRepoConnection.useQuery({
    queryKey: repositoryViewQueryKey(projectId ?? ""),
    queryData: { params: { projectId: projectId ?? "" } },
    enabled: Boolean(projectId),
  });
  const repositoryView = connectionQuery.data?.status === 200 ? connectionQuery.data.payload : null;
  const projectReady = Boolean(repositoryView?.initialized && (!repositoryView.connection || repositoryView.connection.status === "active"));
  // An import that failed or stopped before it finished waits for Retry import.
  const importState = importStateOf(repositoryView);
  // An SSH or HTTPS remote whose import hasn't started waits for its setup: Check access, then Import repository.
  const RemoteSetup = importState === "waiting" && repositoryView?.connection ? gitProviderPieces(repositoryView.connection.provider).RemoteSetup : undefined;
  // Where a running import is.
  const importStep = importProgressText(repositoryView);

  // Closing leaves a message that went to the queue there: New Chat, which opens, shows it.
  const cancel = () => {
    if (!sending) onCancel();
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) cancel(); }}>
      {/* A phone gets the whole screen, with the page's gutter, so the composer is as wide as a chat's
          there; it scrolls as one page. `content-start` keeps the sections at the top while they are fewer than
          the screen holds. Wider screens keep the dialog, with a margin until it reaches its width. */}
      <DialogContent
        className={cn(
          "top-0 left-0 h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 content-start rounded-none border-0 p-4 shadow-none",
          "sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90dvh] sm:w-[calc(100%-2rem)] sm:max-w-3xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-lg sm:border sm:p-6 sm:shadow-lg",
        )}
        showCloseButton={!sending}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="text-left">
          <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            From a link
          </div>
          <DialogTitle>{entry ? "Starting the chat" : "Check before starting"}</DialogTitle>
          <DialogDescription>
            {entry ? (
              `${PRODUCT_NAME} creates the branch first, then the chat on it, then sends the first message; the chat opens once it is sent. You can close this: it carries on, and New Chat shows it.`
            ) : (
              <>
                A link filled in this launch. Check and change anything below: the message is exactly what the agent receives. Nothing starts, and no branch
                is created, until you choose{" "}
                {/* With its icon: on a phone the composer's Start chat button shows only the icon. */}
                <span className="whitespace-nowrap font-medium">
                  <Send className="mr-1 inline size-3.5 align-[-0.125em]" aria-hidden="true" />
                  Start chat
                </span>
                .
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {items.length ? <WorkItemsSection items={items} /> : null}

        <section className="space-y-2" aria-labelledby="launch-project-heading">
          <h3 id="launch-project-heading" className="text-sm font-medium">Project</h3>
          {entry ? (
            <p className="text-sm">{entry.project?.slug}</p>
          ) : remote && remoteQuery.isLoading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Looking for your project with <span className="break-all font-mono text-xs">{remote}</span>…</p>
          ) : resolved?.project ? (
            <p className="text-sm">
              <span className="font-medium">{resolved.project.slug}</span>{" "}
              <span className="text-muted-foreground">· its remote is <span className="break-all font-mono text-xs">{resolved.identity}</span></span>
            </p>
          ) : (
            <NoMatchingProject
              remote={remote}
              resolveError={remoteQuery.error ? apiErrorMessage(remoteQuery.error, "The link's remote could not be read") : null}
              candidate={resolved?.candidate ?? null}
              candidateError={resolved?.candidateError ?? null}
              projects={projects}
              pickedProjectId={pickedProjectId}
              onPick={setPickedProjectId}
              onAdded={onProjectAdded}
            />
          )}
          {/* The project's repository isn't imported yet, and no message went to the queue: the launch waits for it.
              An import that failed or stopped before it finished says why, with Retry import; a remote whose
              import hasn't started shows its setup, where Check access, then Import repository, imports it. Once it
              is imported, the form appears. */}
          {project && !projectReady && repositoryView && !entry ? (
            importState === "failed" || importState === "interrupted" ? (
              <div className="space-y-2 rounded-md border p-3">
                <p className="text-sm text-muted-foreground">The project's repository isn't imported, so the launch waits.</p>
                <RetryImportPanel projectId={project.id} view={repositoryView} />
              </div>
            ) : RemoteSetup ? (
              <div className="space-y-3 rounded-md border p-3">
                <p className="text-sm text-muted-foreground">
                  {repositoryView.initialized
                    ? "The project's remote isn't connected yet, so the launch waits: check access to it below, then connect it."
                    : "The project's repository isn't imported yet, so the launch waits: check access to it below, then import it."}
                </p>
                <RemoteSetup projectId={project.id} />
              </div>
            ) : (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                {importStep ? `Waiting for the project's repository to be imported: ${continuing(importStep)}` : "Waiting for the project's repository to be imported…"}
              </p>
            )
          ) : null}
        </section>

        {entryGone ? (
          <p role="status" className="text-sm text-muted-foreground">
            The first message is no longer in New Chat&apos;s queue: it was deleted there, or moved to your drafts.{" "}
            <button type="button" className="font-medium text-foreground underline" onClick={() => setEntryId(null)}>Start over</button> to send it again from this
            link.
          </p>
        ) : project && (projectReady || entry) ? (
          <LaunchForm
            key={project.id}
            link={link}
            project={project}
            defaultBranch={repositoryView?.connection?.defaultBranch ?? null}
            repositorySource={repositorySourceOfView(repositoryView)}
            sending={sending}
            setSending={setSending}
            entry={entry}
            onEnqueued={setEntryId}
            onMoveToDrafts={moveToDrafts}
          />
        ) : null}
        <DialogFooter>
          <Button variant="outline" disabled={sending} onClick={cancel}>
            {entry ? "Close" : "Cancel"}
          </Button>
          {!entry && (!project || !projectReady) ? <Button disabled><Send className="mr-1 size-4" />Start chat</Button> : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The link's work items, as links to the tracker. Their snapshots are not part
 * of the first message: each one can be viewed, or copied to paste it there. */
function WorkItemsSection({ items }: { items: readonly LaunchWorkItem[] }) {
  const { kindOf } = useGitProviders();
  const withSnapshots = items.some((item) => item.snapshot?.trim());
  return (
    <section className="space-y-2" aria-labelledby="launch-items-heading">
      <h3 id="launch-items-heading" className="text-sm font-medium">{items.length === 1 ? `Work on this ${workItemNoun(items[0]!, kindOf)}` : "Work on these items"}</h3>
      <ul className="space-y-1.5">
        {items.map((item) => (
          <li key={item.url} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-md border px-2.5 py-2 text-sm">
            <WorkItemLinks items={[item]} />
            {item.title ? <span className="min-w-0 break-words">{item.title}</span> : null}
            {item.snapshot?.trim() ? <WorkItemSnapshotActions item={item} snapshot={item.snapshot} /> : null}
          </li>
        ))}
      </ul>
      {withSnapshots ? (
        <p className="text-xs text-muted-foreground">
          {items.length === 1
            ? `The first message doesn't include this ${workItemNoun(items[0]!, kindOf)}'s snapshot: copy it and paste it into the message if the agent should have it.`
            : "The first message doesn't include the snapshots: copy one and paste it into the message if the agent should have it."}
        </p>
      ) : null}
    </section>
  );
}

/** No project of the user has the link's remote: offer to add one (with a
 * suggested name), or to use another project. Once the form added the project,
 * its setup says what follows, and the lines about having none go. */
function NoMatchingProject({ remote, resolveError, candidate, candidateError, projects, pickedProjectId, onPick, onAdded }: {
  remote: string | null; resolveError: string | null; candidate: RemoteCandidate | null; candidateError: string | null;
  projects: ReadonlyArray<{ id: string; slug: string }>; pickedProjectId: string; onPick: (id: string) => void; onAdded: () => void;
}) {
  const takenSlugs = useMemo(() => projects.map((project) => project.slug), [projects]);
  const [added, setAdded] = useState(false);
  const onCreated = useCallback(() => setAdded(true), []);
  return (
    <div className="space-y-3">
      {added ? null : remote ? (
        <p className="text-sm text-muted-foreground">
          None of your projects has the remote <span className="break-all font-mono text-xs text-foreground">{remote}</span>.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">The link names no repository. Choose the project to work in.</p>
      )}
      {resolveError ? <p role="alert" className="text-sm text-destructive">{resolveError}</p> : null}
      {candidateError ? <p role="alert" className="text-sm text-destructive">{candidateError}</p> : null}
      {candidate ? <AddCandidateProject candidate={candidate} takenSlugs={takenSlugs} idPrefix="launch" afterwards="the launch continues" onAdded={onAdded} onCreated={onCreated} /> : null}
      {projects.length && !added ? (
        <div className="grid gap-1.5">
          <label htmlFor="launch-project" className="text-xs font-medium text-muted-foreground">{candidate ? "Or use one of your projects" : "Project"}</label>
          <Select value={pickedProjectId} onValueChange={onPick}>
            <SelectTrigger id="launch-project" className="w-full"><SelectValue placeholder="Choose a project" /></SelectTrigger>
            <SelectContent>
              {projects.map((project) => <SelectItem key={project.id} value={project.id}>{project.slug}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </div>
  );
}

type Plan = { type: "existing"; name: string } | { type: "new"; name: string; sourceType: "worktree" | "remote"; worktree: string; remote: string };

/** What the link's branch asks for, resolved against the project's r5d
 * branches and, when that decides it, the remote's branches. `unread`: the
 * branch the link names, not one of the project's, while no branch of the
 * repository can be the source (the remote's branches can't be read): the
 * plan starts from the default branch, and the line under the source switch
 * names the branch and says why, in place of a notice that the remote lacks it. */
function initialPlan(payload: LaunchPayload, items: readonly LaunchWorkItem[], branches: readonly string[], defaultBranch: string, remoteHas: (name: string) => boolean | undefined, unread: string | null, kindOf: HostKindLookup) {
  const notices: string[] = [];
  const request = payload.branch;
  const suggested = () => suggestLaunchBranchName(items, branches, kindOf);
  const named = ({ name, notice }: LaunchBranchName) => {
    if (notice) notices.push(notice);
    return name;
  };
  if (request?.mode === "use") {
    if (branches.includes(request.name)) return { plan: { type: "existing", name: request.name } as Plan, notices };
    // r5d reads a remote branch, and starts a branch from it, only by a name it accepts.
    const refused = branchNameProblem(request.name, { unassigned: false });
    if (refused) {
      const name = uniqueBranchName(r5dBranchNameFor(request.name), branches);
      notices.push(`${PRODUCT_NAME} can't use the branch ${request.name} (it ${refused}), so a new branch, ${name}, starts from ${defaultBranch}.`);
      return { plan: { type: "new", name, sourceType: "worktree", worktree: defaultBranch, remote: "" } as Plan, notices };
    }
    // A branch of the remote (a pull request's head) keeps its name, so the session pushes to it.
    if (remoteHas(request.name) === true)
      return { plan: { type: "new", name: named(remoteLaunchBranchName(request.name, branches)), sourceType: "remote", worktree: defaultBranch, remote: request.name } as Plan, notices };
    const name = named(launchBranchName(request.name, branches));
    if (request.name !== unread) notices.push(`${request.name} is neither an ${PRODUCT_NAME} branch of this project nor a branch of its remote, so a new branch starts from ${defaultBranch}.`);
    return { plan: { type: "new", name, sourceType: "worktree", worktree: defaultBranch, remote: "" } as Plan, notices };
  }
  const name = request?.mode === "new" && request.name ? named(launchBranchName(request.name, branches)) : suggested();
  const from = request?.mode === "new" ? request.from : undefined;
  if (from && !branches.includes(from)) {
    if (remoteHas(from) === true) return { plan: { type: "new", name, sourceType: "remote", worktree: defaultBranch, remote: from } as Plan, notices };
    if (from !== unread) notices.push(`The link asks to start from ${from}, which is neither an ${PRODUCT_NAME} branch of this project nor a branch of its remote, so the new branch starts from ${defaultBranch}.`);
  }
  return { plan: { type: "new", name, sourceType: "worktree", worktree: from && branches.includes(from) ? from : defaultBranch, remote: "" } as Plan, notices };
}

type Share = { team: string; scope: ShareScope };

function LaunchForm({ link, project, defaultBranch: connectionDefault, repositorySource, sending, setSending, entry, onEnqueued, onMoveToDrafts }: {
  link: StoredLaunchLink;
  project: { id: string; slug: string; launchModel?: ModelSelection | null; launchWorkerLabel?: string | null };
  defaultBranch: string | null;
  /** Whether a branch of the project's repository can be the source, and if not, why (repository-source.tsx). */
  repositorySource: RepositorySource;
  sending: boolean;
  setSending: (value: boolean) => void;
  /** The queue entry the first message went to: null until Start chat. */
  entry: NewChatQueueEntry | null;
  onEnqueued: (entryId: string) => void;
  onMoveToDrafts: (entry: NewChatQueueEntry, draftId: string) => void;
}) {
  const payload = link.payload;
  const { kindOf } = useGitProviders();
  const items = useMemo(() => relabelLaunchItems(payload.workItems ?? [], kindOf), [payload, kindOf]);

  const branchesQuery = api.getProjectBranches.useQuery({ queryKey: ["getProjectBranches", project.id], queryData: { params: { projectId: project.id } } });
  // Whether this installation's storage keeps any name the rule takes yet (branch-name-storage.ts).
  const storageTakesAnyName = useBranchNameStorage(true);
  // New branches New Chat's queue is about to create in the project (a message sent from New Chat or another launch):
  // taken, like the project's branches.
  const queue = useSyncExternalStore(subscribeNewChatQueue, newChatQueueSnapshot, newChatQueueSnapshot);
  const queuedNames = useMemo(
    () => queue.entries.filter((candidate) => candidate.project?.id === project.id && candidate.newBranch && candidate.status !== "done" && candidate.id !== entry?.id).map((candidate) => candidate.branchName),
    [entry?.id, project.id, queue.entries],
  );
  const branches = useMemo(() => (branchesQuery.data?.payload.branches ?? []).filter((branch) => !branch.deletion).map((branch) => branch.branchName), [branchesQuery.data]);
  const takenNames = useMemo(() => [...branches, ...queuedNames.filter((name) => !branches.includes(name))], [branches, queuedNames]);
  // The project's primary branch (its remote's default branch, else `main` while it has one, else its oldest).
  const primaryBranch = branchesQuery.data?.status === 200 ? branchesQuery.data.payload.primaryBranch : null;
  const defaultBranch = primaryBranch && branches.includes(primaryBranch) ? primaryBranch : connectionDefault && branches.includes(connectionDefault) ? connectionDefault : (branches[0] ?? connectionDefault ?? "main");
  // The remote's branches are read, and one can be the source, only while the project's remote is connected.
  const remoteConnected = repositorySource.state === "available";
  // The remote decides `use` (an r5d branch from origin/<name>) and a `from` that is not an r5d branch.
  const remoteName = !branchesQuery.data ? null
    : payload.branch?.mode === "use" && !branches.includes(payload.branch.name) ? payload.branch.name
      : payload.branch?.mode === "new" && payload.branch.from && !branches.includes(payload.branch.from) ? payload.branch.from : null;
  const remoteBranchQuery = api.getProjectRemoteBranch.useQuery({
    queryKey: ["getProjectRemoteBranch", project.id, remoteName ?? ""],
    queryData: { params: { projectId: project.id }, query: { name: remoteName ?? "" } },
    enabled: Boolean(remoteName) && remoteConnected && isBranchName(remoteName ?? "", { unassigned: false }),
    retry: false,
  });
  const remoteResolved = !remoteName || !remoteConnected || !isBranchName(remoteName, { unassigned: false }) || !remoteBranchQuery.isLoading;
  const remoteExists = remoteBranchQuery.data?.status === 200 ? remoteBranchQuery.data.payload.exists : undefined;
  const remoteError = remoteBranchQuery.error ? apiErrorMessage(remoteBranchQuery.error, "unknown error") : null;
  // That branch while no branch of the repository can be the source: whether the remote has it can't be told, so the
  // line under the source switch names it and says why (initialPlan's `unread`).
  const unreadRemote = repositorySource.state === "unavailable" && remoteName && isBranchName(remoteName, { unassigned: false }) ? remoteName : null;

  // Preserve explicit link names and issue/PR naming. A prompt-only launch
  // names its new branch after the message's opening words, as New Chat does,
  // following the message as it is edited; user branch edits always win.
  const initialMessage = useMemo(() => launchFirstMessage(payload), [payload]);
  const [draftMessage, setDraftMessage] = useState(initialMessage);
  const [editedPlan, setPlan] = useState<Plan | null>(null);
  // Why no branch of the repository can be the source, under the source switch: once Repository branch was tapped
  // (`branch` null), or once the dialog took a repository branch away as the source (`branch`, below).
  const [remoteNote, setRemoteNote] = useState<{ branch: string | null } | null>(null);
  const suggestFromPrompt = !items.length && payload.branch?.mode !== "use" && !payload.branch?.name;
  const promptBranch = useMemo(() => !suggestFromPrompt || !branchesQuery.data ? null : promptBranchName(draftMessage, [
    ...branchesQuery.data.payload.branches.map((branch) => branch.branchName),
    ...(branchesQuery.data.payload.creations ?? []).map((operation) => operation.branchName),
    ...queuedNames,
  ]), [suggestFromPrompt, branchesQuery.data, draftMessage, queuedNames]);

  // The link's plan once the branches (and, when it decides, the remote) are
  // known; the user's edits replace it. A launch already started keeps its
  // queue entry's branch.
  const linkPlan = useMemo(() => {
    if (!branchesQuery.data || !remoteResolved) return null;
    const resolved = initialPlan(payload, items, branches, defaultBranch, (name) => (name === remoteName ? remoteExists : undefined), unreadRemote, kindOf);
    if (promptBranch && resolved.plan.type === "new") resolved.plan.name = promptBranch;
    if (remoteError) resolved.notices.push(`${PRODUCT_NAME} could not read the remote's branches (${remoteError}).`);
    return resolved;
  }, [branchesQuery.data, remoteResolved, payload, items, branches, defaultBranch, remoteName, remoteExists, unreadRemote, remoteError, promptBranch, kindOf]);
  const entryPlan: Plan | null = !entry ? null
    : entry.newBranch
      ? { type: "new", name: entry.branchName, sourceType: entry.newBranch.source.type, worktree: entry.newBranch.source.type === "worktree" ? entry.newBranch.source.branchName : defaultBranch,
        remote: entry.newBranch.source.type === "remote" ? entry.newBranch.source.branchName : "" }
      : { type: "existing", name: entry.branchName };
  const plan = entryPlan ?? editedPlan ?? linkPlan?.plan ?? null;
  const notices = entry ? [] : [...(linkPlan?.notices ?? [])];

  // The composer starts with exactly the first message the agent will receive.
  const initialBytes = useMemo(() => launchMessageBytes(initialMessage), [initialMessage]);
  if (initialBytes > MAX_LAUNCH_MESSAGE_BYTES && !entry)
    notices.push(`The link's prompt is ${Math.ceil(initialBytes / 1000)} KB, more than the ${MAX_LAUNCH_MESSAGE_BYTES / 1000} KB a first message can have. Shorten it below, or attach long content as a file.`);

  // The model and effort: the link's (on the provider that offers it),
  // else the project's launch default, else the user's last choice here, else
  // what a new chat on the branch starts with; each as the providers offer it
  // (`launchModelSelection`).
  const lastLaunch = useMemo(loadLaunchSelection, []);
  const providersQuery = api.getModelProviders.useQuery({ queryKey: ["getModelProviders", project.id, defaultBranch], queryData: { query: { projectId: project.id, branchName: defaultBranch } } });
  const modelProviders = providersQuery.data?.status === 200 ? providersQuery.data.payload : null;
  const launchModel = useMemo(
    () => (modelProviders ? launchModelSelection(modelProviders, { model: payload.model, effort: payload.effort }, project.launchModel, lastLaunch.selection) : null),
    [modelProviders, payload.model, payload.effort, project.launchModel, lastLaunch.selection],
  );
  // The composer reads it when it mounts, once the providers are known; later choices there belong to its draft.
  const preselected = launchModel?.selection ?? null;
  if (!entry) notices.push(...(launchModel?.notices ?? []));

  // The worker: only a connected one can be chosen. The link's, else the
  // project's launch default, else the user's last choice here, as each is
  // connected when the dialog opens; otherwise the composer's own default.
  const workersQuery = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {}, refetchInterval: 3000 });
  const workers = promptWorkers(workersQuery.data?.payload, workersQuery);
  const [preferredWorker, setPreferredWorker] = useState<string | null | undefined>(undefined);
  const workersLoaded = Boolean(workersQuery.data);
  useEffect(() => {
    if (preferredWorker !== undefined || !workersLoaded) return;
    const connected = (label: string | null | undefined) => (label && workers.some((worker) => worker.label === label && workerSelectable(worker)) ? label : null);
    setPreferredWorker(connected(payload.worker) ?? connected(project.launchWorkerLabel) ?? connected(lastLaunch.workerLabel));
  }, [preferredWorker, workersLoaded, workers, payload.worker, project.launchWorkerLabel, lastLaunch.workerLabel]);
  const [workerChoice, setWorkerChoice] = useState<string | null>(null);
  const workerLabel = entry?.workerLabel ?? workerChoice ?? preferredWorker ?? null;
  if (payload.worker && workersLoaded && !entry) {
    const asked = workers.find((worker) => worker.label === payload.worker);
    if (!asked) notices.push(`The link asks for the worker ${payload.worker}, which is not one of your workers.`);
    else if (!workerSelectable(asked))
      notices.push(asked.live && !asked.updateRequired && asked.notTakingWork
        ? `The link asks for the worker ${payload.worker}, which is connected but takes no work (${asked.notTakingWork.reasonText}). A launch needs a worker that takes work, so choose another one or wait until it takes work again.`
        : `The link asks for the worker ${payload.worker}, which ${asked.updateRequired ? "needs an update" : "isn't connected"}. A launch needs a connected worker, so choose another one or connect it.`);
  }
  // The browser the session uses, as in New Chat; null: the account's default.
  const [browserId, setBrowserId] = useState<string | null>(null);

  // Sharing: a branch or project already shared with a team covers
  // this session too, so the dialog offers no choice then. A new branch can
  // only be covered by a project share.
  const teamsQuery = api.listTeams.useQuery({ queryKey: ["listTeams"], queryData: {} });
  const teams = teamsQuery.data?.status === 200 ? teamsQuery.data.payload.teams : [];
  const sharesTarget: ShareTarget = plan?.type === "existing" ? { kind: "branch", projectId: project.id, branchName: plan.name } : { kind: "project", projectId: project.id, projectSlug: project.slug };
  const sharesQuery = useTargetShares(sharesTarget, Boolean(plan));
  const existingShares = sharesQuery.data?.status === 200 ? sharesQuery.data.payload.shares.filter((share) => share.kind === "branch" || share.kind === "project") : null;
  const sharesKnown = Boolean(existingShares) || sharesQuery.isError;
  // A launch started with its own share keeps showing that one.
  const entryShare = entry?.launch?.share ?? null;
  const alreadyShared = Boolean(existingShares?.length) && !entryShare;
  const linkTeam = payload.share ? teams.find((team) => team.slug === payload.share!.team.toLowerCase()) : undefined;
  // undefined: the link's proposal stands; null: the user chose not to share.
  const [shareChoice, setShareChoice] = useState<Share | null | undefined>(undefined);
  const proposed: Share | null = entry ? entryShare : alreadyShared ? null
    : shareChoice !== undefined ? shareChoice : linkTeam && payload.share ? { team: linkTeam.slug, scope: payload.share.scope } : null;
  // A team without the Team plan shares single sessions, and only so many at a time: the launch shares this session
  // alone with it, whatever the link asks for, and with no room left the session starts without being shared.
  const { limitOf, known: limitsKnown } = useTeamShareLimits(null, Boolean(plan) && !entry);
  const limit = proposed && !entry ? limitOf(proposed.team) : null;
  const share: Share | null = limit && proposed ? (limit.full ? null : { team: proposed.team, scope: "session" }) : proposed;
  const uncoveredLinkTeam = alreadyShared && payload.share && !existingShares!.some((existing) => existing.team.slug === payload.share!.team.toLowerCase()) ? payload.share.team : null;
  if (payload.share && teamsQuery.data && !linkTeam && !alreadyShared && !entry)
    notices.push(`The link asks to share the chat with the team ${payload.share.team}, which you aren't a member of, so nothing is shared unless you choose a team.`);

  // Whether Unicode assigns every code point is the server's to say: its tables may be newer than this browser's, so
  // the dialog shows that predicate (`unassignedNote`) without blocking Start.
  const nameProblem = plan?.type === "new" ? branchNameProblem(plan.name, { unassigned: false }) : null;
  const unassignedNote = plan?.type === "new" && !nameProblem ? unassignedCodePointsProblem(plan.name) : null;
  // The server refuses a name another branch's checkout would share or nest with where a file system ignores case.
  const nameConflict = plan?.type === "new" && !nameProblem && !branches.includes(plan.name) ? branchNameConflict(plan.name, branches) : null;
  // A name storage can't keep yet: the server would refuse the branch (storage_upgrade_required).
  const storageRefusal = plan?.type === "new" && !nameProblem && !nameConflict ? storageNameRefusal(plan.name, storageTakesAnyName) : null;
  const branchError = !plan || entry ? null
    : plan.type === "existing" ? (branches.includes(plan.name) ? null : "Choose an existing branch.")
      : nameProblem ? `The name ${nameProblem}.`
        : branches.includes(plan.name) ? "That branch already exists. Choose Existing branch or another name."
          : queuedNames.includes(plan.name) ? "A message in New Chat's queue is about to create a branch of that name. Choose another name."
            : nameConflict ? `${branchNameConflictReason(plan.name, nameConflict)}. Choose another name.`
              : storageRefusal ? storageRefusal
                : plan.sourceType === "remote" ? (isBranchName(plan.remote, { unassigned: false }) ? null : "Name the remote branch to start from.")
                  : branches.includes(plan.worktree) ? null : `Choose the ${PRODUCT_NAME} branch to start from.`;
  // A launch started keeps its project, branch, worker and share.
  const locked = sending || Boolean(entry);
  // While no branch of the repository can be the source, Repository branch says why (its title, and a tap's line under
  // the switch); nothing to say once the launch started, when the switch shows what the queue entry was given.
  const remoteStatus = repositorySource.state === "unavailable" && !locked ? repositorySource.status : null;
  // A repository branch chosen while the remote was connected, which stopped being connected meanwhile: the source is
  // an r5d branch again, and the line under the switch names the repository branch and says why, as in New branch.
  useEffect(() => {
    if (!remoteStatus || plan?.type !== "new" || plan.sourceType !== "remote") return;
    setPlan({ ...plan, sourceType: "worktree" });
    setRemoteNote({ branch: plan.remote.trim() || null });
  }, [remoteStatus, plan]);
  // The line names the repository branch taken away, else the one the link names, and shows with the source switch.
  const noteBranch = remoteNote?.branch ?? unreadRemote;
  const noteShown = Boolean(remoteStatus) && plan?.type === "new" && (Boolean(remoteNote) || Boolean(unreadRemote));
  const ready = !entry && Boolean(plan) && !branchError && sharesKnown && (!proposed || limitsKnown);
  // The branch whose AGENTS.md and skills the session starts with, for the
  // composer's context panel: an existing branch, or a new branch's r5d
  // source; the default branch for a new branch from the remote.
  const contextBranchName = plan?.type === "existing" && branches.includes(plan.name) ? plan.name
    : plan?.type === "new" && plan.sourceType === "worktree" && branches.includes(plan.worktree) ? plan.worktree : defaultBranch;

  /**
   * Start chat: the first message goes to New Chat's queue, with where it goes and the link's work items and
   * share. The queue creates a new branch first, then the session on it (named after the work items and shared with
   * the team), waits for the worker, uploads the attachments and sends; the dialog shows the entry from here on.
   */
  const enqueue = async (submission: NewChatSubmission) => {
    if (!plan) throw new Error("Choose the branch first.");
    const bytes = launchMessageBytes(submission.message);
    if (bytes > MAX_LAUNCH_MESSAGE_BYTES)
      throw new Error(`The first message is too long (${Math.ceil(bytes / 1000)} KB of at most ${MAX_LAUNCH_MESSAGE_BYTES / 1000} KB). Shorten it, or attach long content as a file.`);
    // Only what identifies the items: a snapshot stays in the dialog unless the user pastes it into the message.
    const launch: ChatLaunch = { workItems: items.map(({ snapshot: _snapshot, ...item }) => workItemOf(item)), ...(share ? { share } : {}) };
    const where = { project: { id: project.id, slug: project.slug }, branchName: plan.name, launch };
    const destination: NewChatDestination = plan.type === "existing" ? where : {
      ...where,
      newBranch: { source: plan.sourceType === "remote" ? { type: "remote", branchName: plan.remote.trim() } : { type: "worktree", branchName: plan.worktree }, workingTree: "clean" },
    };
    const id = await enqueueNewChat({ ...submission, browserId }, destination);
    saveLaunchSelection({ selection: modelSelectionOf(submission) ?? null, workerLabel: submission.workerLabel });
    onEnqueued(id);
    return id;
  };

  return (
    <>
      <section className="space-y-2" aria-labelledby="launch-branch-heading">
        <h3 id="launch-branch-heading" className="text-sm font-medium">Branch</h3>
        {!plan ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Checking the project's branches…</p>
        ) : (
          <fieldset disabled={locked} className="space-y-3">
            <legend className="sr-only">Branch for the chat</legend>
            <div className="inline-flex rounded-md border bg-background p-0.5" role="radiogroup" aria-label="Branch type">
              {(["new", "existing"] as const).map((type) => (
                <button key={type} type="button" role="radio" aria-checked={plan.type === type}
                  onClick={() => {
                    // An existing branch holds other chats' work: share only this chat by default.
                    if (type === "existing" && plan.type !== "existing" && share) setShareChoice({ team: share.team, scope: "session" });
                    setPlan(type === "existing" ? { type: "existing", name: branches.includes(plan.name) ? plan.name : defaultBranch }
                    : { type: "new", name: plan.type === "new" ? plan.name : promptBranch || suggestLaunchBranchName(items, takenNames, kindOf), sourceType: "worktree", worktree: defaultBranch, remote: "" });
                  }}
                  className={cn("rounded px-2.5 py-1 text-xs transition-colors", plan.type === type ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {type === "new" ? "New branch" : "Existing branch"}
                </button>
              ))}
            </div>
            {plan.type === "existing" ? (
              <Select value={plan.name} onValueChange={(name) => setPlan({ type: "existing", name })}>
                <SelectTrigger aria-label="Existing branch" className="w-full"><SelectValue placeholder="Choose a branch" /></SelectTrigger>
                <SelectContent>{branches.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
              </Select>
            ) : (
              <div className="space-y-3">
                <div className="grid gap-1.5">
                  <label htmlFor="launch-branch-name" className="text-xs font-medium text-muted-foreground">Name</label>
                  <Input id="launch-branch-name" value={plan.name} maxLength={BRANCH_NAME_MAX_BYTES} onChange={(event) => setPlan({ ...plan, name: event.target.value })} className="font-mono text-sm" />
                </div>
                <div className="grid gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">Start from</span>
                    <div className="inline-flex rounded-md border bg-background p-0.5" role="radiogroup" aria-label="Start from">
                      {(["worktree", "remote"] as const).map((type) => {
                        // While no branch of the repository can be the source, its option stays in view, greyed: its
                        // title says why, and so does a tap, under the switch, with where to fix it.
                        const unavailable = type === "remote" && !remoteConnected;
                        return (
                          <button key={type} type="button" role="radio" aria-checked={plan.sourceType === type}
                            aria-disabled={unavailable || undefined}
                            aria-describedby={unavailable && noteShown ? "launch-remote-note" : undefined}
                            title={unavailable && remoteStatus ? repositorySourceTitle(remoteStatus) : undefined}
                            onClick={() => {
                              if (!unavailable) setPlan({ ...plan, sourceType: type });
                              else if (remoteStatus) setRemoteNote((note) => note ?? { branch: null });
                            }}
                            className={cn(
                              "rounded px-2 py-0.5 text-xs transition-colors disabled:opacity-40",
                              plan.sourceType === type ? "bg-primary text-primary-foreground" : unavailable ? "cursor-default text-muted-foreground" : "text-muted-foreground hover:text-foreground",
                              unavailable && "opacity-40",
                            )}>
                            {type === "worktree" ? `${PRODUCT_NAME} branch` : "Repository branch"}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {/* Its Repository settings link opens a new tab: in this one it would leave the launch, and the choices
                      made in this dialog with it. */}
                  {noteShown && remoteStatus ? (
                    <RepositorySourceNote id="launch-remote-note" projectId={project.id} status={remoteStatus} branch={noteBranch} newTab />
                  ) : null}
                  {plan.sourceType === "worktree" ? (
                    <Select value={plan.worktree} onValueChange={(worktree) => setPlan({ ...plan, worktree })}>
                      <SelectTrigger aria-label={`${PRODUCT_NAME} branch to start from`} className="w-full"><SelectValue placeholder="Choose a branch" /></SelectTrigger>
                      <SelectContent>{branches.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
                    </Select>
                  ) : (
                    <Input aria-label="Repository branch to start from" value={plan.remote} onChange={(event) => setPlan({ ...plan, remote: event.target.value })} placeholder="feature/from-a-pull-request" className="font-mono text-sm" />
                  )}
                  <p className="text-xs text-muted-foreground">
                    {plan.sourceType === "worktree"
                      ? `A clean branch from ${plan.worktree}'s last commit, created before the chat when you start it.`
                      : `Created from origin/${plan.remote.trim() || "<branch>"} before the chat when you start it; it starts clean at its tip.${plan.remote.trim() && plan.remote.trim() !== plan.name ? ` Pushes go to ${plan.name} on the remote, not ${plan.remote.trim()}.` : ""}`}
                  </p>
                </div>
              </div>
            )}
            {branchError ? <p className="text-xs text-destructive">{branchError}</p> : null}
            {!branchError && unassignedNote ? <p className="text-xs text-destructive">{unassignedCodePointsNote(unassignedNote)}</p> : null}
          </fieldset>
        )}
      </section>

      {plan && (existingShares?.length || teams.length > 0 || payload.share || entryShare) ? (
        <section className="space-y-2" aria-labelledby="launch-share-heading">
          <h3 id="launch-share-heading" className="text-sm font-medium">Share</h3>
          {!sharesKnown && !entry ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Checking how the {plan.type === "existing" ? "branch and project are" : "project is"} shared…</p>
          ) : alreadyShared ? (
            <ExistingShares shares={existingShares!} uncoveredTeam={uncoveredLinkTeam} />
          ) : (
            <fieldset disabled={locked} className="space-y-2">
              <legend className="sr-only">Share the chat read-only with a team</legend>
              <Select value={share?.team ?? "none"} onValueChange={(team) => setShareChoice(team === "none" ? null : { team, scope: proposed?.scope ?? payload.share?.scope ?? "branch" })}>
                <SelectTrigger aria-label="Team to share with" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Don't share</SelectItem>
                  {teams.map((team) => <SelectItem key={team.id} value={team.slug}>{team.name} (/t/{team.slug})</SelectItem>)}
                  {/* A launch started before the team list loaded still names its team. */}
                  {share && !teams.some((team) => team.slug === share.team) ? <SelectItem value={share.team}>/t/{share.team}</SelectItem> : null}
                </SelectContent>
              </Select>
              {limit?.full ? (
                <p role="status" className="flex gap-1.5 text-xs">
                  <AlertTriangle className="mt-0.5 size-3 shrink-0 text-amber-600" aria-hidden="true" />
                  <span>
                    {teamSharesText(limit.team.name, limit.shared, limit.limit)}, so this chat isn't shared with it.{" "}
                    <a href={teamMembersPath(limit.team.slug)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline hover:text-foreground">
                      Members and shares<ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  </span>
                </p>
              ) : limit ? (
                <TeamShareCount limit={limit} />
              ) : null}
              {share && !limit ? (
                <div className="inline-flex flex-wrap rounded-md border bg-background p-0.5" role="radiogroup" aria-label="What to share">
                  {(["session", "branch", "project"] as const).map((scope) => (
                    <button key={scope} type="button" role="radio" aria-checked={share.scope === scope} onClick={() => setShareChoice({ team: share.team, scope })}
                      className={cn("rounded px-2.5 py-1 text-xs transition-colors", share.scope === scope ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                      {SHARE_SCOPE_LABELS[scope]}
                    </button>
                  ))}
                </div>
              ) : null}
              <p className="text-xs text-muted-foreground">
                {share ? "The team's members can read the whole transcript, including tool output, and follow it live. They can send it messages only when you give them prompt access. " : ""}
                A tracker shows the chat's status only while the chat is shared with the tracker's team.
              </p>
              {sharesQuery.isError ? <p className="text-xs text-muted-foreground">{PRODUCT_NAME} couldn't check whether the branch or project is shared already.</p> : null}
            </fieldset>
          )}
        </section>
      ) : null}

      <section className="space-y-2" aria-labelledby="launch-message-heading">
        <h3 id="launch-message-heading" className="text-sm font-medium">First message</h3>
        {entry ? (
          // The message is in New Chat's queue: its progress, and on a failure Retry, Copy message and Move to drafts.
          <NewChatQueueList ids={[entry.id]} onMoveToDrafts={onMoveToDrafts} />
        ) : modelProviders && branchesQuery.data ? (
          <>
            <NewConversationPrompt
              target={{ type: "project", projectId: project.id, branchName: defaultBranch }}
              composer={{
                ready,
                draftOwner: launchDraftOwner(link.id),
                workerLabel,
                onWorkerChange: setWorkerChoice,
                browserId,
                onBrowserChange: setBrowserId,
                onSendingChange: setSending,
                onDraftChange: setDraftMessage,
                enqueue,
                launch: { initialMessage, initialSelection: preselected, sendLabel: "Start chat", contextBranchName },
              }}
            />
            <p className="text-xs text-muted-foreground">Enter adds a line; Ctrl/⌘+Enter starts the chat.</p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground" role="status">{providersQuery.isError ? `${PRODUCT_NAME} couldn't load the model providers. Reload to try again.` : "Loading…"}</p>
        )}
      </section>

      {notices.length ? (
        <ul className="space-y-1 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
          {notices.map((notice) => <li key={notice} className="flex gap-1.5"><AlertTriangle className="mt-0.5 size-3 shrink-0 text-amber-600" aria-hidden="true" />{notice}</li>)}
        </ul>
      ) : null}
      {/* Once the message is queued, its entry says where it goes and how far it got (a failed entry has no session). */}
      {entry ? null : (
        <p className="text-[11px] text-muted-foreground">
          The chat starts in {project.slug} on {plan?.name ?? "…"}{items.length ? `, linked to ${items.map((item) => item.label).join(", ")}` : ""}.
        </p>
      )}
    </>
  );
}

/** How a branch or project already shared with a team covers the chat. */
function ExistingShares({ shares, uncoveredTeam }: { shares: ReadonlyArray<{ id: string; kind: ShareScope; team: { slug: string; name: string } }>; uncoveredTeam: string | null }) {
  return (
    <div className="space-y-2 rounded-md border p-3 text-sm">
      <ul className="space-y-1">
        {shares.map((share) => (
          <li key={share.id}>
            Shared with team <span className="font-medium">{share.team.name}</span>: {share.kind === "branch" ? "all chats on this branch" : "all chats in this project"}.{" "}
            <a href={teamMembersPath(share.team.slug)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-xs text-muted-foreground underline hover:text-foreground">
              Members and shares<ExternalLink className="size-3" aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        This chat is shared the same way, so the launch adds no share. The share's owner or an admin of the team can revoke it on the team's Members and
        shares page.
      </p>
      {uncoveredTeam ? (
        <p className="flex gap-1.5 text-xs">
          <AlertTriangle className="mt-0.5 size-3 shrink-0 text-amber-600" aria-hidden="true" />
          The link asks to share the chat with the team {uncoveredTeam}. That team won't see this chat, so its tracker won't show the chat's status.
        </p>
      ) : null}
    </div>
  );
}

