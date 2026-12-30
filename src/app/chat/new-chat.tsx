import { CircleDashed, FolderOpen, GitBranch, GitPullRequest, Info, MessageSquareDashed, X } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Link, useNavigate } from "@richie-router/react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { authClient } from "@/platform-lib/auth-client";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { TOUCH_SWITCH } from "@/app/settings/settings-ui";
import { NewBranchDialog, type NewBranchChoice } from "@/app/components/new-branch-dialog";
import { LoadingLine, NewChatTargetPicker, type LeadingTargetChoice, type TargetChoice, type TargetChoiceGroup } from "./new-chat-target-picker";
import { draftBranchName } from "../branch-name";
import { APP_ROUTE_PATHS, resolveRoutePath } from "../route-paths";
import { NewConversationPrompt } from "./prompt";
import { rememberModelSelection } from "./last-model-selection";
import type { ComposerChoice } from "./prompt-target";
import { promptWorkers } from "./worker-selection";
import { createNewChatDraftId, loadTabNewChatDraftId, loadTabNewChatWorker, newChatDraftOwner, newChatDraftTarget, saveTabNewChatDraftId, saveTabNewChatWorker, takeMovedNewChatDraft, type MovedNewChatDraft, type NewChatDraftSummary } from "./new-chat-drafts";
import { NewChatDraftChips } from "./new-chat-drafts-view";
import { discardComposerDraft, type ChatDraftTarget } from "./draft-storage";
import { SHARE_SCOPE_LABELS, type ChatLaunch } from "./chat-launch";
import { WorkItemLinks } from "@/app/components/WorkItemLinks";
import { forgetNewChatSelectionChosen, loadNewChatFolder, loadNewChatSelection, NEW_CHAT_SELECTION_EVENT, newChatSelectionChosen, saveNewChatFolder, saveNewChatSelection, resolveNewChatBranch, type NewChatSelection } from "./new-chat-selection";
import { FolderGlyph } from "@/app/folders/FolderGlyph";
import { useFolderTree } from "@/app/folders/folders";
import { folderColor, holdsChatOf } from "../../../shared/sidebar-folders";
import { enqueueNewChat, newChatQueueSnapshot, subscribeNewChatQueue, type NewChatBranchSource, type NewChatSubmission } from "./new-chat-queue";
import { StartedChats } from "./started-chats-view";
import { ProjectHistoryNotice } from "@/app/components/ProjectHistoryNotice";
import { ProjectAccount } from "@/app/project/ProjectAccount";
import { inDesktop } from "@/app/desktop/bridge";
import { BrowserOnlyNote } from "@/app/desktop/browser-only-pages";
import { repositoryViewQueryKey } from "@/app/components/SshRemoteSetup";
import { setOpenChatWhenSent, useOpenChatWhenSent } from "./new-chat-open-when-sent";
import "./composer.css";
import { useNewChatTools } from "../webmcp/new-chat-tools";
import { isArchivedProject } from "@/app/archive/archive-model";
import { projectIcons } from "@/app/sidebar/project-icons";
import { ProjectTile } from "@/app/sidebar/ProjectTile";
import { looksLikeLink, useRemoteBranchLink, useRemoteBranchRead, useRemoteBranches } from "@/app/branch/remote-branches-data";
import { shortRelativeTime } from "@/app/teams/team-ui";
import { PRODUCT_NAME } from "@/app/product-name";
import { capitalized } from "@/app/branch/branch-review";
import type { SessionTarget } from "../../../shared/session-target";
import { useDocumentTitle } from "@/app/document-title";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";

/** The branch menu's value for a new branch chosen for the next chat (not a branch name: names have no colon). */
const NEW_BRANCH_VALUE_PREFIX = "new:";
import { ForkTrustDialog } from "@/app/branch/ForkTrustDialog";

/** The branch menu's value for a branch only on the remote, and for what a pasted link names. */
const REMOTE_VALUE_PREFIX = "remote:";
const LINK_VALUE = "link:";

/** The project menu's value for no project, a workspace chat (not a project's id: those are UUIDs). */
const NO_PROJECT_VALUE = "no-project";
/** The project menu's first choice: no project, so the next chat is a workspace chat. */
const NO_PROJECT_CHOICE: LeadingTargetChoice = {
  value: NO_PROJECT_VALUE,
  label: "No project",
  description: "A chat without a project, in Chats",
  icon: CircleDashed,
  keywords: "chats workspace none",
};

/** A new branch for the next chat: one the New branch dialog chose, or a branch only on the remote continued
 * under its own name (a fork's pull request: under the name r5d proposes), created from the remote when the message
 * is sent. */
type ChosenNewBranch = Omit<NewBranchChoice, "source"> & { source: NewChatBranchSource; trust?: "fork" };

/** Whether a chosen new branch continues a remote branch (the same name, or a fork's pull request). */
const continuesRemote = (choice: ChosenNewBranch) => choice.source.type === "remote" && (choice.source.branchName === choice.branchName || !!choice.source.pullRequest);

/**
 * New Chat. Its composer hands each message to the first-message queue
 * under it (new-chat-queue.ts), which creates the branch and the chat,
 * waits for the worker, uploads the files and sends, while the composer is
 * free for the next chat; a sent message becomes a row of the chats the user
 * started, which are there on each of their devices (started-chats-view.tsx),
 * or, with Open chat when sent (new-chat-open-when-sent.ts), the chat opens.
 * Create empty chat hands the queue a chat without a message: it is created
 * where the composer's message would go, and no agent starts.
 * A new branch chosen here is created by its message's queue entry. No
 * project (the project menu's first choice, or × beside it) makes the next
 * chat a workspace chat, in the account's workspace. What is
 * written here is one of New Chat's drafts in this browser, each a chip under
 * the composer (new-chat-drafts.ts); a message the queue could not start comes
 * back as one with Move to drafts. The heading, the menus and the
 * composer keep their place on the page: the drafts and the queue hang below
 * them, so a chip that comes or goes never moves the composer, and dismissing
 * a sent message brings the next one's × under the pointer.
 *
 * The projects of the user's teams are in the project menu too. A chat started
 * in one belongs to the team: it runs on the team's workers, and a line under
 * the menus says that everyone in the team writes in it.
 */
export function NewChatPage() {
  useDocumentTitle("New chat");
  const projects = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  // The draft this tab edits: a reload, or coming back to New Chat in this tab, opens it again; a new tab starts one.
  const [draftId, setDraftId] = useState(() => loadTabNewChatDraftId() ?? createNewChatDraftId());
  useEffect(() => saveTabNewChatDraftId(draftId), [draftId]);
  const [selection, setSelection] = useState(loadNewChatSelection);
  const [folderId, setFolderId] = useState(loadNewChatFolder);
  // No project: the next chat is a workspace chat, without a project or branch.
  const workspace = selection.workspace === true;
  const selectedProjectId = selection.workspace ? "" : selection.projectId;
  // A new branch for the next chat: created when its message is sent. It belongs to the draft it was chosen
  // for, which remembers it, so a reload keeps it and another draft doesn't take it. A choice made elsewhere since (New
  // chat on a branch, a project's `+`: `chooseNewChatSelection`) leaves it out, as it does while New Chat is open.
  const [newBranch, setNewBranch] = useState<{ projectId: string; choice: ChosenNewBranch } | null>(() => {
    if (newChatSelectionChosen()) return null;
    const target = newChatDraftTarget(draftId);
    return target && !target.workspace && target.newBranch && target.projectId === selectedProjectId ? { projectId: target.projectId, choice: target.newBranch } : null;
  });
  // New Chat took that choice.
  useEffect(() => forgetNewChatSelectionChosen(), []);
  // A launch link's work items and share: a launch's message the queue could not start and that
  // came back as this draft (Move to drafts) keeps them, and its chat is created with them. They belong to the draft
  // and its project, like a new branch.
  const [launch, setLaunch] = useState<{ projectId: string; launch: ChatLaunch } | null>(() => {
    const target = newChatDraftTarget(draftId);
    return target && !target.workspace && target.launch && target.projectId === selectedProjectId ? { projectId: target.projectId, launch: target.launch } : null;
  });
  // The account's default worker until another one is chosen here. The tab remembers the choice, so leaving New Chat
  // (for a worker's shell, say) and coming back keeps it; a new tab starts with the default. A team's project has the
  // team's workers, so each account has its own choice: the user's own under "", a team's under its slug.
  const [restoredWorker] = useState(loadTabNewChatWorker);
  const [chosenWorkers, setChosenWorkers] = useState<Readonly<Record<string, string | null>>>({ "": restoredWorker });
  const ownWorker = chosenWorkers[""] ?? null;
  useEffect(() => saveTabNewChatWorker(ownWorker), [ownWorker]);
  // A remembered worker that was removed meanwhile gives way to the default. Only the remembered one: a worker just
  // added here may not be listed yet.
  const workersQuery = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {}, enabled: restoredWorker !== null });
  const restoredWorkerGone =
    restoredWorker !== null && !workersQuery.isFetching && workersQuery.data?.status === 200 && !promptWorkers(workersQuery.data.payload, workersQuery).some((worker) => worker.label === restoredWorker);
  useEffect(() => {
    if (restoredWorkerGone) setChosenWorkers((current) => (current[""] === restoredWorker ? { ...current, "": null } : current));
  }, [restoredWorker, restoredWorkerGone]);
  // A draft opened from its chip, or started with New draft, takes the focus.
  const [focusedDraft, setFocusedDraft] = useState<string | null>(null);
  // The browser the next chats use; null: the account's default.
  const [browserId, setBrowserId] = useState<string | null>(null);
  // The model and the worker the composer shows, which an empty chat is created with; null until it knows them.
  const [composerChoice, setComposerChoice] = useState<ComposerChoice | null>(null);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  // What the branch menu's field holds: the remote's branches are found by it, and a pasted link names one.
  const [branchQuery, setBranchQuery] = useState("");
  const branchTrigger = useRef<HTMLButtonElement>(null);
  const [branchDialog, setBranchDialog] = useState<{ projectId: string; source: string; name: string } | null>(null);
  const queue = useSyncExternalStore(subscribeNewChatQueue, newChatQueueSnapshot, newChatQueueSnapshot);
  const navigate = useNavigate();
  const phone = useSidebarLayout() === "phone";
  const openWhenSent = useOpenChatWhenSent();
  // The messages this page sent and the empty chats it created while it is open, until each is done or leaves the queue
  // (Remove, Move to drafts).
  // With Open chat when sent on when one is done, its chat opens; once New Chat is left, the others stay links in the
  // queue, and a message another tab or page sent never opens here. On a phone the chat takes New Chat's place, so that
  // the way back leads to where New Chat was opened from rather than to an empty composer.
  const sentHere = useRef(new Set<string>());
  useEffect(() => {
    for (const id of sentHere.current) {
      const entry = queue.entries.find((candidate) => candidate.id === id);
      if (entry && entry.status !== "done") continue;
      sentHere.current.delete(id);
      if (!entry || !openWhenSent) continue;
      if (entry.project) void navigate({ to: APP_ROUTE_PATHS.branchChat, params: { projectId: entry.project.id, branchName: entry.branchName, sessionId: entry.id }, replace: phone });
      else void navigate({ to: APP_ROUTE_PATHS.workspaceChat, params: { sessionId: entry.id }, replace: phone });
      return;
    }
  }, [navigate, openWhenSent, phone, queue.entries]);
  // Project updatedAt already reflects its latest visible session, rather than
  // repository metadata. Sort here without changing other catalog consumers.
  // An archived project takes no new conversation.
  // A team's own chats start in the browser alone (browser-only-pages.tsx).
  const availableProjects = useMemo(() => (projects.data?.payload ?? []).filter((project) => !isArchivedProject(project) && !(inDesktop && project.team)).sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.slug.localeCompare(b.slug),
  ), [projects.data]);
  const icons = useMemo(() => projectIcons(projects.data?.payload ?? []), [projects.data]);
  // A team's project chosen elsewhere, such as in its row's menu: none of one's own takes its place.
  const inBrowserOnly = (inDesktop && !workspace && projects.data?.payload.find((project) => project.id === selectedProjectId)?.team) || null;
  const projectId = workspace || inBrowserOnly ? "" : availableProjects.some((project) => project.id === selectedProjectId) ? selectedProjectId : availableProjects[0]?.id ?? "";
  const project = availableProjects.find((candidate) => candidate.id === projectId);
  const team = project?.team ?? null;
  const account = team?.slug ?? "";
  const workerLabel = chosenWorkers[account] ?? null;
  const setWorkerLabel = useCallback((label: string) => setChosenWorkers((current) => ({ ...current, [account]: label })), [account]);
  const branches = api.getProjectBranches.useQuery({
    queryKey: ["getProjectBranches", projectId],
    queryData: { params: { projectId } },
    enabled: !!projectId,
  });
  const availableBranches = useMemo(() => (branches.data?.payload.branches ?? []).filter((branch) => !branch.deletion).sort(
    (a, b) => Date.parse(b.lastSessionAt ?? b.createdAt) - Date.parse(a.lastSessionAt ?? a.createdAt) || a.branchName.localeCompare(b.branchName),
  ), [branches.data]);
  // A project without branches may have no history yet: its remote's repository isn't imported
  // (its setup waits for Check access, then Import repository, or its import runs or failed), or it has no remote at
  // all. Then there is no branch to start on, nor one to create a branch from: New Chat offers none and says where the
  // repository stands (ProjectHistoryNotice), following it until the import gives the project its first branch.
  const withoutBranches = !!projectId && !!branches.data && !branches.isError && availableBranches.length === 0;
  const repository = api.getProjectRepoConnection.useQuery({
    queryKey: repositoryViewQueryKey(projectId),
    queryData: { params: { projectId } },
    enabled: withoutBranches,
    refetchInterval: (current) => (current.state.data?.payload.initialized === false ? 5000 : false),
  });
  const repositoryView = withoutBranches && repository.data?.status === 200 ? repository.data.payload : null;
  // Until the repository view says, a project without branches is taken to have no history (nothing is offered to
  // create a branch from); one that can't be read falls back to the branch menu.
  const awaitingHistory = withoutBranches && (repositoryView ? !repositoryView.initialized : !repository.isError);
  const refetchBranches = branches.refetch;
  const historyArrived = withoutBranches && repositoryView?.initialized === true;
  // The import gave the project its first branch: list it.
  useEffect(() => {
    if (historyArrived) void refetchBranches();
  }, [historyArrived, refetchBranches]);
  const selectionDisabled = sending || !!branchDialog;
  const selectedBranch = selection.workspace ? "" : resolveNewChatBranch(selection.branchName, availableBranches, branches.data?.payload.primaryBranch);
  const chosenNewBranch = newBranch?.projectId === projectId ? newBranch.choice : null;
  const chosenLaunch = launch?.projectId === projectId ? launch.launch : null;
  // New branches that queued messages are about to create: taken for the next one.
  const reservedNames = useMemo(
    () => queue.entries.filter((entry) => !!projectId && entry.project?.id === projectId && entry.newBranch && entry.status !== "done").map((entry) => entry.branchName),
    [projectId, queue.entries],
  );
  // The branch menu offers a new branch named after the draft's opening words,
  // unique among the project's branches, those being created and those queued,
  // and the archived ones, whose names stay reserved.
  const suggestedBranchName = useMemo(() => !branchMenuOpen || !branches.data ? undefined : draftBranchName(draft, [
    ...branches.data.payload.branches.map((branch) => branch.branchName),
    ...(branches.data.payload.creations ?? []).map((operation) => operation.branchName),
    ...(branches.data.payload.archived ?? []).map((branch) => branch.branchName),
    ...reservedNames,
  ]) ?? undefined, [branchMenuOpen, branches.data, draft, reservedNames]);
  // A workspace chat needs no project or branch.
  const targetReady =
    workspace || (!branchDialog && !projects.isError && !!project && !branches.isError && !branches.isLoading && !awaitingHistory && (!!chosenNewBranch || !!selectedBranch));
  // The composer's models and context preview are those of the branch the chat starts from.
  const composerBranch = chosenNewBranch?.source.type === "worktree" ? chosenNewBranch.source.branchName : selectedBranch;
  // Where the composer's draft goes, which the draft remembers (new-chat-drafts.ts); null until the project's
  // branches are known, so a draft keeps the last one while they load. No project needs nothing loaded.
  const composerDraftTarget = useMemo<ChatDraftTarget | null>(
    () =>
      workspace
        ? { workspace: true }
        : projectId && branches.data && (selectedBranch || chosenNewBranch)
          ? { projectId, branchName: selectedBranch, ...(chosenNewBranch ? { newBranch: chosenNewBranch } : {}), ...(chosenLaunch ? { launch: chosenLaunch } : {}) }
          : null,
    [branches.data, chosenLaunch, chosenNewBranch, projectId, selectedBranch, workspace],
  );
  // The composer's place for a workspace chat: the account's workspace (its owner is the signed-in account).
  const ownerUserId = authClient.useSession().data?.user.id;
  const composerTarget: SessionTarget | null = workspace
    ? ownerUserId
      ? { type: "workspace", ownerUserId, rootProfile: "visible_projects" }
      : null
    : projectId && composerBranch
      ? { type: "project", projectId, branchName: composerBranch }
      : null;

  // Only on <remote>: the remote's newest branches not merged after the project's own, and
  // with a query every one whose name has it; a pasted link names its branch. Read while the branch menu is open.
  const hasRemote = !!project?.repositoryConnectionSummary.connected && project.repositoryConnectionSummary.status === "active";
  const remoteQuery = useDeferredValue(branchQuery.trim());
  const remoteLink = looksLikeLink(remoteQuery);
  const remoteOpen = branchMenuOpen && hasRemote && !!projectId;
  useRemoteBranchRead(projectId, remoteOpen);
  const remoteList = useRemoteBranches(projectId, {
    filter: remoteQuery && !remoteLink ? "all" : "not_merged",
    ...(remoteQuery && !remoteLink ? { q: remoteQuery } : {}),
    limit: remoteQuery ? 20 : 5,
    enabled: remoteOpen,
  });
  const remoteLinkQuery = useRemoteBranchLink(projectId, remoteQuery, remoteOpen && remoteLink);
  const remotePayload = remoteList.data?.status === 200 ? remoteList.data.payload : undefined;
  const remoteName = remotePayload?.remote?.name ?? "the remote";
  const linkResult = remoteLinkQuery.data?.status === 200 ? remoteLinkQuery.data.payload : undefined;
  const ownNames = useMemo(() => new Set(availableBranches.map((branch) => branch.branchName)), [availableBranches]);
  const remoteGroups = useMemo((): TargetChoiceGroup[] => {
    if (!remoteOpen) return [];
    if (remoteLink) {
      const target = linkResult?.branch;
      const review = linkResult?.review;
      const heading = review ? `${review.noun.charAt(0).toUpperCase()}${review.noun.slice(1)} ${review.label}` : "Link";
      const choices: TargetChoice[] = target
        ? [{
            value: `${LINK_VALUE}${target.name}`,
            label: review?.title ?? target.name,
            // A fork's pull request r5d has a branch of already (added before) picks that branch, as any other.
            description: target.fork && !target.inR5d
              ? `${target.fork.repository}:${target.fork.branch} · starts ${target.name} here: pushes go there, not to the pull request`
              : [review ? target.name : null, review?.author, review?.state ? capitalized(review.state) : null, target.inR5d === "live" ? `in ${PRODUCT_NAME}` : null].filter(Boolean).join(" · ") || undefined,
            reason: target.inR5d === "archived" ? `Your ${target.name} is archived: unarchive it on the project's Branches page.` : null,
          }]
        : [];
      const status = remoteLinkQuery.isPending ? <LoadingLine>Looking up the link…</LoadingLine>
        : remoteLinkQuery.isError ? apiErrorMessage(remoteLinkQuery.error, "The link could not be looked up.")
        : linkResult?.problem ?? undefined;
      return [{ heading, choices, status, icon: review ? GitPullRequest : GitBranch }];
    }
    const choices: TargetChoice[] = (remotePayload?.branches ?? []).filter((branch) => !ownNames.has(branch.name)).map((branch) => {
      const when = branch.commit?.date ? shortRelativeTime(branch.commit.date) : null;
      const who = branch.commit?.login ?? branch.commit?.author ?? null;
      return {
        value: `${REMOTE_VALUE_PREFIX}${branch.name}`,
        label: branch.name,
        detail: [branch.review?.label, who, when].filter(Boolean).join(" · ") || undefined,
      };
    });
    const status = remoteList.isError ? apiErrorMessage(remoteList.error, `${remoteName} couldn't be read.`)
      : !remotePayload || (remotePayload.reading && !choices.length) ? <LoadingLine>Reading from {remoteName}…</LoadingLine>
      : remotePayload.error && !choices.length ? `Couldn't read ${remoteName}: ${remotePayload.error.message}`
      : !choices.length && !remoteQuery ? `Every branch on ${remoteName} is in ${PRODUCT_NAME}, merged or closed. Type to find one by name.`
      : undefined;
    return [{ heading: `Only on ${remoteName}`, choices, status }];
  }, [remoteOpen, remoteLink, linkResult, remoteLinkQuery.isPending, remoteLinkQuery.isError, remoteLinkQuery.error, remotePayload, remoteList.isError, remoteList.error, remoteName, remoteQuery, ownNames]);

  /** A branch only on the remote, or what a pasted link names, picked for the next chat: one of the project's own is
   * selected; another is created from the remote when the message is sent, under its own name. A fork's pull request
   * asks first, naming its author (ForkTrustDialog). */
  const [forkPick, setForkPick] = useState<{ projectId: string; choice: ChosenNewBranch; author: string | null; repository: string } | null>(null);
  const pickRemote = (value: string) => {
    const name = value.startsWith(REMOTE_VALUE_PREFIX) ? value.slice(REMOTE_VALUE_PREFIX.length) : value.slice(LINK_VALUE.length);
    const target = value.startsWith(LINK_VALUE) ? linkResult?.branch : null;
    if ((target ? target.inR5d === "live" : false) || ownNames.has(name)) return select({ projectId, branchName: name });
    const choice: ChosenNewBranch = { branchName: name, source: target ? target.source : { type: "remote", branchName: name }, workingTree: "clean" };
    if (target?.fork) return setForkPick({ projectId, choice, author: linkResult?.review?.author ?? null, repository: target.fork.repository });
    setNewBranch({ projectId, choice });
  };

  const select = useCallback((next: NewChatSelection) => {
    setNewBranch(null);
    setSelection(next);
  }, []);

  // A draft's chip opens it in the composer and selects where it goes again: its project, branch and new branch, or no
  // project; the draft that was in the composer stays a chip, with its own. New draft keeps it too and starts another,
  // without the new branch chosen for it. Where a draft goes as another tab with it open left it is selected the same
  // way, as the composer takes that tab's version.
  const latest = useRef({ workspace, projectId, selectedBranch, draftId, availableProjects });
  latest.current = { workspace, projectId, selectedBranch, draftId, availableProjects };
  const selectDraftTarget = useCallback((target: ChatDraftTarget | null | undefined) => {
    const selected = latest.current;
    if (target?.workspace) {
      if (!selected.workspace) setSelection({ workspace: true });
      setNewBranch(null);
      setLaunch(null);
      return;
    }
    if (target && (selected.workspace || target.projectId !== selected.projectId || target.branchName !== selected.selectedBranch))
      setSelection({ projectId: target.projectId, branchName: target.branchName });
    setNewBranch(target?.newBranch ? { projectId: target.projectId, choice: target.newBranch } : null);
    setLaunch(target?.launch ? { projectId: target.projectId, launch: target.launch } : null);
  }, []);
  const openDraft = useCallback(
    (draft: NewChatDraftSummary) => {
      setDraftId(draft.id);
      setFocusedDraft(draft.id);
      selectDraftTarget(newChatDraftTarget(draft.id) ?? draft.target);
    },
    [selectDraftTarget],
  );
  const startNewDraft = useCallback(() => {
    const id = createNewChatDraftId();
    setDraftId(id);
    setFocusedDraft(id);
    setNewBranch(null);
    setLaunch(null);
  }, []);
  // The composer's draft deleted from its chip (Copy text and × never go through the editor): discarded for good,
  // also by the composer as it unmounts, and the composer starts another.
  const deleteActiveDraft = useCallback(() => {
    void discardComposerDraft(newChatDraftOwner(latest.current.draftId));
    startNewDraft();
  }, [startNewDraft]);
  // A message the queue could not start, moved back to the drafts: its draft opens in the composer with where
  // it was going, its worker and its browser, and a line says so until the message is edited, sent or the line closed.
  // One moved from the launch dialog is handed over to this page in this tab (`takeMovedNewChatDraft`).
  const [movedDraft, setMovedDraft] = useState<{ id: string; message: string } | null>(null);
  const openMovedDraft = useCallback(
    (moved: MovedNewChatDraft) => {
      setDraftId(moved.id);
      setFocusedDraft(moved.id);
      const target = newChatDraftTarget(moved.id);
      selectDraftTarget(target);
      const owner = target && !target.workspace ? latest.current.availableProjects.find((candidate) => candidate.id === target.projectId)?.team : null;
      setChosenWorkers((current) => ({ ...current, [owner?.slug ?? ""]: moved.workerLabel }));
      setBrowserId(moved.browserId ?? null);
      setMovedDraft({ id: moved.id, message: moved.message });
    },
    [selectDraftTarget],
  );
  useEffect(() => {
    const moved = takeMovedNewChatDraft();
    if (moved) openMovedDraft(moved);
  }, [openMovedDraft]);
  const onDraftChange = useCallback((text: string) => {
    setDraft(text);
    setMovedDraft((moved) => (moved && moved.id === latest.current.draftId && text !== moved.message ? null : moved));
  }, []);

  // The sidebar chose where the next chat goes while New Chat is open (a project's `+`, a branch's New chat, the
  // workspace chats' `+`; chooseNewChatSelection): take it, unless a message is being sent or the new-branch dialog
  // is open.
  const choosing = useRef({ sending, branchDialog });
  choosing.current = { sending, branchDialog };
  useEffect(() => {
    const onChosen = (event: Event) => {
      const next = (event as CustomEvent<NewChatSelection>).detail;
      forgetNewChatSelectionChosen();
      if (!next || choosing.current.sending || choosing.current.branchDialog) return;
      select(next);
      setFolderId(loadNewChatFolder());
    };
    window.addEventListener(NEW_CHAT_SELECTION_EVENT, onChosen);
    return () => window.removeEventListener(NEW_CHAT_SELECTION_EVENT, onChosen);
  }, [select]);

  useEffect(() => {
    // No project is remembered as it is: it needs no inventory.
    if (workspace) {
      saveNewChatSelection({ workspace: true });
      return;
    }
    // Do not erase restored preferences while their inventories are still loading.
    if (
      !projects.data ||
      projects.isError ||
      (projectId && (!branches.data || branches.isError))
    )
      return;
    saveNewChatSelection({ projectId, branchName: selectedBranch });
    setSelection((previous) =>
      // No project chosen since keeps that choice.
      previous.workspace || (previous.projectId === projectId && previous.branchName === selectedBranch)
        ? previous
        : { projectId, branchName: selectedBranch },
    );
  }, [
    workspace,
    projects.data,
    projects.isError,
    branches.data,
    branches.isError,
    projectId,
    selectedBranch,
  ]);

  // The folder of the sidebar New Chat was opened from, for one chat. A project's folder takes that project's chats alone.
  const { tree: folders } = useFolderTree();
  const openedFrom = folderId ? folders.byId.get(folderId) : undefined;
  const folder = openedFrom && holdsChatOf(openedFrom, workspace ? null : projectId) ? openedFrom : null;
  const leaveFolder = useCallback(() => {
    saveNewChatFolder(null);
    setFolderId(null);
  }, []);

  // The composer's message goes to the queue with where it is going, fixed
  // now: changing the project, branch, worker or model later only affects the
  // next message.
  const enqueue = useCallback(
    async (submission: NewChatSubmission) => {
      // The browser chosen in the composer's browser menu goes with the chat it creates.
      if (workspace) {
        const id = await enqueueNewChat({ ...submission, browserId, folderId: folder?.id }, { workspace: true });
        sentHere.current.add(id);
        leaveFolder();
        return id;
      }
      if (!project) throw new Error("Select a project before sending.");
      // A launch's work items and share go with its message, which an empty chat leaves in the composer.
      const launch = submission.kind === "empty" ? null : chosenLaunch;
      const place = { id: project.id, slug: project.slug, ...(project.team ? { team: project.team.slug } : {}) };
      const destination = chosenNewBranch
        ? {
            project: place,
            branchName: chosenNewBranch.branchName,
            newBranch: { source: chosenNewBranch.source, workingTree: chosenNewBranch.workingTree, ...(chosenNewBranch.trust ? { trust: chosenNewBranch.trust } : {}) },
            ...(launch ? { launch } : {}),
          }
        : selectedBranch
          ? { project: place, branchName: selectedBranch, ...(launch ? { launch } : {}) }
          : null;
      if (!destination) throw new Error("Select a branch before sending.");
      // A team's agents use no browser.
      const id = await enqueueNewChat({ ...submission, browserId: project.team ? null : browserId, folderId: folder?.id }, destination);
      sentHere.current.add(id);
      leaveFolder();
      // The new branch is taken now: the next chat starts on the branch selected before it. A launch's work items and
      // share went with this chat.
      if (chosenNewBranch) setNewBranch(null);
      if (launch) setLaunch(null);
      return id;
    },
    [browserId, chosenLaunch, chosenNewBranch, folder?.id, leaveFolder, project, selectedBranch, workspace],
  );

  // A chat with nothing in it, to open, share or let a teammate prompt: created where the composer's message would go,
  // on its worker and browser, without starting an agent. It needs no model, plan or connected worker. What the composer
  // holds stays there. A chat has no model before its first message and starts with the account's last one, so the
  // composer's is remembered as when a message is sent, before the chat can open.
  const createEmptyChat = () => {
    if (!composerChoice) return;
    if (composerChoice.selection) rememberModelSelection(composerChoice.selection);
    void enqueue({ kind: "empty", message: "", files: [], workerLabel: composerChoice.workerLabel ?? "" });
  };

  useNewChatTools({
    projects: availableProjects,
    branches: availableBranches,
    workspace,
    projectId,
    branchName: selectedBranch,
    projectsLoading: projects.isPending,
    branchesLoading: branches.isPending,
    projectsError: projects.isError,
    branchesError: branches.isError,
    disabled: selectionDisabled,
    select,
  });

  const branchChoices = [
    ...(chosenNewBranch
      ? [{ value: `${NEW_BRANCH_VALUE_PREFIX}${chosenNewBranch.branchName}`, label: `${chosenNewBranch.branchName} (${continuesRemote(chosenNewBranch) ? `from ${remoteName === "the remote" ? "the remote" : remoteName}` : "new"})` }]
      : []),
    ...availableBranches.map((branch) => ({ value: branch.branchName, label: branch.branchName })),
  ];

  return (
    <main
      aria-label="New chat"
      // The heading, the menus and the composer, in the second row, keep their place a little above the middle of the
      // page whatever is under them: the drafts, Open chat when sent and the queue hang below them in the third row,
      // which overflows into the page's scroll rather than moving them up. So a chip that comes or goes never moves the
      // composer, and dismissing a sent message brings the next one's × under the pointer.
      // `relative`: the words in the rows that only screen readers get are positioned, and scroll along with their rows.
      className="relative grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(1.5rem,2fr)_auto_minmax(0,3fr)] overflow-y-auto px-3 sm:px-6"
    >
      <div className="row-start-2 mx-auto w-full max-w-3xl space-y-6">
        <h1 className="px-2 text-xl font-semibold tracking-tight sm:text-center sm:text-2xl">What would you like to work on?</h1>
        <div className="space-y-4">
          <div className="flex flex-col items-start gap-1 sm:flex-row sm:flex-wrap sm:gap-2">
            {/* The project, or No project (its menu's first choice, or × beside it): a workspace chat. */}
            <div className="flex min-w-0 max-w-full items-center">
              <NewChatTargetPicker
                label="Project"
                icon={FolderOpen}
                value={workspace ? NO_PROJECT_VALUE : projectId}
                placeholder={projects.isLoading ? "Loading projects…" : "Select a project"}
                leading={[NO_PROJECT_CHOICE]}
                choices={availableProjects.map((candidate) => ({
                  value: candidate.id,
                  label: candidate.slug,
                  glyph: <ProjectTile icon={icons.get(candidate.id)!} />,
                  ...(candidate.team ? { detail: candidate.team.name, keywords: candidate.team.name } : {}),
                }))}
                disabled={selectionDisabled || projects.isLoading || projects.isError}
                onSelect={(value) => select(value === NO_PROJECT_VALUE ? { workspace: true } : { projectId: value, branchName: "" })}
                onNewProject={() => void navigate({ to: APP_ROUTE_PATHS.newProject })}
              />
              {!workspace && project ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 cursor-pointer text-muted-foreground"
                  aria-label="Start without a project"
                  title="Start without a project"
                  disabled={selectionDisabled}
                  onClick={() => select({ workspace: true })}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              ) : null}
            </div>
            {workspace ? null : (
              <NewChatTargetPicker
                key={projectId}
                label="Branch"
                triggerRef={branchTrigger}
                icon={GitBranch}
                value={chosenNewBranch ? `${NEW_BRANCH_VALUE_PREFIX}${chosenNewBranch.branchName}` : selectedBranch}
                placeholder={projectId && branches.isLoading ? "Loading branches…" : awaitingHistory ? "No branches yet" : "Select a branch"}
                choices={branchChoices}
                disabled={selectionDisabled || !projectId || branches.isLoading || branches.isError || awaitingHistory}
                onSelect={(value) => {
                  if (value.startsWith(NEW_BRANCH_VALUE_PREFIX)) return;
                  if (value.startsWith(REMOTE_VALUE_PREFIX) || value.startsWith(LINK_VALUE)) return pickRemote(value);
                  select({ projectId, branchName: value });
                }}
                onOpenChange={(open) => {
                  setBranchMenuOpen(open);
                  if (!open) setBranchQuery("");
                }}
                heading={hasRemote ? `In ${PRODUCT_NAME}` : undefined}
                groups={remoteGroups}
                onQueryChange={setBranchQuery}
                searchPlaceholder={hasRemote ? "Search branches, or paste a link…" : undefined}
                suggestedBranchName={suggestedBranchName}
                onCreate={awaitingHistory ? undefined : (name) => setBranchDialog({ projectId, source: composerBranch, name: looksLikeLink(name) ? "" : name })}
              />
            )}
            {folder ? (
              <div className="flex min-w-0 max-w-full items-center">
                <span className="flex h-8 min-w-0 items-center gap-2 px-2 text-sm" title="The folder the chat starts in">
                  <FolderGlyph icon={folder.icon} color={folderColor(folders, folder.id)} />
                  <span className="min-w-0 truncate">{folder.name}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 cursor-pointer text-muted-foreground"
                  aria-label={`Start outside ${folder.name}`}
                  title="Start outside the folder"
                  disabled={selectionDisabled}
                  onClick={leaveFolder}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </div>
            ) : null}
          </div>
          {workspace ? (
            <p className="px-2 text-xs text-muted-foreground">
              The agent works in your account&apos;s workspace instead of a project&apos;s branch.
            </p>
          ) : inBrowserOnly ? (
            <BrowserOnlyNote path={resolveRoutePath(APP_ROUTE_PATHS.projectBranches, { projectId: selectedProjectId }) ?? undefined}>{inBrowserOnly.name}&apos;s chats and projects open in your browser.</BrowserOnlyNote>
          ) : team ? (
            <p className="px-2 text-xs text-muted-foreground">Everyone in {team.name} can read this chat and write in it.</p>
          ) : null}
          {projects.isError && (
            <p role="alert" className="text-sm text-destructive">
              Could not load projects.{" "}
              <button type="button" className="underline" onClick={() => void projects.refetch()}>
                Retry
              </button>
            </p>
          )}
          {branches.isError && projectId && (
            <p role="alert" className="text-sm text-destructive">
              Could not load branches.{" "}
              <button type="button" className="underline" onClick={() => void branches.refetch()}>
                Retry
              </button>
            </p>
          )}
          {awaitingHistory ? (
            project && repositoryView ? <ProjectHistoryNotice project={project} view={repositoryView} purpose="chat" /> : null
          ) : projectId && branches.data && !branches.isError && availableBranches.length === 0 && !chosenNewBranch && (
            <p className="text-sm text-muted-foreground">No available branches. Create one from the branch menu.</p>
          )}
          {projects.data?.payload.length === 0 && !workspace && (
            <p className="text-sm text-muted-foreground">
              You have no projects yet.{" "}
              <Link to={APP_ROUTE_PATHS.newProject} className="underline">
                Create one
              </Link>
              , or{" "}
              <button type="button" className="cursor-pointer underline" disabled={selectionDisabled} onClick={() => select({ workspace: true })}>
                start a chat in Chats
              </button>{" "}
              without a project.
            </p>
          )}
          {chosenNewBranch && (
            <p className="px-2 text-xs text-muted-foreground">
              {chosenNewBranch.source.type === "remote" && chosenNewBranch.source.pullRequest
                ? `${chosenNewBranch.branchName} is started from pull request #${chosenNewBranch.source.pullRequest} when you send: pushes go to ${chosenNewBranch.branchName} in this project's repository, not to the pull request.`
                : continuesRemote(chosenNewBranch)
                  ? `${chosenNewBranch.branchName} is added to ${PRODUCT_NAME} from ${remoteName} when you send: pushes go to the same branch there.`
                  : `${chosenNewBranch.branchName} is created from ${chosenNewBranch.source.branchName}${chosenNewBranch.source.type === "remote" ? " on the repository" : ""} when you send.`}
            </p>
          )}
          {chosenLaunch && (chosenLaunch.workItems.length > 0 || chosenLaunch.share) ? (
            <div className="flex items-start gap-2 px-2 text-xs text-muted-foreground">
              <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1">
                <span>From a launch link:</span>
                {chosenLaunch.workItems.length ? (
                  <>
                    <span>the chat works on</span>
                    <WorkItemLinks items={chosenLaunch.workItems} />
                  </>
                ) : null}
                {chosenLaunch.share ? (
                  <span>
                    {chosenLaunch.workItems.length ? "and is " : "the chat is "}
                    shared with the team /t/{chosenLaunch.share.team} ({SHARE_SCOPE_LABELS[chosenLaunch.share.scope].toLowerCase()})
                  </span>
                ) : null}
              </p>
              <button
                type="button"
                className="-m-0.5 shrink-0 cursor-pointer rounded p-0.5 hover:bg-muted hover:text-foreground disabled:opacity-50"
                aria-label="Start the chat without the launch link's work items and share"
                title="Start the chat without the launch link's work items and share"
                disabled={selectionDisabled}
                onClick={() => setLaunch(null)}
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}
          {/* The chat composer itself, with this tab's draft, which follows the other tabs with it open; the
              drafts in this browser are under it, and its messages go to the queue under them. */}
          <ProjectAccount projectId={projectId || null}>
            <NewConversationPrompt
              target={composerTarget}
              composer={{
                ready: targetReady,
                draftOwner: newChatDraftOwner(draftId),
                draftTarget: composerDraftTarget,
                onDraftTargetChange: selectDraftTarget,
                autoFocus: focusedDraft === draftId,
                workerLabel,
                onWorkerChange: setWorkerLabel,
                browserId,
                onBrowserChange: setBrowserId,
                onSendingChange: setSending,
                onDraftChange,
                onChoiceChange: setComposerChoice,
                enqueue,
              }}
            />
          </ProjectAccount>
        </div>
        <ForkTrustDialog
          fork={forkPick ? { author: forkPick.author, repository: forkPick.repository, branchName: forkPick.choice.branchName } : null}
          onCancel={() => setForkPick(null)}
          onConfirm={() => {
            // The person trusts the fork's code: the server asks for this acknowledgement.
            if (forkPick) setNewBranch({ projectId: forkPick.projectId, choice: { ...forkPick.choice, trust: "fork" } });
            setForkPick(null);
          }}
        />
        {branchDialog && (
          <NewBranchDialog
            mode="choose"
            projectId={branchDialog.projectId}
            open
            onOpenChange={(open) => {
              if (open) return;
              setBranchDialog(null);
              requestAnimationFrame(() => branchTrigger.current?.focus());
            }}
            initialSourceBranch={branchDialog.source}
            initialBranchName={branchDialog.name}
            reservedNames={reservedNames}
            onChoose={(choice) => setNewBranch({ projectId: branchDialog.projectId, choice })}
          />
        )}
      </div>
      {/* Under the composer: Create empty chat and the drafts in this browser, with Open chat when sent beside them, then the
          queue. Where the column is narrow (a phone, a small window beside the sidebar) the drafts have lines of their own
          under the other two. */}
      <div className="@container/under row-start-3 mx-auto w-full max-w-3xl space-y-4 self-start pt-2 pb-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5 px-1 @min-[576px]/under:flex-nowrap">
            <div className="contents @min-[576px]/under:flex @min-[576px]/under:min-w-0 @min-[576px]/under:flex-1 @min-[576px]/under:flex-wrap @min-[576px]/under:items-center @min-[576px]/under:gap-1.5">
              <CreateEmptyChatButton disabled={!targetReady || sending || !composerChoice} onCreate={createEmptyChat} />
              <NewChatDraftChips
                className="order-last flex w-full flex-wrap items-center gap-1.5 @min-[576px]/under:contents"
                activeId={draftId}
                activeText={draft}
                disabled={sending}
                onOpen={openDraft}
                onNew={startNewDraft}
                onDeleteActive={deleteActiveDraft}
              />
            </div>
            <OpenChatWhenSentSwitch checked={openWhenSent} />
          </div>
          {movedDraft?.id === draftId ? (
            <p role="status" className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                Back in your drafts from the queue. Edit it or choose {workspace ? "a project" : "another branch"}, then send it again.
              </span>
              <button
                type="button"
                className="-m-0.5 shrink-0 cursor-pointer rounded p-0.5 hover:bg-muted hover:text-foreground"
                aria-label="Close"
                title="Close"
                onClick={() => setMovedDraft(null)}
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </p>
          ) : null}
        </div>
        <StartedChats onMoveToDrafts={(entry, id) => openMovedDraft({ id, message: entry.message, workerLabel: entry.workerLabel, ...(entry.browserId ? { browserId: entry.browserId } : {}) })} />
      </div>
    </main>
  );
}

/** Create empty chat, before the drafts' chips under the composer: a chat without a message. A double click creates one. */
function CreateEmptyChatButton({ disabled, onCreate }: { disabled: boolean; onCreate: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(event) => {
        if (event.detail < 2) onCreate();
      }}
      className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-border px-2.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60"
      title="Create a chat with nothing in it, without starting an agent, so you can open it, share it or let a teammate write its first message. What you have written here stays here."
    >
      <MessageSquareDashed className="size-3.5" aria-hidden="true" />
      Create empty chat
    </button>
  );
}

/** Open chat when sent (new-chat-open-when-sent.ts), beside the drafts under the composer, near Send. */
function OpenChatWhenSentSwitch({ checked }: { checked: boolean }) {
  const id = useId();
  return (
    <div
      className="ml-auto flex h-7 shrink-0 items-center gap-2"
      title="Open each chat you start here once its message is sent (or saved as its draft), or once it is created empty, instead of staying on New Chat for the next one. This browser remembers your choice."
    >
      <label htmlFor={id} className="cursor-pointer select-none text-xs text-muted-foreground">
        Open chat when sent
      </label>
      <Switch id={id} className={TOUCH_SWITCH} checked={checked} onCheckedChange={setOpenChatWhenSent} />
    </div>
  );
}
