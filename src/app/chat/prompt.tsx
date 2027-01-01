/**
 * The chat input: the composer's lifecycle for a chat's next message.
 *
 * It renders the composer (composer.tsx), the one box every prompt is written
 * in, with the same arrangement at every width: the attachment bar with
 * the context meter at its right, the text, then the model, worker and
 * browser chips with Save draft, delivery and Send/Stop. Save draft is part of
 * Send: the last item of Send's delivery menu while Send has one, else the
 * first half of Send's split button. The message editors (a draft, an earlier
 * message, a queued message) and the reply to the agent's questions render
 * the same composer with lifecycles of their own.
 *
 * New Chat ("What would you like to work on?") and an existing chat render this
 * same component, draft storage and attachment handling. Only the
 * lifecycle differs, and only at these points:
 * - Delivery: an existing chat binds its first worker and sends through its
 *   connection. New Chat hands the message to its first-message queue
 *   (`newConversation.enqueue`), which creates the branch and the
 *   conversation, uploads the attachments and sends while the composer is
 *   already free for the next chat; the launch dialog hands it to the same
 *   queue (`newConversation.launch`), and its message also carries the link's
 *   work items and share.
 * - Session-only controls: the plan the agent shows, the artifacts to select,
 *   queued messages, delivery (queue/steer/force), stop/resume and status
 *   banners. A selected worker belongs to the next message: sending moves the
 *   chat there, before the agent continues when the chat isn't running (the
 *   server moves it first), else when the agent reads the message.
 *   Resume has a model and a worker of its own in its banner,
 *   which start as this composer's and follow it until chosen there. The
 *   composer reports its choice (`onComposerChoiceChange`): replies to the
 *   agent's requests and MCP App messages start from it (prompt-target.tsx).
 * - A worker being repaired (its workspace remediation): what a chat on it is
 *   sent waits there until that is done, and so does a new chat started on it;
 *   the composer says so, and leads to the remediation's chat while no agent
 *   works on that. A chat on it can't move meanwhile (`chatMoveLock`),
 *   and none moves to it. The remediation's own chat runs only on that worker,
 *   and is over once the worker is no longer the user's.
 * - Models: an existing chat's menus offer only the models its conversation
 *   may run on (cli-availability.ts): a CLI agent of Your agents only while
 *   its own session holds the conversation, and every API model. A note in
 *   the menu says why the others aren't there. New Chat offers everything.
 * - Placement: the page positions the composer; the composer adds no page spacing.
 */

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ChatRecoveryRequest } from "../../../shared/chat-recovery";
import { SessionTransferBanner } from "./session-transfer-banner";
import type { ArtifactReferenceActions, PromptEditorHandle } from "./prompt-editor";
import { Composer, COMPOSER_ICON_ACTION_CLASS, COMPOSER_ICON_ACTION_SQUARE_CLASS, type AvailableArtifact } from "./composer";
import { NO_MODEL_TEXT, NoModelSelector } from "./no-model-selector";
import { FilePen, Loader2, Send } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { forwardRef, Suspense, useCallback, useDeferredValue, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";

import type { ResponseNode } from "../../../shared/conversation";
import type { SendChatSessionMessageAck } from "../../../shared/chat-send";
import type { MessageDelivery, UserMessagePayload } from "../../../shared/user-message";
import { getMessageDeliveryInfo, SEND_SPLIT_END_CLASS, SEND_SPLIT_START_CLASS, SendWithAction, SendWithDelivery, type DeliveryPace, type SendAction } from "./delivery-selector";
import { useRememberDelivery, useRememberedDelivery } from "./delivery-preference";
import { sendFailure, useArtifactUpload, type SendFailure } from "./use-artifact-upload";
import { messageContinues, type ChatSession } from "../../../shared/chat-session";
import { contextSelectionOf, sameSelection, type ModelSelection } from "../../../shared/model-selection";
import { excessMessageLength, messageTooLong } from "@ricsam/r5d-api/message-length";
import { settledRunOptions } from "@ricsam/r5d-api/model-options";
import { ChatBanner } from "./chat-banner";
import type { HeroChatAction } from "./chat-state";
import { ModelSelector } from "./model-selector";
import { messageModelFields, modelProvidersQueryKey, modelSelectionText, namedSelection, resolveModelSelection, type WantedModelSelection } from "./model-selection";
import { rememberModelSelection } from "./last-model-selection";
import { WorkerSelector } from "./worker-selector";
import { usePromptWorkers } from "./use-prompt-workers";
import type { SkillSource } from "./skill-data";
import { getWorkerBranchAheadCount, notTakingWorkWorkerNotice, repairedWorkerNotice, resolvePromptWorkerSelection, staleWorkerNotice, updateRequiredWorkerNotice, workerSelectable, type PromptWorker } from "./worker-selection";
import { chatIsSettled, chatMoveLock, chatWorkerAway, workerMoveNote, type ComposerChoice } from "./prompt-target";
import { boundSelection, cliModelNote, contextAgent, scopeProvidersToBinding } from "./cli-availability";
import { cliBindingAgent } from "../../../shared/cli-binding";
import { QueuedMessages, queueGate } from "./queued-messages";
import { api, queryClient } from "@/api/client";
import { useAccount, type AccountTeam } from "@/app/account-scope";
import type { SessionTarget } from "../../../shared/session-target";
import { sessionTargetScopeKey } from "../../../shared/session-target";
import { isWorkspaceRemediationMode } from "../../../shared/workspace-remediation";
import { sessionTransferMessage } from "../../../shared/session-transfer";
import {
  chatDraftContent,
  chatDraftContentKey,
  chatDraftStorageKey,
  chatDraftTargetKey,
  clearChatDraft,
  deleteDraftFiles,
  isChatDraftUnsaved,
  isChatPendingSendAccepted,
  loadChatDraft,
  loadChatPendingSend,
  saveChatDraft,
  saveChatPendingSend,
  subscribeChatDraftChanges,
  type ChatDraftContent,
  type ChatDraftTarget,
  type ComposerDraftOwner,
  type StoredPendingSend,
} from "./draft-storage";
import { mergeChatDraftContent } from "./draft-sync";
import { toStoredDraftFileMeta, type PendingFile } from "./pending-files";
import { selectedModelContextWindow } from "./context-window";
import { attachmentReferenceText, enterSends, type ChatComposerHandle } from "./composer-handle";
import {
  existingConversationDelivery,
  isSameSendContent,
  saveComposerDraft,
  sendComposerMessage,
  type ComposerDelivery,
  type ComposerSendContent,
} from "./composer-send";
import { apiErrorMessage } from "@/api/api-error";
import { NEW_CHAT_PROMPT_HISTORY, promptHistory, recordSentPrompt, stepPromptRecall, type PromptRecall } from "./prompt-history";
import { PlanBanner } from "./plan-banner";
import { ContextMeter } from "./context-panel";
import { formatTokenCount } from "../../../shared/context-sections";
import { getCascadeResumeBannerMessage, getResumeBannerMessage } from "./resume-banner";
import { CascadeResumeControl, useChatResumeChoices } from "./cascade-resume-control";
import { cascadeStopKindLabel } from "../../../shared/cascade-resume";
import { continuePlanAsks, type ContinueChoicePlan, type ContinueChoices, type ContinueInput, type StopChoicePlan } from "../../../shared/session-choices";
import { choiceRefusalOf } from "../../../shared/chat-session-client";
import { ContinueChoicePopover } from "./session-choices-ui";
import { useQuery } from "@tanstack/react-query";
import { isRecoveringStatus } from "./agent-start-status";
import { RemediationChatLink, useWorkspaceRemediations } from "@/app/workspace-remediation";
import { RunningProcessesBanner } from "./running-processes-banner";
import { TransfersBanner } from "./transfer-banner";
import { CHAT_WINDOW_QUERY, isWindowedConversation } from "../../../shared/chat-window";
import { useReloadHold } from "@/platform-hooks/use-frontend-release";
import { useComposerTools } from "../webmcp/composer-tools";
import { StopAgentControl } from "./stop-agent-control";
import type { ChatStopOptions } from "../../../shared/session-stop";
import type { ChatResumeTarget } from "../../../shared/session-resume";
import type { QueuedMessageUpdate, SaveSessionDraft, SessionDraft } from "../../../shared/session-draft";
import type { QueuedMessageHold } from "../../../shared/queued-message-hold";
import { historyUnavailableBanner } from "../../../shared/history-archive";
import type { NewChatQueueEntry, NewChatSubmission } from "./new-chat-queue";
import { removeArtifactReferences } from "./artifact-reference";
import { deleteArtifactFile } from "@/lib/worker-file";
import { useArtifactPreview } from "./worker-file-viewer";
import { useChatSidebar } from "./chat-side-panel";
import { ComposerStorageNotice, PlanLinkText, useFullStorage, useStorageRefusalRefresh } from "@/app/billing/ComposerStorageNotice";
import { PRODUCT_NAME } from "@/app/product-name";
import { Link } from "@richie-router/react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { DRAFT_NOT_OPENED, DraftsBanner, OpenDraft, type DraftActions } from "./drafts-banner";
import { holdNewChatEntry, newChatEntryFiles, releaseNewChatEntry } from "./new-chat-queue";
import { FirstMessageOnItsWay } from "./new-chat-queue-view";
import { useFirstMessageHere } from "./use-first-message";
import { AppLink, useViewerId } from "@/app/teams/team-ui";
import { teamWorkersPath } from "../../../shared/teams";
import { AgentsComingNotice } from "@/app/desktop/agents-coming-notice";
import { NoComputerNotice } from "@/app/desktop/no-computer-notice";

/** The composer's notice while the account has no worker that can take a message: Settings → Workers is a link,
 * as the plan's and the project's notices have theirs. The text is what page tools read (`notices`). The desktop app
 * connects its own computer instead (`NoComputerNotice`). */
const NO_WORKER_NOTICE = "Connect a worker on your own machine or VPS before sending. Open Settings → Workers for setup commands.";
/** Of a chat's worker that left the account, as the server's status of a chat stopped for it begins too. */
const removedWorkerText = (label: string) => `Worker '${label}' is no longer one of your workers.`;
/** Of one that is back, as the server's status of a chat stopped without it begins: what continues the chat there follows. */
const workerBackText = (label: string) => `Worker '${label}' is back.`;
function NoWorkerNotice() {
  return (
    <>
      Connect a worker on your own machine or VPS before sending. Open{" "}
      <Link to={APP_ROUTE_PATHS.settingsWorkers} className="font-medium underline underline-offset-4">
        Settings → Workers
      </Link>{" "}
      for setup commands.
    </>
  );
}
/** The same in a team's own chat, whose workers an admin connects on the team's page. */
const noTeamWorkerNotice = (team: AccountTeam) =>
  team.role === "admin" ? `None of ${team.name}'s workers is connected. Connect one before sending.` : `None of ${team.name}'s workers is connected. An admin of ${team.name} connects one.`;
function NoTeamWorkerNotice({ team }: { team: AccountTeam }) {
  return (
    <>
      {noTeamWorkerNotice(team)}{" "}
      <AppLink href={teamWorkersPath(team.slug)} className="font-medium underline underline-offset-4">
        {team.name}&apos;s workers
      </AppLink>
    </>
  );
}

/** New Chat's and a launch's side of the lifecycle boundary: where the conversation is created. */
export interface NewConversationComposer {
  /** A project and branch (New Chat: or no project, a workspace chat) are selected and a conversation may be created there. */
  ready: boolean;
  /** Whose draft the composer edits: one of New Chat's drafts (new-chat-drafts.ts) or a launch link's. */
  draftOwner: ComposerDraftOwner;
  /**
   * New Chat's drafts: where the draft goes, which it
   * remembers: the project, the branch and the new branch selected for it,
   * or no project (null while they are still loading: the draft keeps the
   * last ones).
   */
  draftTarget?: ChatDraftTarget | null;
  /**
   * New Chat: where the draft goes as another tab of this browser left it, with the draft open there too; null when
   * that tab sent or deleted the draft, or it names no place. The page selects it, and drops the new branch and the
   * launch's work items chosen for it when it names none.
   */
  onDraftTargetChange?: (target: ChatDraftTarget | null) => void;
  /** Focus the text when the composer opens (New Chat, once a draft was opened from its chip). */
  autoFocus?: boolean;
  workerLabel: string | null;
  onWorkerChange: (label: string) => void;
  /** New Chat's browser menu: the browser the chat is created with, null for the account's default. */
  browserId?: string | null;
  onBrowserChange?: (browserId: string | null) => void;
  onSendingChange: (sending: boolean) => void;
  /** Current composed text, including restored drafts and prompt-history recall. */
  onDraftChange?: (message: string) => void;
  /**
   * New Chat's Create empty chat, a button of the page's: the model and the worker the composer shows, as they change,
   * which the chat is created with. Null until the composer knows its worker.
   */
  onChoiceChange?: (choice: ComposerChoice | null) => void;
  /**
   * Hands the message (Send) or the draft (Save draft) to New Chat's
   * first-message queue, which creates the branch and the conversation,
   * waits for the worker, uploads the files and sends or saves. Resolves with
   * the queue entry's id once the queue holds it; the composer then clears for
   * the next chat.
   */
  enqueue: (submission: NewChatSubmission) => Promise<string>;
  /**
   * The launch dialog composes a launch link's first message here too, for
   * New Chat's queue. It keeps its own draft (one per launch link,
   * `draftOwner`), starts from the link's message and model, and starts the
   * session from a labelled button (Send's icon alone in a narrow composer,
   * such as a phone's): Enter adds a line, Ctrl/⌘+Enter sends.
   */
  launch?: {
    initialMessage: string;
    /** The model and effort the dialog preselects: the link's, the project's launch default or the last launch's; null: what a new chat starts with. */
    initialSelection: ModelSelection | null;
    sendLabel: string;
    /** The branch whose instructions and skills the session starts with, for the context panel. */
    contextBranchName: string;
  };
}

type PromptState = Pick<
  ChatSession,
  "status" | "resumeState" | "workerLabel" | "fixedMode" | "queuedMessages" | "agentRunning" | "pendingWorker" | "shownPlan" | "contextStepId" | "contextResetId" | "drafts" | "cliBinding"
> & {
  conversation?: ChatSession["conversation"];
  /** Changes whenever the chat's status does: what continuing it asks is read again then. */
  statusVersion?: number;
};

interface PromptProps {
  state: PromptState;
  sessionId?: string;
  target: SessionTarget | null;
  newConversation?: NewConversationComposer;
  /** Rejects when the edit was refused (the session's error banner says why too). An edit continues nothing, so it asks no choice. */
  editQueuedMessage: (id: string, update: QueuedMessageUpdate, choices?: ContinueChoices) => Promise<void>;
  dequeueMessage: (id: string) => void;
  /** Rejects with a choice refusal the queue asks about. */
  sendNowMessage: (id: string, choices?: ContinueChoices) => Promise<void>;
  /** Holds a queued message while its editor is open, or renews the hold (shared/queued-message-hold.ts); rejects when refused. */
  holdQueuedMessage: (id: string, options?: { report?: boolean }) => Promise<QueuedMessageHold>;
  /** Releases that hold; `keepalive` when the page goes away. */
  releaseQueuedMessage: (id: string, options?: { keepalive?: boolean }) => Promise<void>;
  /** Moves a queued message right before another, or last (null); rejects when refused (the error banner says why too). */
  moveQueuedMessage: (id: string, before: string | null) => Promise<void>;
  /** A move of a queued message is in flight. */
  movingQueuedMessage?: boolean;
  /** What continuing this chat asks, and what a Stop of it asks. Absent before the
   * conversation exists. */
  readContinueChoices?: (input: ContinueInput, node?: string | null) => Promise<ContinueChoicePlan>;
  readStopChoices?: () => Promise<StopChoicePlan>;
  /** Delivers a message composed here to the open conversation (see composer-send.ts). */
  handleSendMessage: (payload: UserMessagePayload) => Promise<SendChatSessionMessageAck>;
  /** Saves the composer's message as one of the open conversation's drafts instead of sending it. Absent: no Save draft. */
  saveDraft?: (draft: SaveSessionDraft) => Promise<SessionDraft | null>;
  /** Saves, sends and discards the conversation's drafts, which wait as chips above the box. Absent: no drafts banner. */
  draftActions?: DraftActions;
  /** A file of the conversation's artifacts folder was deleted here. */
  onArtifactsChanged?: () => void;
  /** Stops; rejects when the Stop was refused (for a choice it left open, Stop asks it). */
  handleStop: (options?: ChatStopOptions) => Promise<unknown> | void;
  /** Resume; `target` is the model and worker it continues on, `choices` whether the sessions stopped together
   * with it continue too. */
  handleResume: (recovery?: ChatRecoveryRequest, confirmPendingToolReplay?: boolean, target?: ChatResumeTarget,
    choices?: Pick<ContinueChoices, "group" | "groupSessionIds" | "confirmPendingToolReplay">,
    outcome?: { onAccepted?: () => void; onRefused?: (error: unknown) => void }) => boolean;
  dispatch: (action: HeroChatAction) => void;
  agentRunning: boolean;
  error: string | null;
  connectionError: string | null;
  errorEventCount: number;
  freshContextFailure: string | null;
  availableArtifacts: AvailableArtifact[];
  headNode: ResponseNode | undefined;
  isConnecting: boolean;
  clearError?: () => void;
  /** Scroll to the tool call that started a transfer, from the transfer banner. */
  onRevealTransfer?: (toolCallId: string) => void;
  /** The offered models and the model and worker the next message is sent with, as they change: prompts sent outside the composer start from them. Null when the composer goes, and in New Chat until it knows its worker. */
  onComposerChoiceChange?: (choice: ComposerChoice | null) => void;
}

export const Prompt = forwardRef<ChatComposerHandle, PromptProps>(function Prompt(props, ref) {
  // Both entry points show the same placeholder while the models load.
  return (
    <Suspense
      fallback={
        <p className="text-sm text-muted-foreground" role="status">
          Loading…
        </p>
      }
    >
      <PromptComposer {...props} ref={ref} />
    </Suspense>
  );
});
Prompt.displayName = "Prompt";

const PromptComposer = forwardRef<ChatComposerHandle, PromptProps>(function PromptComposer(
  {
    state,
    headNode,
    handleSendMessage,
    saveDraft,
    draftActions,
    onArtifactsChanged,
    handleStop,
    handleResume,
    target,
    newConversation,
    dispatch,
    editQueuedMessage,
    dequeueMessage,
    sendNowMessage,
    holdQueuedMessage,
    releaseQueuedMessage,
    moveQueuedMessage,
    movingQueuedMessage,
    readContinueChoices,
    readStopChoices,
    agentRunning,
    error,
    connectionError,
    errorEventCount,
    freshContextFailure,
    availableArtifacts,
    isConnecting,
    clearError,
    sessionId,
    onRevealTransfer,
    onComposerChoiceChange,
  }: PromptProps,
  ref,
) {
  const { incidents } = useWorkspaceRemediations();
  // In a team's own chat, its team: the workers and the storage are the team's, and what is one person's (a default
  // worker, a browser) isn't there.
  const { team } = useAccount();
  const viewerId = useViewerId();
  // On a large desktop the chat's sidebar shows the plan and the commands (its Plan and Commands tabs),
  // folded or not: their banners leave the composer, and what needs an answer here, or passes quickly, stays.
  const besideSidebar = useChatSidebar() !== null;
  const supportsFreshContext = target?.type === "project" || (target?.type === "workspace" && target.rootProfile === "visible_projects");
  const projectId = target?.type === "project" ? target.projectId : undefined;
  const projectBranchName = target?.type === "project" ? target.branchName : undefined;
  // The branch whose shell the worker menu opens: a chat's and New Chat's, whose draft waits for the return. Not in a
  // launch dialog, which the link would leave midway.
  const shellBranch = projectId && projectBranchName && (!newConversation || newConversation.onDraftTargetChange) ? { projectId, branchName: projectBranchName } : null;
  // Every entry point keeps a durable draft and pending send. New Chat's
  // belongs to the draft the page opened (one of several, new-chat-drafts.ts),
  // so it survives changing the target; a launch dialog's to its launch link.
  const draftOwner: ComposerDraftOwner | null =
    sessionId && target
      ? { scopeKey: sessionTargetScopeKey(target), sessionId }
      : (newConversation?.draftOwner ?? null);
  const draftScopeKey = draftOwner?.scopeKey;
  const draftSessionId = draftOwner?.sessionId;
  const storedChatDraft = useMemo(() => {
    return draftScopeKey && draftSessionId ? loadChatDraft(draftScopeKey, draftSessionId) : null;
  }, [draftScopeKey, draftSessionId]);
  const storedPendingSend = useMemo(() => {
    return draftScopeKey && draftSessionId ? loadChatPendingSend(draftScopeKey, draftSessionId) : null;
  }, [draftScopeKey, draftSessionId]);
  const pendingSendWasAccepted = !!storedPendingSend && isChatPendingSendAccepted(state, storedPendingSend);
  // What the composer opens with: the stored draft and the send recorded for it. A send accepted since (its
  // acknowledgement was lost, then the page reloaded) leaves its draft behind, unless the draft changed after it
  // was sent, here or in another tab.
  const sentDraftAccepted = pendingSendWasAccepted && (!storedChatDraft || storedChatDraft.revision === storedPendingSend?.draftRevisionAtSend);
  const openingDraft = sentDraftAccepted ? null : storedChatDraft;
  const openingSend = pendingSendWasAccepted ? null : storedPendingSend;
  const [messageInput, setMessageInput] = useState(openingDraft?.message ?? openingSend?.message ?? newConversation?.launch?.initialMessage ?? "");
  const onDraftChange = newConversation?.onDraftChange;
  useEffect(() => { onDraftChange?.(messageInput); }, [messageInput, onDraftChange]);
  const editorRef = useRef<PromptEditorHandle>(null);
  // A draft save that failed is retried under the same identity when nothing changed.
  const draftAttemptRef = useRef<StoredPendingSend | null>(null);
  const previewArtifact = useArtifactPreview();
  // Prompt history: set while the composer shows an earlier message the user has not edited.
  const [promptRecall, setPromptRecall] = useState<PromptRecall | null>(null);
  // A launch's first message is not a New Chat prompt: it is neither recalled nor recorded there.
  const promptHistoryKey = newConversation ? (newConversation.launch ? null : NEW_CHAT_PROMPT_HISTORY) : (sessionId ?? null);
  const persistDraftRef = useRef<() => void>(() => undefined);
  // The debounced draft save; sending cancels it so the revision it records stays the one that was sent.
  const persistTimerRef = useRef<number | undefined>(undefined);
  // The stored draft as this composer last read or wrote it, or took it from another tab with the same draft open:
  // its chatDraftContentKey (`stored`), and what this composer held then (`content`, and
  // its `key`), the base of a merge when two tabs change the draft at once. The composer stores only its own edits:
  // a tab that shows an older version of the draft, or none, never puts it back over the one another tab saved
  // since, not even when it reloads or closes.
  const openedDraft = useMemo(() => {
    const key = chatDraftContentKey(storedChatDraft);
    return { stored: key, key, content: chatDraftContent(storedChatDraft) };
  }, [storedChatDraft]);
  const synced = useRef<{ stored: string; key: string; content: ChatDraftContent | null }>(openedDraft);
  // Set while this composer writes its draft: the change it hears of then is its own.
  const writingDraft = useRef(false);
  /** Store the draft and remember what was stored; a save that failed is tried again by the next one. */
  const storeDraft = useCallback(
    (content: ChatDraftContent) => {
      if (!draftScopeKey || !draftSessionId) return null;
      writingDraft.current = true;
      try {
        const stored = saveChatDraft(draftScopeKey, draftSessionId, content);
        if (!isChatDraftUnsaved(draftScopeKey, draftSessionId)) {
          const key = chatDraftContentKey(content);
          synced.current = { stored: key, key, content };
        }
        return stored;
      } finally {
        writingDraft.current = false;
      }
    },
    [draftScopeKey, draftSessionId],
  );
  const forgetDraft = useCallback(() => {
    if (!draftScopeKey || !draftSessionId) return;
    writingDraft.current = true;
    try {
      clearChatDraft(draftScopeKey, draftSessionId);
    } finally {
      writingDraft.current = false;
    }
    synced.current = { stored: "", key: "", content: null };
  }, [draftScopeKey, draftSessionId]);
  /** Before a send: the draft stored as it is sent, and the revision the send replaces (the one already stored
   * when this browser would not store it). */
  const storeDraftForSend = (content: ChatDraftContent): string | null => {
    window.clearTimeout(persistTimerRef.current);
    if (!draftScopeKey || !draftSessionId) return null;
    const stored = storeDraft(content);
    if (isChatDraftUnsaved(draftScopeKey, draftSessionId)) return loadChatDraft(draftScopeKey, draftSessionId)?.revision ?? null;
    return stored?.revision ?? null;
  };
  const [pendingImmediateSend, setPendingImmediateSend] = useState<StoredPendingSend | null>(() => {
    // New Chat's queue keeps its own entries; a send recorded before it only restores its text.
    return newConversation ? null : openingSend;
  });
  const [isSending, setIsSending] = useState(false);
  // Ahead of the render: another tab's version of the draft waits while a send is under way (`syncWithStoredDraft`).
  const isSendingRef = useRef(false);
  const startSending = () => {
    isSendingRef.current = true;
    setIsSending(true);
  };
  const stopSending = () => {
    isSendingRef.current = false;
    setIsSending(false);
  };
  // A draft being saved rather than a message sent: the half of Send that offers Save as draft (or Send's menu) shows the
  // spinner, not Send's own.
  const [savingDraft, setSavingDraft] = useState(false);
  // An automatic reload waits until the send in flight is answered.
  useReloadHold(isSending && "sending");
  const [isResumePending, setIsResumePending] = useState(false);
  // The tools "Retry interrupted actions?" names, while it is open.
  const [toolReplayConfirmation, setToolReplayConfirmation] = useState<string[] | null>(null);
  // What it names, kept while it closes, so its closing animation doesn't drop the tools' names.
  const [shownToolReplay, setShownToolReplay] = useState<string[]>([]);
  const toolReplayNames = toolReplayConfirmation ?? shownToolReplay;
  const [pendingWorkerLabel, setPendingWorkerLabel] = useState<string | null>(null);
  // The worker the move confirmation names, kept while it closes, so its closing animation never reads "Move this chat
  // to null?".
  const [shownPendingWorkerLabel, setShownPendingWorkerLabel] = useState<string | null>(null);
  const workerConfirmationLabel = pendingWorkerLabel ?? shownPendingWorkerLabel;
  const [wantedWorkerLabel, setWantedWorkerLabel] = useState<string | null>(openingSend?.workerLabel ?? openingDraft?.workerLabel ?? null);
  // New Chat and a launch: the parts of the agent's context the conversation
  // starts without, kept in the draft until the conversation is created.
  // Like the text, the draft's choice wins over an earlier attempted send's.
  const isNewConversation = Boolean(newConversation);
  // One of New Chat's drafts remembers where it goes (the project, branch and
  // new branch selected for it, once they are known), so opening it from its
  // chip selects them again (new-chat-drafts.ts).
  const tracksTarget = newConversation?.draftTarget !== undefined;
  const [draftTarget, setDraftTarget] = useState<ChatDraftTarget | null>(() => (tracksTarget ? (storedChatDraft?.target ?? null) : null));
  const wantedTarget = newConversation?.draftTarget ?? null;
  useEffect(() => {
    if (!wantedTarget) return;
    setDraftTarget((current) => (chatDraftTargetKey(current) === chatDraftTargetKey(wantedTarget) ? current : wantedTarget));
  }, [wantedTarget]);
  // A delivered message moved the conversation to another worker (a queued
  // message edited to another one): a composer that showed the
  // conversation's worker follows it, as a reload would. Another worker chosen
  // here for the next message stays.
  const previousSessionWorker = useRef(state.workerLabel);
  useEffect(() => {
    const previous = previousSessionWorker.current;
    previousSessionWorker.current = state.workerLabel;
    if (isNewConversation || !previous || previous === state.workerLabel) return;
    setWantedWorkerLabel((wanted) => (wanted === previous ? null : wanted));
  }, [isNewConversation, state.workerLabel]);
  // Failures of this composer's own actions (sending, switching workers), for either entry point.
  const [composerFailure, setComposerFailure] = useState<SendFailure | null>(null);
  const composerError = composerFailure?.text ?? null;
  const setComposerError = (text: string | null) => setComposerFailure(text === null ? null : { text, cancelled: false });
  // Send's popover: the choices it asks, and the answer the next send carries.
  const [sendChoices, setSendChoices] = useState<{ plan: ContinueChoicePlan; error: string | null } | null>(null);
  const sendChoicesRef = useRef<ContinueChoices | undefined>(undefined);
  // Where the account's workspace and conversations fill the storage they share, Send waits, and the composer says what
  // frees space. A remediation chat's input is exempt (D13). A refusal the server gave anyway reads the storage again.
  const fullStorage = useFullStorage(isWorkspaceRemediationMode(state.fixedMode));
  useStorageRefusalRefresh(error, composerError);
  const workersQuery = usePromptWorkers();
  const settingsQuery = api.getSettings.useQuery({
    queryKey: ["getSettings"],
    queryData: {},
    enabled: !team && (!!newConversation || !state.workerLabel),
  });
  const defaultWorkerPending = !team && settingsQuery.isPending;
  const setChatSessionWorkerMutation = api.setChatSessionWorker.useMutation();
  // The providers this project and branch offer, with their models. Another project's or branch's load
  // in the background (New Chat's selection, which also changes once its branches have loaded): the composer keeps
  // the ones it has meanwhile instead of giving way to its loading line, which hid the editor and showed it again.
  // It sends nothing until they have come, so a message never goes with a model its place doesn't offer.
  const wantedProvidersScope = JSON.stringify([projectId ?? null, projectBranchName ?? null]);
  const providersScope = useDeferredValue(wantedProvidersScope);
  const providersLoading = providersScope !== wantedProvidersScope;
  const [providersProjectId, providersBranchName] = JSON.parse(providersScope) as [string | null, string | null];
  const providersQuery = api.getModelProviders.useSuspenseQuery({
    queryKey: [...modelProvidersQueryKey(providersProjectId, providersBranchName)],
    queryData: { query: { projectId: providersProjectId ?? undefined, branchName: providersBranchName ?? undefined } },
  });

  if (providersQuery.data.status !== 200) {
    throw new Error("Failed to fetch the model providers");
  }
  // Every model the account offers here, and those this chat's conversation may run on (cli-availability.ts): a CLI
  // agent of Your agents only while its own session holds the conversation. The menus offer those, and say why the
  // others aren't there. New Chat (no conversation yet) offers everything.
  const allModelProviders = providersQuery.data.payload;
  const modelNote = cliModelNote(allModelProviders, state.cliBinding);

  // The model and effort of the next message: a pending send's,
  // the draft's, the chat's last message's (a message that names no model ran
  // on the default one, or on the chat's own agent), a launch's preselection, else what a new chat starts
  // with (the account's last choice when offered, else the scope's default
  // model at its default effort). One the conversation may not run on (the
  // last message's CLI agent, in a fork) shows as the default it may.
  const headContext = headNode?.context;
  const headSelection = headContext ? boundSelection(allModelProviders, state.cliBinding, contextSelectionOf(headContext)) : undefined;
  const [wantedSelection, setWantedSelection] = useState<WantedModelSelection>(
    () =>
      namedSelection(openingSend) ??
      namedSelection(openingDraft) ??
      headSelection ??
      newConversation?.launch?.initialSelection ??
      scopeProvidersToBinding(allModelProviders, state.cliBinding).initial ??
      {},
  );
  // With the chat's own agent, and the one chosen for this message, also while it is signed out.
  const modelProviders = scopeProvidersToBinding(allModelProviders, state.cliBinding, [headSelection, wantedSelection]);
  const hasConfiguredProvider = modelProviders.providers.length > 0;
  // A session opened before its first message exists (New Chat's queue,
  // launches included, creates the session before it sends the message) takes
  // that message's selection when it arrives, unless one was already chosen here.
  const selectionSettled = useRef(Boolean(namedSelection(openingSend) ?? namedSelection(openingDraft) ?? headContext));
  const selectModel = useCallback((next: WantedModelSelection) => {
    selectionSettled.current = true;
    setWantedSelection(next);
  }, []);
  const headSelectionKey = headSelection ? JSON.stringify(headSelection) : null;
  useEffect(() => {
    if (selectionSettled.current || headSelectionKey === null) return;
    selectionSettled.current = true;
    setWantedSelection(JSON.parse(headSelectionKey) as WantedModelSelection);
  }, [headSelectionKey]);
  // The conversation moved on to another model (a queued message edited to
  // another one, or a message sent elsewhere): a composer that showed
  // the conversation's model follows it, as a reload would. A different model
  // chosen here for the next message stays.
  const previousHeadSelectionKey = useRef(headSelectionKey);
  useEffect(() => {
    const previous = previousHeadSelectionKey.current;
    previousHeadSelectionKey.current = headSelectionKey;
    if (previous === null || headSelectionKey === null || previous === headSelectionKey) return;
    const before = JSON.parse(previous) as WantedModelSelection;
    setWantedSelection((wanted) => (sameSelection(wanted, before) ? (JSON.parse(headSelectionKey) as WantedModelSelection) : wanted));
  }, [headSelectionKey]);
  // What the composer shows and sends: the wanted model as this project and
  // branch offer it, at an effort it accepts. It keeps its identity while it
  // stays the same, so a refetch of the providers stores no new draft.
  const resolvedSelection = resolveModelSelection(modelProviders, wantedSelection);
  const resolvedSelectionKey = resolvedSelection ? JSON.stringify(resolvedSelection) : null;
  const selection = useMemo(() => (resolvedSelectionKey ? (JSON.parse(resolvedSelectionKey) as ModelSelection) : null), [resolvedSelectionKey]);
  // How the next message reaches a busy agent: the Queue or Steer the account chose last (the same in every browser,
  // on every device and in every tab), unless this message has a delivery of its own: Stop and send, which is never
  // remembered, a recovered send's, or a choice the account could not save. Sending goes back to the remembered one.
  const rememberedDelivery = useRememberedDelivery();
  const rememberDelivery = useRememberDelivery();
  const [messageDelivery, setMessageDelivery] = useState<MessageDelivery | null>(pendingImmediateSend?.delivery ?? null);
  const delivery = messageDelivery ?? rememberedDelivery;
  const selectDelivery = (nextDelivery: MessageDelivery) => {
    // This message's at once; Queue and Steer are remembered for the account too, and once they are saved the
    // composer follows the account again. A choice that wasn't saved stays this message's.
    setMessageDelivery(nextDelivery);
    if (nextDelivery === "force") return;
    rememberDelivery(nextDelivery).then(
      () => setMessageDelivery((current) => (current === nextDelivery ? null : current)),
      (error: unknown) => {
        const { label } = getMessageDeliveryInfo(nextDelivery);
        const reason = apiErrorMessage(error, "the save failed").replace(/\.+$/, "");
        setComposerError(`Couldn't remember ${label} for later messages: ${reason}. Your next message here is still sent with ${label}.`);
      },
    );
  };

  // The skills `/` offers: the chat's, or those of the place a new chat starts in. A launch starts on the branch its panel
  // names, and a remediation chat has no skills.
  const skillsBranch = newConversation?.launch?.contextBranchName ?? projectBranchName;
  const placeKnown = !!target || newConversation?.draftTarget === undefined;
  const remediates = isWorkspaceRemediationMode(state.fixedMode);
  const skills = useMemo<SkillSource | null>(
    () =>
      remediates
        ? null
        : sessionId
          ? { kind: "chat", sessionId }
          : projectId && skillsBranch
            ? { kind: "branch", projectId, branchName: skillsBranch }
            : { kind: placeKnown ? "account" : "pending" },
    [placeKnown, projectId, remediates, sessionId, skillsBranch],
  );

  // Files stay local (and in the draft) until a send uploads them to the receiving conversation.
  const upload = useArtifactUpload({
    draftScope: draftScopeKey && draftSessionId ? { kind: "chat", projectId: draftScopeKey, sessionId: draftSessionId } : undefined,
    initialStoredFiles: storedChatDraft?.pendingFiles ?? [],
  });
  const {
    pendingFiles,
    addFiles,
    removeFile: removeUploadedFile,
    clearFiles,
    syncStoredFiles,
    uploadFiles,
    isUploading,
    hasPendingFiles,
    isHydratingDraftFiles,
    isSyncingFiles,
  } = upload;

  // Removing a file removes its references from the text too.
  const handleRemoveFile = (file: PendingFile) => {
    if (isSending) return;
    const index = pendingFiles.findIndex((candidate) => candidate.draftId === file.draftId);
    if (index < 0) return;
    removeUploadedFile(index);
    setPromptRecall(null);
    setMessageInput((current) => removeArtifactReferences(current, file.filename, sessionId));
  };

  // The files of a message that left the composer (sent, saved as the conversation's draft or handed to New Chat's
  // queue) go from this browser, except those the stored draft still names: another tab kept them in it.
  const forgetSentFiles = useCallback(
    (sentFiles: readonly string[]) => {
      if (!draftScopeKey || !draftSessionId) return;
      const named = new Set(loadChatDraft(draftScopeKey, draftSessionId)?.pendingFiles.map((file) => file.draftId));
      const gone = sentFiles.filter((id) => !named.has(id));
      if (gone.length) void deleteDraftFiles({ kind: "chat", projectId: draftScopeKey, sessionId: draftSessionId }, gone);
    },
    [draftScopeKey, draftSessionId],
  );

  // A send accepted since it was recorded (its acknowledgement was lost, then the page reloaded): its draft goes,
  // and the composer opened without it. A draft changed after the send stays, with the files it names. Once.
  const acceptedSendSettled = useRef(false);
  useEffect(() => {
    if (acceptedSendSettled.current || isSending || isHydratingDraftFiles || !draftScopeKey || !draftSessionId || !storedPendingSend || !pendingSendWasAccepted) return;
    acceptedSendSettled.current = true;
    saveChatPendingSend(draftScopeKey, draftSessionId, null);
    if (sentDraftAccepted) {
      forgetDraft();
      void clearFiles();
    } else forgetSentFiles(storedPendingSend.files ?? []);
  }, [clearFiles, draftScopeKey, draftSessionId, forgetDraft, forgetSentFiles, isHydratingDraftFiles, isSending, pendingSendWasAccepted, sentDraftAccepted, storedPendingSend]);

  useEffect(() => {
    if (!pendingImmediateSend) return;
    const pendingSelection = namedSelection(pendingImmediateSend);
    if (pendingSelection) selectModel(pendingSelection);
    if (pendingImmediateSend.delivery) setMessageDelivery(pendingImmediateSend.delivery);
    if (pendingImmediateSend.workerLabel) setWantedWorkerLabel(pendingImmediateSend.workerLabel);
  }, [pendingImmediateSend, selectModel]);

  useEffect(() => {
    // Only an open conversation can show that a pending message arrived (for example after a lost acknowledgement).
    if (
      isSending ||
      isHydratingDraftFiles ||
      !draftScopeKey ||
      !draftSessionId ||
      !pendingImmediateSend ||
      !isChatPendingSendAccepted(state, pendingImmediateSend)
    ) {
      return;
    }
    const storedDraft = loadChatDraft(draftScopeKey, draftSessionId);
    setPendingImmediateSend(null);
    setMessageDelivery(null);
    saveChatPendingSend(draftScopeKey, draftSessionId, null);
    if (!storedDraft || storedDraft.revision === pendingImmediateSend.draftRevisionAtSend) {
      forgetDraft();
      if (messageInput === pendingImmediateSend.message) {
        setPromptRecall(null);
        setMessageInput("");
      }
      void clearFiles();
    } else {
      // The draft changed since the message was sent, here or in another tab: it stays, with the files it names.
      forgetSentFiles(pendingImmediateSend.files ?? []);
    }
  }, [clearFiles, draftScopeKey, draftSessionId, forgetDraft, forgetSentFiles, isHydratingDraftFiles, isSending, messageInput, pendingImmediateSend, state]);

  // The draft as this composer would store it now.
  const draftContent = useMemo<ChatDraftContent>(
    () => ({
      // A recalled message is not a draft until it is edited; the draft stays what it was.
      message: promptRecall ? promptRecall.base : messageInput,
      pendingFiles: pendingFiles.filter((file) => file.persistedInOpfs).map((file) => toStoredDraftFileMeta(file)),
      ...messageModelFields(selection),
      ...(wantedWorkerLabel ? { workerLabel: wantedWorkerLabel } : {}),
      ...(draftTarget ? { target: draftTarget } : {}),
    }),
    [draftTarget, messageInput, pendingFiles, promptRecall, selection, wantedWorkerLabel],
  );
  const draftContentRef = useRef(draftContent);
  useEffect(() => {
    draftContentRef.current = draftContent;
  }, [draftContent]);

  // Counts the versions of the draft this composer took from other tabs (`adoptDraft`), and the last one whose
  // render the debounced save below saw.
  const [adoptions, setAdoptions] = useState(0);
  const seenAdoptions = useRef(0);
  useEffect(() => {
    if (!draftScopeKey || !draftSessionId || isHydratingDraftFiles || isSyncingFiles) return;
    if (seenAdoptions.current !== adoptions) {
      seenAdoptions.current = adoptions;
      // The render that shows another tab's version: what this composer makes of it (the model as offered here, the
      // files as read back) is that version here, and storing it would only send it back. Text written meanwhile is
      // this tab's own edit, and is stored.
      if (draftContent.message === (synced.current.content?.message ?? "")) {
        synced.current = { ...synced.current, key: chatDraftContentKey(draftContent), content: draftContent };
      }
    }

    persistDraftRef.current = () => {
      // Only this composer's own edits: nothing changed here since it read, stored or took the draft. A send under
      // way decides what becomes of the draft (`settleSentDraft`).
      if (isSendingRef.current || chatDraftContentKey(draftContent) === synced.current.key) return;
      storeDraft(draftContent);
    };
    const timeoutId = window.setTimeout(() => persistDraftRef.current(), 250);
    persistTimerRef.current = timeoutId;
    return () => window.clearTimeout(timeoutId);
  }, [adoptions, draftContent, draftScopeKey, draftSessionId, isHydratingDraftFiles, isSyncingFiles, storeDraft]);

  useEffect(() => {
    const flushDraft = () => persistDraftRef.current();
    // A tab the user leaves stores its last edit at once, not 250 ms later (later still in a hidden tab), so the tab
    // they go to has it.
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") flushDraft();
    };
    window.addEventListener("pagehide", flushDraft);
    window.addEventListener("blur", flushDraft);
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      window.removeEventListener("pagehide", flushDraft);
      window.removeEventListener("blur", flushDraft);
      document.removeEventListener("visibilitychange", flushWhenHidden);
      flushDraft();
    };
  }, []);

  // The same draft open in several tabs of this browser: the same
  // chat, or the same New Chat draft. This composer follows the other tabs' saves of it as they happen, so what is
  // written in one tab shows in the others, and no tab stores its older version over another's.
  //
  // `takeDraft` shows a version of the draft: its text (the editor keeps its caret where it was in the text), files,
  // model, worker and, in New Chat, where it goes, which the page then selects.
  const onDraftTargetChange = newConversation?.onDraftTargetChange;
  const takeDraft = useCallback(
    (content: ChatDraftContent | null) => {
      const message = content?.message ?? "";
      setPromptRecall(null);
      editorRef.current?.syncText(message);
      setMessageInput(message);
      syncStoredFiles(content?.pendingFiles ?? []);
      const named = namedSelection(content);
      if (named) selectModel(named);
      setWantedWorkerLabel(content?.workerLabel ?? null);
      if (tracksTarget) {
        if (content?.target) setDraftTarget(content.target);
        onDraftTargetChange?.(content?.target ?? null);
      }
    },
    [onDraftTargetChange, selectModel, syncStoredFiles, tracksTarget],
  );
  /** Show another tab's version of the draft: this composer had no edit of its own since it last synced. */
  const adoptDraft = useCallback(
    (theirs: ChatDraftContent | null, theirsKey: string) => {
      synced.current = { stored: theirsKey, key: theirsKey, content: theirs };
      // What this composer was about to store is older than that version.
      window.clearTimeout(persistTimerRef.current);
      persistDraftRef.current = () => undefined;
      takeDraft(theirs);
      setAdoptions((count) => count + 1);
    },
    [takeDraft],
  );
  // Another tab's version that arrived while a send was under way, taken once the send is answered.
  const syncDeferred = useRef(false);
  const syncRef = useRef<() => void>(() => undefined);
  const syncWithStoredDraft = useCallback(() => {
    if (!draftScopeKey || !draftSessionId || writingDraft.current) return;
    const theirs = chatDraftContent(loadChatDraft(draftScopeKey, draftSessionId));
    const theirsKey = chatDraftContentKey(theirs);
    if (theirsKey === synced.current.stored) return;
    // A send under way decides what becomes of the draft once it is answered (`settleSentDraft`).
    if (isSendingRef.current) {
      syncDeferred.current = true;
      return;
    }
    // Replacing the text now would break what an input method is composing in it.
    if (editorRef.current?.isComposing()) {
      window.setTimeout(() => syncRef.current(), 200);
      return;
    }
    const ours = draftContentRef.current;
    const oursKey = chatDraftContentKey(ours);
    if (oursKey === theirsKey) {
      synced.current = { stored: theirsKey, key: oursKey, content: ours };
      return;
    }
    if (oursKey === synced.current.key) {
      adoptDraft(theirs, theirsKey);
      return;
    }
    // Both tabs changed the draft at once: both edits where they change different parts of the text, else this
    // tab's. Either is stored now, so the other tab takes it.
    const merged = mergeChatDraftContent(synced.current.content, ours, theirs);
    synced.current = { stored: theirsKey, key: theirsKey, content: theirs };
    window.clearTimeout(persistTimerRef.current);
    if (merged) {
      persistDraftRef.current = () => undefined;
      takeDraft(merged);
    }
    storeDraft(merged ?? ours);
  }, [adoptDraft, draftScopeKey, draftSessionId, storeDraft, takeDraft]);
  useEffect(() => {
    syncRef.current = syncWithStoredDraft;
  }, [syncWithStoredDraft]);
  useEffect(() => {
    if (!draftScopeKey || !draftSessionId) return;
    const key = chatDraftStorageKey(draftScopeKey, draftSessionId);
    return subscribeChatDraftChanges((changed) => {
      if (changed === null || changed === key) syncWithStoredDraft();
    });
  }, [draftScopeKey, draftSessionId, syncWithStoredDraft]);
  // A tab shown again checks for saves it could not hear of: a page restored from the back-forward cache heard none
  // while it was away.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") syncWithStoredDraft();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) syncWithStoredDraft();
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [syncWithStoredDraft]);
  useEffect(() => {
    if (isSending || !syncDeferred.current) return;
    syncDeferred.current = false;
    syncWithStoredDraft();
  }, [isSending, syncWithStoredDraft]);
  /**
   * A message left the composer (sent, saved as the conversation's draft or handed to New Chat's queue): true when
   * the stored draft is still what this composer last read or stored, and then it goes. Otherwise another tab
   * changed the draft meanwhile: that version stays the draft, here too (the caller takes it, `adoptStoredDraft`),
   * and of the message's files only those it no longer names go.
   */
  const settleSentDraft = (sentFiles: readonly string[]): boolean => {
    if (!draftScopeKey || !draftSessionId) return true;
    if (chatDraftContentKey(loadChatDraft(draftScopeKey, draftSessionId)) === synced.current.stored) {
      forgetDraft();
      return true;
    }
    forgetSentFiles(sentFiles);
    return false;
  };
  const adoptStoredDraft = () => {
    if (!draftScopeKey || !draftSessionId) return;
    const theirs = chatDraftContent(loadChatDraft(draftScopeKey, draftSessionId));
    adoptDraft(theirs, chatDraftContentKey(theirs));
  };

  const setDraftValue = (value: string) => {
    // Any edit keeps the text as an ordinary draft and leaves prompt history.
    setPromptRecall(null);
    setMessageInput(value);
  };

  // The editor inserts at its caret with the textarea's spacing rules; references become chips.
  const insertTextAtCursor = useCallback((text: string) => {
    setPromptRecall(null);
    return editorRef.current?.insertTextAtCursor(text) ?? false;
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        editorRef.current?.focus();
      },
      insertTextAtCursor,
    }),
    [insertTextAtCursor],
  );

  // A prefilled field's caret starts at its beginning; a launch places it
  // once at the end of its message, so what is added before the text is
  // clicked (a pasted snapshot, an attached file's reference) follows the request.
  const isLaunch = Boolean(newConversation?.launch);
  const launchCaretPlaced = useRef(false);
  useEffect(() => {
    if (!isLaunch || launchCaretPlaced.current || !editorRef.current) return;
    launchCaretPlaced.current = true;
    editorRef.current.moveCaretToEnd();
  }, [isLaunch]);

  // Binding an existing conversation's first worker, before its first message.
  const bindSessionWorker = async (workerLabel: string) => {
    if (!sessionId) throw new Error("This chat has no ID to bind a worker to.");
    const response = await setChatSessionWorkerMutation.mutateAsync({
      params: { sessionId },
      // A window, not the complete transcript; the chat's poll keeps the history current.
      query: CHAT_WINDOW_QUERY,
      body: { workerLabel, expectedWorkerLabel: null },
    });
    if (response.status !== 200) throw new Error("Failed to select the worker. Retry the original message.");
    dispatch({ type: "SYNC_SERVER", payload: response.payload });
    queryClient.setQueryData(["getChatSession", sessionId], { status: 200, payload: response.payload });
    return response.payload.workerLabel;
  };

  // Which conversation receives the message: the one lifecycle difference between the entry points. A new
  // conversation's message goes to New Chat's queue instead (`handOffToQueue`).
  const currentComposerDelivery = (): ComposerDelivery | null =>
    sessionId && !newConversation
      ? existingConversationDelivery({
          sessionId,
          workerLabel: state.workerLabel,
          canBindWorker: !workerSelectorDisabled,
          bindWorker: bindSessionWorker,
          send: ({ workerLabel, ...payload }) => handleSendMessage({
            ...payload,
            ...(isWorkspaceRemediationMode(state.fixedMode) ? {} : { workerLabel }),
            // What Send's popover chose.
            ...(sendChoicesRef.current ? { choices: sendChoicesRef.current } : {}),
          }),
        })
      : null;

  const handleSend = async (choices?: ContinueChoices) => {
    // New Chat and a launch hand the message to New Chat's queue.
    if (newConversation) return handOffToQueue("send");
    if (!canSend || !draftScopeKey || !draftSessionId) return;
    // Continuing a stopped chat can be a choice: whether the sessions stopped
    // together with it continue too. Send asks it in its popover, then sends with the answer.
    if (!choices && continuePlan && continuePlanAsks(continuePlan)) {
      setSendChoices({ plan: continuePlan, error: null });
      return;
    }
    sendChoicesRef.current = choices && Object.keys(choices).length ? choices : undefined;
    const composerDelivery = currentComposerDelivery();
    if (!composerDelivery) return;
    const draftToSend = messageInput;
    // A sent recalled message is an ordinary message from here on.
    setPromptRecall(null);
    startSending();
    setComposerError(null);
    try {
      // A debounced save of the same text must not replace the revision this send records.
      const revision = storeDraftForSend({
        message: draftToSend,
        pendingFiles: pendingFiles.filter((file) => file.persistedInOpfs).map((file) => toStoredDraftFileMeta(file)),
        ...messageModelFields(selection),
        ...(workerSelection.label ? { workerLabel: workerSelection.label } : {}),
      });
      const content: ComposerSendContent = {
        message: draftToSend,
        files: pendingFiles.map((file) => file.draftId),
        ...messageModelFields(selection),
        ...(workerSelection.label ? { workerLabel: workerSelection.label } : {}),
      };
      // Resending unchanged content retries the same message, so a lost response never duplicates it; so does
      // sending the message another tab sent from the same draft and has no answer for yet.
      const recorded = loadChatPendingSend(draftScopeKey, draftSessionId);
      const retry = [pendingImmediateSend, recorded].find((candidate): candidate is StoredPendingSend => !!candidate && isSameSendContent(candidate, content)) ?? null;
      // Only a send into a busy session carries a delivery; a direct start needs none.
      // A lost acknowledgement may make the session busy before the retry, so a retry keeps its delivery.
      const sendDelivery = retry ? retry.delivery : deliverySelectable ? delivery : undefined;
      const pending: StoredPendingSend = {
        ...content,
        optimisticResponseId: retry?.optimisticResponseId ?? crypto.randomUUID(),
        draftRevisionAtSend: revision,
        ...(sendDelivery ? { delivery: sendDelivery } : {}),
      };
      setPendingImmediateSend(pending);
      saveChatPendingSend(draftScopeKey, draftSessionId, pending);

      const result = await sendComposerMessage(pending, composerDelivery, uploadFiles);
      if (!result.ok) {
        // A choice that appeared meanwhile (the chat stopped together with others since the composer looked): Send
        // asks it, and sending with the answer retries the same message.
        const refusal = choiceRefusalOf(result.error);
        if (refusal && !("workingSubagents" in refusal.choices)) {
          setSendChoices({ plan: refusal.choices, error: null });
          void refetchContinuePlan();
          return;
        }
        // The draft and its pending send remain, so sending again retries the same message.
        if (!(result.stage === "deliver" && composerDelivery.reportsDeliveryErrors))
          setComposerFailure(sendFailure(result.error, "sent", "Your message was not sent. Send it again to retry."));
        return;
      }
      setSendChoices(null);

      if (promptHistoryKey) recordSentPrompt(promptHistoryKey, { id: pending.optimisticResponseId, message: result.message });
      // A new chat starts with the model and options sent last.
      if (pending.connection && pending.model) rememberModelSelection({ connection: pending.connection, model: pending.model, ...settledRunOptions(pending) });
      saveChatPendingSend(draftScopeKey, draftSessionId, null);
      setPendingImmediateSend(null);
      setMessageDelivery(null);
      if (settleSentDraft(pending.files ?? [])) {
        // Clear the composer before awaiting, so no render stores the sent text as a draft again.
        setMessageInput("");
        // The worker chosen here went with this message (which moves the
        // conversation when it is delivered, unless it is edited first):
        // the next message follows the conversation again.
        setWantedWorkerLabel(null);
        await clearFiles();
        // Nothing is left to store if the page closes before the next edit.
        persistDraftRef.current = () => undefined;
      } else adoptStoredDraft();
    } catch (error) {
      // Unexpected: every stage of sending reports through the result above.
      setComposerError(apiErrorMessage(error, "Something went wrong while sending. Send it again to retry."));
    } finally {
      stopSending();
    }
  };

  // Save the prompt as the open conversation's draft instead of sending it:
  // its files upload to the worker it is for, and the agent does not start.
  // New Chat saves drafts through its queue.
  const handleSaveDraft = async (): Promise<boolean> => {
    if (newConversation) {
      await handOffToQueue("draft");
      return true;
    }
    if (!canSaveDraft || !saveDraft || !draftScopeKey || !draftSessionId) return false;
    const composerDelivery = currentComposerDelivery();
    if (!composerDelivery) return false;
    const draftText = messageInput;
    setPromptRecall(null);
    startSending();
    setSavingDraft(true);
    setComposerError(null);
    try {
      const revision = storeDraftForSend({
        message: draftText,
        pendingFiles: pendingFiles.filter((file) => file.persistedInOpfs).map((file) => toStoredDraftFileMeta(file)),
        ...messageModelFields(selection),
        ...(workerSelection.label ? { workerLabel: workerSelection.label } : {}),
      });
      const content: ComposerSendContent = {
        message: draftText,
        files: pendingFiles.map((file) => file.draftId),
        ...messageModelFields(selection),
        ...(workerSelection.label ? { workerLabel: workerSelection.label } : {}),
      };
      // Saving unchanged content again retries the same draft.
      const retry = draftAttemptRef.current && isSameSendContent(draftAttemptRef.current, content) ? draftAttemptRef.current : null;
      const attempt: StoredPendingSend = {
        ...content,
        optimisticResponseId: retry?.optimisticResponseId ?? crypto.randomUUID(),
        draftRevisionAtSend: revision,
      };
      draftAttemptRef.current = attempt;
      const result = await saveComposerDraft(attempt, composerDelivery, uploadFiles, (_sessionId, draft) => saveDraft(draft), {
        // A remediation chat's messages can't choose a worker.
        workerLabel: isWorkspaceRemediationMode(state.fixedMode) ? null : (workerSelection.label ?? null),
      });
      if (!result.ok) {
        setComposerFailure(sendFailure(result.error, "saved", "The draft was not saved. Save it again to retry."));
        return false;
      }
      draftAttemptRef.current = null;
      if (settleSentDraft(attempt.files ?? [])) {
        setMessageInput("");
        await clearFiles();
        persistDraftRef.current = () => undefined;
      } else adoptStoredDraft();
      return true;
    } catch (error) {
      setComposerError(apiErrorMessage(error, "Something went wrong while saving the draft. Save it again to retry."));
      return false;
    } finally {
      stopSending();
      setSavingDraft(false);
    }
  };

  // New Chat: the message goes to the first-message queue under the
  // composer, which creates its branch and chat and sends it there (or saves
  // it as the chat's draft). The composer is free for the next chat at once.
  const handOffToQueue = async (kind: "send" | "draft") => {
    const composer = newConversation;
    const workerLabel = workerSelection.label;
    if (!composer || !workerLabel || !draftScopeKey || !draftSessionId) return;
    if (kind === "send" ? !canSend : !canSaveDraft) return;
    const text = messageInput;
    const sent = messageModelFields(selection);
    const sentFiles = pendingFiles.map((file) => file.draftId);
    setPromptRecall(null);
    startSending();
    if (kind === "draft") setSavingDraft(true);
    composer.onSendingChange(true);
    setComposerError(null);
    let entryId: string;
    try {
      window.clearTimeout(persistTimerRef.current);
      entryId = await composer.enqueue({
        kind,
        message: text,
        files: pendingFiles,
        workerLabel,
        ...sent,
      });
    } catch (error) {
      setComposerError(apiErrorMessage(error, "The message could not be queued. Try again."));
      return;
    } finally {
      stopSending();
      setSavingDraft(false);
      composer.onSendingChange(false);
    }
    if (kind === "send" && promptHistoryKey) recordSentPrompt(promptHistoryKey, { id: entryId, message: text });
    // A new chat starts with the model and options sent last.
    if (sent.connection && sent.model) rememberModelSelection({ connection: sent.connection, model: sent.model, ...settledRunOptions(sent) });
    saveChatPendingSend(draftScopeKey, draftSessionId, null);
    setPendingImmediateSend(null);
    // The queue holds the message now: the draft goes, and its chip with it (new-chat-drafts.ts), unless another tab
    // changed it meanwhile.
    if (settleSentDraft(sentFiles)) {
      setMessageInput("");
      await clearFiles();
      persistDraftRef.current = () => undefined;
    } else adoptStoredDraft();
    editorRef.current?.focus();
  };

  const recallPrompt = (key: "ArrowUp" | "ArrowDown") => {
    const next = stepPromptRecall(promptRecall, key, messageInput, () => promptHistory(promptHistoryKey, state.conversation));
    if (next === undefined) return false;
    const value = next ? next.entries[next.index]! : (promptRecall?.base ?? "");
    setPromptRecall(next);
    setMessageInput(value);
    // Like a shell, the caret goes to the end of the recalled text.
    requestAnimationFrame(() => editorRef.current?.moveCaretToEnd());
    return true;
  };

  // Called by the editor before its own key handling: true when handled here.
  const handleKeyDown = (e: KeyboardEvent): boolean => {
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey) {
      if (!recallPrompt(e.key)) return false;
      e.preventDefault();
      return true;
    }
    // On a touch device Enter adds a line; it sends only on a desktop.
    if (enterSends(e)) {
      // A launch's prefilled message is edited, not typed: Enter adds a line there.
      if (newConversation?.launch && !e.metaKey && !e.ctrlKey) return false;
      e.preventDefault();
      void handleSend();
      return true;
    }
    return false;
  };

  // Files chosen with the paperclip, dropped on the composer or pasted into its text: their references go to the caret.
  const handleAddFiles = async (files: File[]) => {
    if (isSending || files.length === 0) return;
    const added = await addFiles(
      files,
      availableArtifacts.map((a) => a.filename),
    );
    if (added.length) insertTextAtCursor(attachmentReferenceText(added));
  };

  // Chips for the references in the text: a file on this device, one
  // in the conversation's artifacts folder, or one this composer can't place.
  // The composer previews files on this device itself.
  const referenceActions: ArtifactReferenceActions = {
    describe: (filename) => {
      if (pendingFiles.some((file) => file.filename === filename)) return { state: "pending", title: `${filename}: on this device, uploaded when you send` };
      if (availableArtifacts.some((artifact) => artifact.filename === filename)) return { state: "artifact", title: `${filename} in this chat's artifacts folder` };
      return { state: "unknown", title: `${filename}: not attached and not in this chat's artifacts folder` };
    },
    preview: (filename) => previewArtifact?.(filename),
    deleteFile: async (filename) => {
      const index = pendingFiles.findIndex((file) => file.filename === filename);
      if (index >= 0) {
        removeUploadedFile(index);
        return true;
      }
      if (!sessionId) return false;
      try {
        await deleteArtifactFile(sessionId, filename);
        onArtifactsChanged?.();
        return true;
      } catch (deleteError) {
        setComposerError(apiErrorMessage(deleteError, `Could not delete ${filename}`));
        return false;
      }
    },
  };

  // A blocked run: it recovers interrupted work by itself, or it
  // waits for Reconcile and resume. The chat reports it as paused while no
  // run executes, and Stop ends it, as it ends a running agent.
  const agentBlocked = !agentRunning && state.status.status === "paused";
  const { workers } = workersQuery;
  const remediationChat = isWorkspaceRemediationMode(state.fixedMode);
  // A remediation's chat runs only on its worker. Once that is no longer the user's, the remediation is over and
  // nothing continues it, also when a worker has that name again, which the chat's status says; while it is away,
  // nothing can.
  const remediationEnded = state.status.status === "stopped" && state.status.cause === "remediation_over";
  const remediationWorker = remediationChat ? workers.find((worker) => worker.label === state.workerLabel) : undefined;
  const remediationOver = remediationChat && ((workersQuery.loaded && !remediationWorker) || remediationEnded);
  const remediationAway = !!remediationWorker && !remediationWorker.live;
  // A chat that is stopping offers it once it has stopped. One whose worker is being repaired and that the
  // remediation holds counts as running: it continues by itself. One that was stopped offers it, and waits there.
  const showSingleResume = !agentRunning && state.status.status !== "stopping" && state.resumeState.resumable && !remediationOver && !remediationAway;
  const cascadeQueryEnabled =
    !!sessionId &&
    !newConversation &&
    !agentRunning &&
    !remediationOver &&
    !remediationAway &&
    state.status.status !== "stopping" &&
    (state.resumeState.resumable || state.status.status === "stopped");
  const { plan: cascadePlan, refetch: refetchCascadePlan, isFetching: isCascadeFetching } = useChatResumeChoices(readContinueChoices, sessionId, cascadeQueryEnabled);
  const showCascadeResume = cascadeQueryEnabled && !!cascadePlan?.available;
  // What sending a message asks while the chat is stopped: whether the sessions
  // stopped together with it continue too. Send's popover asks it; a running chat asks nothing.
  const continueQuery = useQuery({
    queryKey: ["chatContinueChoices", sessionId ?? "", "message", state.statusVersion ?? 0],
    queryFn: () => readContinueChoices!("message"),
    enabled: cascadeQueryEnabled && !!readContinueChoices,
    staleTime: 3_000,
  });
  const continuePlan = cascadeQueryEnabled ? (continueQuery.data ?? null) : null;
  const refetchContinuePlan = continueQuery.refetch;
  const showResumeBanner = showSingleResume || showCascadeResume;
  // Taken back to a message that was answered (Continue from here): nothing went wrong with it, and Resume answers it again.
  const path = isWindowedConversation(state.conversation) ? state.conversation.window.path : null;
  const rewound = !!path && path.active < path.length;
  const answersAgain = rewound && !showCascadeResume && state.resumeState.resumable && state.resumeState.reason === "unprocessed_input";
  const resumeBannerMessage =
    showCascadeResume && cascadePlan
      ? getCascadeResumeBannerMessage(cascadePlan, showSingleResume, state.resumeState)
      : getResumeBannerMessage(state.resumeState, state.status, rewound);
  const recoveryTarget = state.resumeState.resumable ? state.resumeState.recovery : undefined;
  // Resuming runs tool calls without a result again: review them first,
  // unless every one is wait or switch_worker.
  const resumeRequiresConfirmation = !recoveryTarget && state.resumeState.resumable && state.resumeState.requiresConfirmation;
  const resumeLabel = recoveryTarget ? "Reconcile and resume" : resumeRequiresConfirmation ? "Review and resume" : "Resume";
  const pendingResumeToolNames = state.resumeState.resumable ? (state.resumeState.pendingToolNames ?? []) : [];
  // Why the chat can't move to another worker now: its own is being repaired. A worker chosen before that waits.
  const moveLock = newConversation || remediationChat ? null : chatMoveLock(workers, workersQuery.loaded, state.workerLabel);
  const workerSelection = resolvePromptWorkerSelection(
    workers,
    // This is the next message's target, not a command to move the active run.
    // Once chosen it stays stable across inventory polls and queued deliveries.
    newConversation ? newConversation.workerLabel : ((moveLock ? null : wantedWorkerLabel) ?? state.workerLabel),
    (team ? null : settingsQuery.data?.payload.defaultWorkerLabel) ?? null,
  );
  // Whether the chat runs: a message that names another worker moves a
  // chat that isn't running there first, and a running one when the agent
  // reads it; a chat that waits for its disconnected worker moves once it has
  // stopped.
  const chatSettled = !!sessionId && !newConversation && chatIsSettled(state);
  // Why the chat's worker can't take its work now: disconnected, or connected but taking no work.
  const boundWorkerAway = chatWorkerAway(workers, workersQuery.loaded, state.workerLabel);
  const boundWorkerUsable = boundWorkerAway === null;
  // The composer's choice, which prompts sent outside it start from:
  // answers to the agent's requests and MCP App messages, with the models it
  // offers and why it leaves others out. New Chat's is what an empty chat is
  // created with: it waits for the workers and, while none is chosen here, for
  // the account's default one.
  const composerWorkerLabel = workerSelection.label;
  const composerChoiceKnown = !newConversation || (workersQuery.loaded && (!!composerWorkerLabel || !defaultWorkerPending));
  useEffect(() => {
    onComposerChoiceChange?.(composerChoiceKnown ? { providers: modelProviders, selection, workerLabel: composerWorkerLabel, note: modelNote, moveLock } : null);
  }, [composerChoiceKnown, composerWorkerLabel, modelNote, modelProviders, moveLock, onComposerChoiceChange, selection]);
  useEffect(() => () => onComposerChoiceChange?.(null), [onComposerChoiceChange]);
  // What Resume continues on: a model and a worker of its own,
  // chosen in the resume banner, which start as the composer's and follow it
  // until chosen there; sent when they are not the conversation's own. A
  // recovery decision, a transfer still under way and queued messages (each
  // runs on the model and worker it was sent with) keep the conversation's,
  // and a remediation chat keeps its worker.
  const resumeChoosesTarget = showSingleResume && !!sessionId && !newConversation && !recoveryTarget && !state.pendingWorker && state.queuedMessages.length === 0;
  const [resumeChosen, setResumeChosen] = useState<{ selection?: ModelSelection; workerLabel?: string }>({});
  // Each time the chat offers Resume, it starts from the composer's choice again.
  useEffect(() => {
    if (!showResumeBanner) setResumeChosen({});
  }, [showResumeBanner]);
  const resumeShownSelection = resumeChosen.selection ? resolveModelSelection(modelProviders, resumeChosen.selection) : selection;
  const resumeShownWorker = remediationChat ? state.workerLabel : ((moveLock ? null : resumeChosen.workerLabel) ?? workerSelection.label);
  // What the conversation runs on when Resume names no model: its last message's model, else the scope's default,
  // which may be one it can no longer run on (cli-availability.ts): Resume then names the one it shows.
  const conversationSelection = headSelection?.model ? headSelection : resolveModelSelection(allModelProviders, headSelection ?? {});
  const resumeSelection = resumeChoosesTarget && resumeShownSelection && !sameSelection(resumeShownSelection, conversationSelection) ? resumeShownSelection : undefined;
  const resumeWorker = resumeChoosesTarget && !remediationChat && resumeShownWorker && resumeShownWorker !== state.workerLabel ? resumeShownWorker : undefined;
  const resumeTarget = useMemo<ChatResumeTarget>(
    () => ({ ...(resumeSelection ? { selection: resumeSelection } : {}), ...(resumeWorker ? { workerLabel: resumeWorker } : {}) }),
    [resumeSelection, resumeWorker],
  );
  // The conversation can't run on any model the account has (cli-availability.ts): Resume has nothing to continue on.
  const resumeBlocked = resumeChoosesTarget && !hasConfiguredProvider && !!modelNote;
  // Why Resume continues on what it does when it can't choose.
  const resumeKeepsTarget = !showSingleResume || resumeChoosesTarget ? null
    : recoveryTarget ? "Reconcile and resume continues on this chat's own model and worker."
    : state.pendingWorker ? "Resume continues on this chat's model and worker once its move finishes."
    : state.queuedMessages.length ? "Resume continues with the queued messages, each on the model and worker it was sent with: edit them to change that."
    : null;
  const resumeMoveNote = workerMoveNote({ subject: "Resume", target: resumeWorker ?? null, chatWorker: state.workerLabel, chatSettled: true, chatWorkerAway: boundWorkerAway });
  // While the chat offers Resume and the banner follows the composer's worker, a worker chosen here is where Resume continues too.
  const resumeFollowsComposerWorker = showSingleResume && !!resumeBannerMessage && resumeChoosesTarget && !remediationChat && resumeChosen.workerLabel === undefined;
  // Resume's own model and worker chips, in its banner and in "Retry interrupted actions?".
  const resumeSelectors = resumeChoosesTarget ? (
    <span className="flex flex-wrap items-center gap-1">
      <span>{showCascadeResume ? "Resume this chat with" : "Resume with"}</span>
      {resumeShownSelection ? (
        <ModelSelector
          providers={modelProviders}
          selection={resumeShownSelection}
          onSelect={(next) => setResumeChosen((current) => ({ ...current, selection: next }))}
          disabled={isResumePending}
          label="Model for Resume"
          popoverLabel="Model and effort Resume continues with"
          footerNote="applies to Resume"
          note={modelNote}
        />
      ) : resumeBlocked ? (
        <NoModelSelector reason={modelNote} />
      ) : null}
      {remediationChat ? null : (
        <>
          <span>on</span>
          <WorkerSelector
            workers={workers}
            selectedLabel={resumeShownWorker}
            disabled={isResumePending || !!moveLock}
            lockedReason={moveLock}
            movesFrom={state.workerLabel}
            loading={workersQuery.isPending}
            onSelect={(label) => setResumeChosen((current) => ({ ...current, workerLabel: label }))}
            useLabel="Use for Resume"
            shellBranch={shellBranch}
            className="min-w-0 max-w-full"
          />
        </>
      )}
    </span>
  ) : null;
  const tokenUsage = state.conversation?.tokenUsage;
  const contextWindow = tokenUsage?.contextWindow ?? selectedModelContextWindow(modelProviders, selection);
  const inputTokens = tokenUsage?.inputTokens ?? 0;
  const tokenPct = Math.min((inputTokens / contextWindow) * 100, 100);
  // An agent of Your agents makes room in its own context by itself: no fresh one starts for it, so none is announced.
  const showFreshContextBanner = supportsFreshContext && !!sessionId && inputTokens > 0 && tokenPct >= 90 && !cliBindingAgent(state.cliBinding);
  const contextUsageText = `${tokenUsage?.estimated ? "≈" : ""}${formatTokenCount(inputTokens)}/${formatTokenCount(contextWindow)}`;
  // What this chat's own Resume says about the sessions stopped together with it:
  // the Resume popover's Only this chat; none when there is no group.
  const resumeChoicesRef = useRef<{ group: "this" } | undefined>(undefined);
  const requestResume = useCallback(
    (recovery?: ChatRecoveryRequest, confirmPendingToolReplay?: boolean) => {
      if (isResumePending || agentRunning || resumeBlocked) return;
      setIsResumePending(handleResume(recovery, confirmPendingToolReplay, recovery ? undefined : resumeTarget, recovery ? undefined : resumeChoicesRef.current, {
        // A group that appeared meanwhile: the banner reads it again and Resume asks.
        onRefused: (error) => {
          if (choiceRefusalOf(error)) void refetchCascadePlan();
        },
      }));
    },
    [agentRunning, handleResume, isResumePending, refetchCascadePlan, resumeBlocked, resumeTarget],
  );
  const handleResumeAction = useCallback((choices?: { group: "this" }) => {
    if (resumeBlocked) return;
    resumeChoicesRef.current = choices;
    if (resumeRequiresConfirmation) {
      const toolNames = [...pendingResumeToolNames];
      setShownToolReplay(toolNames);
      setToolReplayConfirmation(toolNames);
      return;
    }
    requestResume(recoveryTarget ? { ...recoveryTarget } : undefined);
  }, [pendingResumeToolNames, recoveryTarget, requestResume, resumeBlocked, resumeRequiresConfirmation]);

  useEffect(() => {
    // A fast unsuccessful check can return to paused between polls. The new
    // epoch still acknowledges the click and must release the loading state.
    setIsResumePending(false);
    if (agentRunning || !state.resumeState.resumable) {
      setToolReplayConfirmation(null);
    }
  }, [agentRunning, errorEventCount, state.resumeState.resumable, recoveryTarget?.epoch]);
  const pendingWorkerAheadCount = getWorkerBranchAheadCount(workers, workerConfirmationLabel, projectId, projectBranchName);
  const hasUsableWorker = workerSelection.worker?.live === true;
  // Choosing a message target is safe during execution/startup. A reserved
  // transfer still owns the binding and must finish first, a chat waits on a
  // worker being repaired, and a remediation's chat keeps the one it repairs.
  const workerLockedReason = remediationChat
    ? `This chat repairs worker '${state.workerLabel}', so it runs only there`
    : state.pendingWorker
      ? sessionTransferMessage(state.pendingWorker)
      : moveLock;
  const workerSelectorDisabled = (!sessionId && !newConversation) || !!workerLockedReason || setChatSessionWorkerMutation.isPending;
  const composerBusy = isConnecting || isUploading || isHydratingDraftFiles || isSending || setChatSessionWorkerMutation.isPending;
  // Longer than a message may be, sent or saved: the line above the box says so (composer.tsx), and the text stays here.
  const tooLong = useMemo(() => excessMessageLength(messageInput), [messageInput]);
  // While the chat's first message is being sent, which takes as long as its files need, another one would get ahead of it.
  const firstMessageArriving = !newConversation && (state.drafts ?? []).some((draft) => draft.arriving === "sending");
  const canSend =
    !composerBusy &&
    tooLong === null &&
    // Files another tab added to the draft are still being read: the message waits for them.
    !isSyncingFiles &&
    !providersLoading &&
    !connectionError &&
    !workersQuery.isError &&
    (newConversation ? newConversation.ready : !!sessionId) &&
    hasConfiguredProvider &&
    hasUsableWorker &&
    !fullStorage &&
    !state.pendingWorker &&
    !firstMessageArriving &&
    (Boolean(state.workerLabel) || !workerSelectorDisabled) &&
    Boolean(messageInput.trim() || hasPendingFiles);
  // A draft: one of the open conversation's, or the one New Chat's queue
  // creates. Its files upload now, and a conversation without a worker
  // binds the shown one first, so both need a usable worker; never in place
  // of an unconfirmed send or for a launch, whose message starts its session.
  const draftSupported = !!(newConversation ? !newConversation.launch : saveDraft && sessionId);
  const canSaveDraft =
    draftSupported &&
    !composerBusy &&
    tooLong === null &&
    !isSyncingFiles &&
    !providersLoading &&
    !connectionError &&
    !pendingImmediateSend &&
    (newConversation ? newConversation.ready : !!sessionId) &&
    !state.pendingWorker &&
    (hasPendingFiles || !state.workerLabel || !!newConversation ? hasUsableWorker && (Boolean(state.workerLabel) || !workerSelectorDisabled) : true) &&
    Boolean(messageInput.trim() || hasPendingFiles);
  // The conversation's drafts wait as chips in the banner above the box (drafts-banner.tsx). One opened takes the
  // box's place, until it is sent, saved or cancelled; what the box held is saved as a draft of its own first.
  const drafts = newConversation || !draftActions ? [] : (state.drafts ?? []);
  const [draftInBox, setDraftInBox] = useState<SessionDraft | null>(null);
  const draftInBoxNow = draftInBox ? (drafts.find((draft) => draft.id === draftInBox.id) ?? null) : null;
  // Its first message while New Chat brings it from this browser: more than a chip says of it, over the chips.
  const broughtHere = useFirstMessageHere(newConversation ? undefined : sessionId);
  const broughtDraft = broughtHere && drafts.find((draft) => draft.id === broughtHere.id);
  // While it is open in the box: the files that go with it from here.
  const [broughtFiles, setBroughtFiles] = useState<readonly File[]>([]);
  /** Whether it opened. */
  const handleOpenDraft = async (draft: SessionDraft): Promise<boolean> => {
    if (draftInBox) return false;
    if (messageInput.trim() || hasPendingFiles) {
      if (!canSaveDraft) {
        setComposerError(DRAFT_NOT_OPENED);
        return false;
      }
      if (!(await handleSaveDraft())) return false;
    }
    setComposerError(null);
    setDraftInBox(draft);
    return true;
  };
  const editFirstMessage = async (entry: NewChatQueueEntry, draft: SessionDraft) => {
    holdNewChatEntry(entry.id);
    const has = (file: File) => draft.attachments.some((attachment) => attachment.filename === file.name);
    // What the draft has already is uploaded; but what is on a worker that is away stays there, and this browser has it for
    // another one too. Of a draft that somebody saved, only the files that it is to have.
    const away = entry.step === "worker";
    const files = (await newChatEntryFiles(entry.id)).filter((file) => (entry.lacking ? draft.missingFiles.includes(file.name) || (away && has(file)) : away || !has(file)));
    setBroughtFiles(files);
    if (!(await handleOpenDraft(draft))) releaseNewChatEntry(entry.id, false);
  };
  // The server queues a message whenever a generation runs or the turn is unfinished; offer the delivery
  // choice exactly then. An idle turn with only queued messages starts a new send directly instead, and so does one
  // that a message continues, such as one the model provider's safety check stopped. A remediation's chat takes none
  // without its worker.
  const agentAtWork = agentRunning || state.status.status === "waiting";
  // While the chat waits for its agent's computer, a message with another model goes on with that at once.
  const awaitedAgent = state.status.status === "synchronizing" ? state.status.waitsForAgent : undefined;
  const endsWait = !!awaitedAgent && !!selection && contextAgent(modelProviders, state.cliBinding, selection) !== awaitedAgent;
  const deliverySelectable =
    !endsWait &&
    (agentAtWork ||
      (state.resumeState.resumable && state.resumeState.reason !== "queued_messages" && !messageContinues(state.resumeState) && !remediationOver && !remediationAway));
  const pace: DeliveryPace = queueGate(state) === "held" ? "paused" : agentAtWork ? "working" : "stopped";
  const deliveryInfo = getMessageDeliveryInfo(delivery, pace);
  // Send shows, alone or beside Stop, unless the chat is stopping, or it runs or is blocked and the box holds nothing
  // it can send: Stop is alone then.
  const sendShown = state.status.status !== "stopping" && (canSend || isSending || (!agentRunning && !agentBlocked));
  // Save as draft is part of Send wherever Send shows and the composer saves drafts: the last item of Send's delivery
  // menu while Send has one, there while the box holds something, else the first half of Send's split button, disabled
  // like Send while there is nothing to save. Only beside Stop alone, or while the chat stops, is it a grey button of
  // its own, while the box holds something.
  const draftOffered = draftSupported && Boolean(messageInput.trim() || hasPendingFiles);
  // Send's own button in its split: first, before the delivery choice; last, after Save as draft.
  const sendSplitClass = deliverySelectable ? SEND_SPLIT_START_CLASS : draftSupported ? SEND_SPLIT_END_CLASS : undefined;
  // Chosen with the keyboard, Save as draft puts the focus in the box for the next message once the composer is free
  // again, unless something else took it meanwhile: the control that ran it is disabled while the draft saves, and
  // Send's menu, which would give the focus back to its half, has closed.
  const [focusBoxWhenFree, setFocusBoxWhenFree] = useState(false);
  useEffect(() => {
    if (!focusBoxWhenFree || composerBusy) return;
    setFocusBoxWhenFree(false);
    if (document.activeElement === null || document.activeElement === document.body) editorRef.current?.focus();
  }, [composerBusy, focusBoxWhenFree]);
  const saveDraftAction: SendAction = {
    label: "Save as draft",
    description: newConversation
      ? "Create the chat with this message as its draft, on every device, without starting the agent"
      : "Keep this message as one of this chat's drafts, a chip above the box, on every device, without sending it",
    icon: FilePen,
    disabled: !canSaveDraft,
    pending: savingDraft,
    onSelect: () => void handleSaveDraft(),
    returnFocus: () => setFocusBoxWhenFree(true),
  };
  // Send as a split button: with the delivery choice as its second half while the choice is offered, its menu ending in
  // Save as draft; else after Save as draft, where the composer saves drafts.
  const withSendSplit = (send: ReactNode) =>
    deliverySelectable ? (
      <SendWithDelivery
        send={send}
        delivery={delivery}
        setDelivery={selectDelivery}
        pace={pace}
        disabled={composerBusy}
        action={draftOffered ? saveDraftAction : undefined}
      />
    ) : draftSupported ? (
      <SendWithAction send={send} action={saveDraftAction} />
    ) : (
      send
    );
  // The worker shown here can't take the next message: why, and what works.
  const unusableWorkerAdvice = (label: string, worker: PromptWorker | null): string => {
    if (worker?.socketConnected) return `Worker '${label}' is ${worker.activity?.phase ?? "starting"}. ${worker.activity?.detail ?? "Wait for workspace preparation to finish."}`;
    const what = worker
      ? `Worker '${label}' is disconnected${worker.lastSeen ? ` (${worker.lastSeen})` : ""}.`
      : team
        ? `Worker '${label}' is no longer one of ${team.name}'s.`
        : removedWorkerText(label);
    if (newConversation) return `${what} Select a connected worker to continue.`;
    // A remediation's chat repairs that worker and never moves to another one.
    if (remediationOver) return `${what} This repair is over.`;
    if (remediationChat)
      return incidents.some((incident) => incident.remediationSessionId === sessionId)
        ? `${what} ${state.resumeState.resumable ? "You can resume the remediation" : "The remediation continues"} once it reconnects. If it won't come back, ${team ? `an admin removes it on ${team.name}'s page` : "remove it in Settings → Workers"}, which ends the remediation.`
        : `${what} This chat runs only there, so it takes messages once it reconnects.`;
    // A worker chosen here for the next message that went away since.
    if (label !== state.workerLabel) return `${what} Choose a connected worker for your next message.`;
    const moves = `your next message${showResumeBanner && resumeChoosesTarget ? ", or Resume," : ""} moves the chat there first`;
    if (chatSettled) return `${what} Choose a connected worker: ${moves}.`;
    return `${what}${worker ? " This chat continues on it once it reconnects." : ""} To continue on another worker now, stop the chat, then choose a connected worker: ${moves}.`;
  };
  const workerAvailabilityMessage = workersQuery.isError
    ? "Unable to check worker status. Retrying…"
    : !workerSelection.label && defaultWorkerPending
      ? "Loading default worker… You can also choose a worker."
      : !workerSelection.label && !team && settingsQuery.isError
        ? "Could not load your default worker. Choose a worker before sending a message."
        : workerSelection.requiresExplicitSelection
          ? "Choose a worker before sending a message."
          : !workersQuery.isPending && !hasUsableWorker
            ? workerSelection.label
              // The status of a chat that stopped for want of its worker says how that stands, with what continues it, and so
              // does that of a remediation that is over. This page's list of workers may be a few seconds behind it.
              ? workerSelection.label === state.workerLabel && state.status.status === "stopped" && state.status.cause && state.status.message
                ? null
                : unusableWorkerAdvice(workerSelection.label, workerSelection.worker)
              : team ? noTeamWorkerNotice(team) : NO_WORKER_NOTICE
            : updateRequiredWorkerNotice(workerSelection.worker) ?? notTakingWorkWorkerNotice(workerSelection.worker) ?? staleWorkerNotice(workerSelection.worker);
  // The worker the message goes to is being repaired: what sending does then. The remediation's own chat is what
  // repairs it, and a chat that waits for it already says so where its agent's status shows.
  const repairNotice = remediationChat ? null
    : newConversation
      ? repairedWorkerNotice(workerSelection.worker, "new", workers.some((worker) => worker.label !== workerSelection.label && workerSelectable(worker) && !worker.remediation))
      : workerSelection.label !== state.workerLabel
        ? repairedWorkerNotice(workerSelection.worker, "move")
        : agentRunning ? null : repairedWorkerNotice(workerSelection.worker, "here");
  // One that no agent works on needs you: the notice leads to its chat.
  const repairNeedingUser = repairNotice ? incidents.find((incident) => incident.originWorkerLabel === workerSelection.label && incident.needsUser) : undefined;
  // What the next message does to the chat's worker when it names another one.
  const nextMessageMoveNote = !newConversation && wantedWorkerLabel && !moveLock
    ? workerMoveNote({ subject: "Your next message", target: wantedWorkerLabel, chatWorker: state.workerLabel, chatSettled, chatWorkerAway: boundWorkerAway })
    : null;
  // Of a chat whose worker is back, its status says that Resume and the next message continue there. With another one chosen
  // for either, the notes beside it say where they go, and the status says only that it is back.
  const statusText = (text: string) => {
    const back = state.workerLabel && (resumeWorker || nextMessageMoveNote) ? workerBackText(state.workerLabel) : null;
    return back && text.startsWith(back) ? back : text;
  };
  const confirmWorkerSelection = () => {
    if (!pendingWorkerLabel || workerSelectorDisabled) return;
    setWantedWorkerLabel(pendingWorkerLabel);
    setPendingWorkerLabel(null);
    setComposerError(null);
  };
  // Confirmation selects the next message's worker only: sending moves the
  // chat there, first when it isn't running (the server moves it before it
  // accepts the message), else when the agent reads the message.
  const handleWorkerSelect = (label: string) => {
    if (newConversation) newConversation.onWorkerChange(label);
    else if (label === state.workerLabel) setWantedWorkerLabel(label);
    else if (label !== workerSelection.label) {
      setComposerError(null);
      setShownPendingWorkerLabel(label);
      setPendingWorkerLabel(label);
    }
  };

  useComposerTools({
    scope: draftScopeKey && draftSessionId ? `${draftScopeKey}:${draftSessionId}` : null,
    summary: {
      sessionId: sessionId ?? null,
      target,
      agentStatus: state.status.status,
      agentRunning,
      model: selection ? { ...selection, label: modelSelectionText(modelProviders, selection) } : null,
      worker: workerSelection.label,
      draftCharacters: messageInput.length,
      attachmentCount: pendingFiles.length,
      canSend,
      busy: composerBusy,
      delivery: deliverySelectable ? delivery : "immediate",
      pendingSend: !!pendingImmediateSend,
      notices: [
        connectionError,
        composerError,
        tooLong !== null ? messageTooLong(tooLong) : null,
        workerAvailabilityMessage ?? repairNotice,
        // Without a model the model chip says so, and its menu offers what gets one (no-model-selector.tsx); a
        // conversation that can't run on any model the account has says why.
        !hasConfiguredProvider ? (modelNote ?? NO_MODEL_TEXT) : null,
        fullStorage ? `${team ? `${team.name}'s` : "Your"} storage is full` : null,
      ].filter(Boolean),
    },
    text: messageInput,
    disabled: composerBusy,
    pendingSend: !!pendingImmediateSend,
    setText: setDraftValue,
  });

  return (
    <>
      {/* The same markup for both entry points: the page around the composer adds its own spacing. */}
      <div className="flex-shrink-0 w-full">
        <div className="space-y-2">
          {/* Banners stack above input */}
          {sessionId && !besideSidebar ? <RunningProcessesBanner sessionId={sessionId} /> : null}
          {/* Running file transfers: one view of each, with Cancel; the file name jumps to its call. */}
          {sessionId ? <TransfersBanner onReveal={onRevealTransfer} /> : null}
          {/* The plan the agent shows the user, from the synchronized workspace. */}
          {sessionId && state.shownPlan && !besideSidebar ? <PlanBanner sessionId={sessionId} path={state.shownPlan} agentRunning={agentRunning || isRecoveringStatus(state.status)} /> : null}
          {error && (state.status.status !== "error" || state.status.message !== error) && (
            <ChatBanner type="error" message={<PlanLinkText text={error} />} onDismiss={clearError} />
          )}
          {/* An archived conversation's history that cannot be read says so (cold history). */}
          {connectionError && <ChatBanner type="warning" message={historyUnavailableBanner(connectionError) ?? `Chat updates are temporarily unavailable. Reconnecting to ${PRODUCT_NAME}…`} />}
          {composerFailure && (
            <ChatBanner type={composerFailure.cancelled ? "info" : "error"} message={<PlanLinkText text={composerFailure.text} />} onDismiss={() => setComposerError(null)} />
          )}
          {fullStorage && <ComposerStorageNotice storage={fullStorage} />}
          {!connectionError && workerAvailabilityMessage && (
            workerAvailabilityMessage !== NO_WORKER_NOTICE ? <ChatBanner type="warning" message={team && workerAvailabilityMessage === noTeamWorkerNotice(team) ? <NoTeamWorkerNotice team={team} /> : workerAvailabilityMessage} />
              : <NoComputerNotice elsewhere={<ChatBanner type="warning" message={<NoWorkerNotice />} />} />
          )}
          {/* The agents on one's own computer don't run a team's chats. */}
          {!connectionError && !hasConfiguredProvider && !modelNote && !team && <AgentsComingNotice />}
          {!connectionError && !workerAvailabilityMessage && repairNotice && (
            <ChatBanner
              type={repairNeedingUser ? "warning" : "info"}
              message={
                repairNeedingUser ? (
                  <>
                    {repairNotice} <RemediationChatLink remediation={repairNeedingUser} />
                  </>
                ) : (
                  repairNotice
                )
              }
            />
          )}
          {!showResumeBanner && state.status.status === "stopped" && state.status.message && (
            <ChatBanner type="warning" message={statusText(state.status.message)} />
          )}
          {supportsFreshContext && freshContextFailure && <ChatBanner type="error" message={freshContextFailure} />}
          {showFreshContextBanner && !freshContextFailure && (
            <ChatBanner
              type="info"
              message={
                <span>
                  Context estimate is at {tokenPct.toFixed(0)}% ({contextUsageText}).{" "}
                  {state.status.status === "compacting"
                    ? "The agent is summarizing its work, then continues with fresh context."
                    : agentRunning
                      ? "The chat will continue with fresh context automatically."
                      : "Your next message will start with fresh context automatically."}
                </span>
              }
            />
          )}
          {/* A move to another worker in progress: it runs to its end by itself (plan 7.4). */}
          <SessionTransferBanner transfer={state.pendingWorker} />
          {showResumeBanner && resumeBannerMessage && (
            <ChatBanner
              type={answersAgain ? "info" : "warning"}
              message={
                <>
                  {showCascadeResume && cascadePlan?.kind ? (
                    <span className="mr-1.5 inline-flex items-center rounded border border-amber-500/35 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                      {cascadeStopKindLabel(cascadePlan.kind)}
                    </span>
                  ) : null}
                  {statusText(resumeBannerMessage)}
                  {/* What Resume continues on, chosen here, or why it can't choose. */}
                  {resumeSelectors ? <span className="mt-1 block text-muted-foreground">{resumeSelectors}</span> : null}
                  {resumeKeepsTarget ? <span className="mt-0.5 block">{resumeKeepsTarget}</span> : null}
                  {resumeMoveNote ? <span className="mt-0.5 block font-medium">{resumeMoveNote}</span> : null}
                </>
              }
              action={{
                label: resumeLabel,
                onClick: () => handleResumeAction(),
                reactNode: (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {showCascadeResume && cascadePlan && sessionId ? (
                      // Resume asks whether the sessions stopped together with this chat continue too. Every model the account offers: Switch all offers those
                      // every session it switches may run on.
                      <CascadeResumeControl
                        sessionId={sessionId}
                        plan={cascadePlan}
                        refetch={refetchCascadePlan}
                        isFetching={isCascadeFetching}
                        modelProviders={allModelProviders}
                        defaultModelSelection={resumeShownSelection ?? selection ?? undefined}
                        disabled={isResumePending || resumeBlocked}
                        label={resumeLabel}
                        onResumeThis={showSingleResume ? () => handleResumeAction({ group: "this" }) : undefined}
                        resumeAll={(choices, override, outcome) => {
                          setIsResumePending(handleResume(undefined, choices.confirmPendingToolReplay === true, override ? { selection: override } : {}, choices, outcome));
                        }}
                      />
                    ) : null}
                    {showSingleResume && !showCascadeResume ? (
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        onClick={() => handleResumeAction()}
                        disabled={isResumePending || resumeBlocked}
                        title={resumeBlocked ? (modelNote ?? undefined) : undefined}
                        className="h-6 px-2 text-xs cursor-pointer"
                      >
                        {isResumePending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                        {resumeLabel}
                      </Button>
                    ) : null}
                  </div>
                ),
              }}
            />
          )}
          <AlertDialog open={!!toolReplayConfirmation} onOpenChange={open => { if (!open) setToolReplayConfirmation(null); }}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Retry interrupted actions?</AlertDialogTitle>
                <AlertDialogDescription>
                  The interrupted action may have partially completed before the agent stopped. Resuming can run it again
                  {toolReplayNames.length ? ` (${toolReplayNames.join(", ")})` : ""}.
                </AlertDialogDescription>
              </AlertDialogHeader>
              {/* The same model and worker as the resume banner's. */}
              {resumeSelectors || resumeKeepsTarget || resumeMoveNote ? (
                <div className="space-y-1 text-xs text-muted-foreground">
                  {resumeSelectors}
                  {resumeKeepsTarget ? <p>{resumeKeepsTarget}</p> : null}
                  {resumeMoveNote ? <p className="font-medium">{resumeMoveNote}</p> : null}
                </div>
              ) : null}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isResumePending}>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => requestResume(undefined, true)} disabled={isResumePending || resumeBlocked}>
                  {isResumePending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  Resume and retry
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <AlertDialog
            open={pendingWorkerLabel !== null}
            onOpenChange={(open) => {
              if (!open && !setChatSessionWorkerMutation.isPending) {
                setPendingWorkerLabel(null);
              }
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{chatSettled && !remediationChat ? `Move this chat to ${workerConfirmationLabel}?` : `Use ${workerConfirmationLabel} for the next message?`}</AlertDialogTitle>
                <AlertDialogDescription>
                  {pendingWorkerAheadCount > 0 ? (
                    <span className="mb-2 block font-medium text-amber-700 dark:text-amber-300">
                      This worker has {pendingWorkerAheadCount} local {pendingWorkerAheadCount === 1 ? "commit" : "commits"} ahead of origin
                      on this branch. {pendingWorkerAheadCount === 1 ? "It exists" : "They exist"} only on that worker until pushed to
                      origin.
                    </span>
                  ) : null}
                  {chatSettled
                    ? `${resumeFollowsComposerWorker ? "Your next message, or Resume," : "Your next message"} moves this chat to this worker before the agent continues: the workspace is synced there first${boundWorkerUsable ? "" : `, from what ${state.workerLabel} last published (changes it has not published stay on it)`}. Commands the agent started keep running on the worker they started on, where the agent can still read, answer and stop them while that worker is connected. A move that is refused sends nothing: your message stays here. A Git conflict pauses the transfer for remediation; the agent never continues on a different worker instead.`
                    : boundWorkerUsable
                      ? "The current run stays on its worker. When your next message is delivered, the workspace is synced before the agent continues on this worker. Commands the agent started keep running on the worker they started on, where the agent can still read, answer and stop them while that worker is connected. A Git conflict pauses the transfer for remediation; the message never runs on a different worker instead."
                      : `This chat waits for ${state.workerLabel}, which is disconnected, and moves to another worker only once it has stopped. Stop it, then send your message: it moves the chat to this worker first. Otherwise the chat continues on ${state.workerLabel} once it reconnects.`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={setChatSessionWorkerMutation.isPending}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={(event) => {
                    event.preventDefault();
                    confirmWorkerSelection();
                  }}
                  disabled={workerSelectorDisabled}
                  title={workerLockedReason ?? undefined}
                >
                  {setChatSessionWorkerMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  {chatSettled ? "Use this worker" : "Use for next message"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
        {/* 8px between the banners and the box. In a chat it is a margin, not padding, so it merges with the 8px that
            what docks above the composer leaves under itself (the prompt access banner, the open requests, the
            questions' banner; chat.tsx): every banner sits 8px above the box, never 16px. With nothing above, the margin
            stays inside the dock, as the padding did. New Chat and a launch
            keep the padding, which nothing outside them merges with. */}
        <div className={cn("space-y-3", newConversation ? "pt-2" : "mt-2")}>
          {/* What the next message does to the chat's worker; the resume banner says what Resume does.
              An opaque banner, so scrolled chat text doesn't show through it. */}
          {nextMessageMoveNote && (
            <p className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground" role="status">
              {nextMessageMoveNote}
            </p>
          )}
          {/* Queued Messages: each names the model it runs on, as the account's providers name it; its editor offers
              the models the conversation may run on. */}
          <QueuedMessages
            state={state}
            providers={allModelProviders}
            editQueuedMessage={editQueuedMessage}
            dequeueMessage={dequeueMessage}
            sendNowMessage={sendNowMessage}
            holdQueuedMessage={holdQueuedMessage}
            releaseQueuedMessage={releaseQueuedMessage}
            moveQueuedMessage={moveQueuedMessage}
            movingQueuedMessage={movingQueuedMessage}
            viewerId={team ? viewerId : undefined}
            editing={
              sessionId && saveDraft
                ? {
                    sessionId,
                    target,
                    sessionWorkerLabel: state.workerLabel,
                    workerFixed: isWorkspaceRemediationMode(state.fixedMode),
                    artifacts: availableArtifacts,
                    saveDraft,
                  }
                : undefined
            }
          />
          {/* The chat's drafts, saved by you or by an agent with otti, and in a team's own chat by any member: chips that
              open in the box's place. */}
          {broughtHere && draftInBox?.id !== broughtHere.id ? (
            <FirstMessageOnItsWay
              entry={broughtHere}
              over={state.drafts !== undefined && !broughtDraft?.arriving}
              onEdit={broughtDraft && draftActions && !draftInBox ? () => void editFirstMessage(broughtHere, broughtDraft) : undefined}
            />
          ) : null}
          {sessionId && draftActions ? (
            <DraftsBanner
              member={team ? viewerId : undefined}
              // The card stands for the message, but not for the draft that somebody made of it.
              drafts={broughtHere && !broughtHere.lacking && draftInBox?.id !== broughtHere.id ? drafts.filter((draft) => draft.id !== broughtHere.id) : drafts}
              openId={draftInBox?.id ?? null}
              disabled={composerBusy}
              onOpen={(draft) => void handleOpenDraft(draft)}
              sessionId={sessionId}
              sessionWorkerLabel={state.workerLabel}
              actions={draftActions}
            />
          ) : null}

          {/* A draft opened from its chip is the box until it is sent, saved or cancelled. Stop stays at hand, also
              while the agent recovers interrupted work. */}
          {draftInBox && sessionId && draftActions ? (
            <div className="space-y-1.5">
              <OpenDraft
                key={draftInBox.id}
                draft={draftInBox}
                current={draftInBoxNow}
                sessionId={sessionId}
                target={target ?? undefined}
                sessionWorkerLabel={state.workerLabel}
                workerFixed={isWorkspaceRemediationMode(state.fixedMode)}
                pace={deliverySelectable ? pace : null}
                artifacts={availableArtifacts}
                cliBinding={state.cliBinding}
                actions={draftActions}
                member={team ? viewerId : undefined}
                files={broughtHere?.id === draftInBox.id ? broughtFiles : undefined}
                onClose={(changed) => {
                  setDraftInBox(null);
                  releaseNewChatEntry(draftInBox.id, changed);
                }}
              />
              {state.status?.status === "stopping" || agentRunning || agentBlocked ? (
                <div className="flex items-center justify-end gap-2 px-1 text-xs text-muted-foreground">
                  {state.status?.status === "stopping" ? (
                    <Button disabled variant="destructive" size="sm" className="h-7 rounded-md px-3" aria-label="Stopping agent" title="Stopping agent...">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    </Button>
                  ) : (
                    // A subagent's Stop asks whether to stop the whole job or only this agent.
                    <StopAgentControl sessionId={sessionId} onStop={handleStop} readStopChoices={readStopChoices} />
                  )}
                </div>
              ) : null}
            </div>
          ) : (
          <Composer
            label="Message composer"
            collapsible
            busy={composerBusy}
            editorRef={editorRef}
            text={messageInput}
            onTextChange={setDraftValue}
            tooLong={tooLong}
            textLabel="Message"
            // Its draft is stored, so a reload may happen while it has focus.
            reloadSafe
            // Without a model too: the draft waits while the model chip's menu gets one.
            placeholder="Ask a question or describe a task..."
            onKeyDown={handleKeyDown}
            suppressMentions={promptRecall !== null}
            skills={skills}
            sessionId={sessionId ?? null}
            references={referenceActions}
            autoFocus={newConversation?.autoFocus === true}
            files={upload}
            onAddFiles={(files) => void handleAddFiles(files)}
            onRemovePending={handleRemoveFile}
            artifacts={availableArtifacts}
            model={{ providers: modelProviders, selection, onSelect: selectModel, disabled: composerBusy, note: modelNote }}
            worker={{
              workers,
              selectedLabel: workerSelection.label,
              onSelect: handleWorkerSelect,
              disabled: composerBusy || workerSelectorDisabled,
              lockedReason: workerLockedReason,
              // New Chat starts a chat on it; a choice in a chat moves the chat there.
              ...(newConversation ? {} : { movesFrom: state.workerLabel }),
              loading: workersQuery.isPending,
              shellBranch,
            }}
            // The chat's browser and its menu, also without a browser: it offers to connect one.
            browser={{
              sessionId: newConversation ? null : (sessionId ?? null),
              newChat: newConversation?.onBrowserChange ? { browserId: newConversation.browserId ?? null, onChange: newConversation.onBrowserChange } : null,
            }}
            // Context usage, and what the context is made of. New Chat and a launch show what the conversation
            // would start with.
            context={
              <ContextMeter
                sessionId={sessionId}
                inputTokens={inputTokens}
                estimated={tokenUsage?.estimated}
                contextWindow={contextWindow}
                stepId={state.contextStepId}
                resetId={state.contextResetId}
                draft={
                  newConversation && target?.type === "workspace"
                    ? // A workspace chat: no project or branch.
                      { place: null }
                    : newConversation && projectId && projectBranchName
                      ? { place: { projectId, branchName: newConversation.launch?.contextBranchName ?? projectBranchName } }
                      : undefined
                }
              />
            }
            // Send/Stop, with Save as draft and the delivery choice as parts of Send's split button; a grey Save draft
            // beside Stop alone.
            actions={
              <>
                {draftOffered && !sendShown ? (
                  <button
                    type="button"
                    onClick={() => void handleSaveDraft()}
                    disabled={!canSaveDraft}
                    className={cn(COMPOSER_ICON_ACTION_CLASS, COMPOSER_ICON_ACTION_SQUARE_CLASS)}
                    aria-label="Save as draft"
                    title={`Save as draft: ${saveDraftAction.description}`}
                  >
                    <FilePen aria-hidden className="size-3.5 shrink-0" />
                    <span className="@max-[480px]/composer:sr-only">Save draft</span>
                  </button>
                ) : null}
                {state.status?.status === "stopping" ? (
                  <Button disabled variant="destructive" size="sm" className="h-7 px-3 rounded-md" aria-label="Stopping agent" title="Stopping agent...">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  </Button>
                ) : !sendShown ? (
                  // Running, recovering interrupted work or waiting for Reconcile and resume, with nothing to send:
                  // Stop alone, which ends it. A subagent's Stop asks whether to stop the whole job or only this agent.
                  <StopAgentControl sessionId={newConversation ? undefined : sessionId} onStop={handleStop} readStopChoices={newConversation ? undefined : readStopChoices} />
                ) : agentRunning ? (
                  <>
                    {/* A chat that waits for its disconnected worker moves only once it
                        has stopped: Stop stays beside Send, so the message in the
                        input can go once the chat has stopped. */}
                    {!boundWorkerUsable && !isSending ? <StopAgentControl sessionId={newConversation ? undefined : sessionId} onStop={handleStop} readStopChoices={newConversation ? undefined : readStopChoices} /> : null}
                    {withSendSplit(
                      <Button
                        onClick={() => void handleSend()}
                        disabled={composerBusy || tooLong !== null || !hasConfiguredProvider}
                        size="sm"
                        className={cn("h-7 px-3 rounded-md cursor-pointer", sendSplitClass)}
                        aria-label={deliverySelectable ? `${deliveryInfo.label} message` : "Send"}
                        title={deliverySelectable ? `${deliveryInfo.label}: ${deliveryInfo.description}` : undefined}
                      >
                        {(isUploading || isSending) && !savingDraft ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                      </Button>,
                    )}
                  </>
                ) : (
                  <>
                    {/* A blocked chat takes a message only once it has stopped or
                        recovered: Stop stays beside Send. */}
                    {agentBlocked && !isSending ? <StopAgentControl sessionId={newConversation ? undefined : sessionId} onStop={handleStop} readStopChoices={newConversation ? undefined : readStopChoices} /> : null}
                    {/* Continuing a stopped chat can be a choice: Send asks it here. */}
                    {withSendSplit(
                      <ContinueChoicePopover
                        open={!!sendChoices}
                        onOpenChange={(open) => { if (!open) setSendChoices(null); }}
                        plan={sendChoices?.plan ?? null}
                        sessionId={sessionId ?? ""}
                        trigger="send"
                        confirmLabel="Send"
                        busy={isSending}
                        error={sendChoices?.error ?? null}
                        onConfirm={(choices) => void handleSend(choices)}
                      >
                        <Button
                          onClick={() => void handleSend()}
                          aria-label={newConversation?.launch?.sendLabel ?? "Send"}
                          aria-haspopup={continuePlan && continuePlanAsks(continuePlan) ? "dialog" : undefined}
                          disabled={!canSend}
                          size="sm"
                          className={cn("h-7 px-3 rounded-md cursor-pointer", sendSplitClass)}
                          title={firstMessageArriving ? "The first message is still being sent" : deliverySelectable ? `${deliveryInfo.label}: ${deliveryInfo.description}` : newConversation?.launch ? `${newConversation.launch.sendLabel} (Ctrl/⌘+Enter)` : undefined}
                        >
                          {(isUploading || isSending) && !savingDraft ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                          {/* A launch's label folds away in a narrow composer, such as a phone's: the button is then Send's icon, still named by its aria-label. */}
                          {newConversation?.launch ? <span className="@max-[480px]/composer:sr-only">{newConversation.launch.sendLabel}</span> : null}
                        </Button>
                      </ContinueChoicePopover>,
                    )}
                  </>
                )}
              </>
            }
          />
          )}
        </div>
      </div>
    </>
  );
});
PromptComposer.displayName = "PromptComposer";

/** No conversation exists yet: nothing is queued, running or recoverable. */
const emptyPromptState: PromptState = {
  status: { status: "idle" },
  resumeState: { resumable: false },
  workerLabel: null,
  queuedMessages: [],
  agentRunning: false,
};
const noop = () => {};
/** A conversation that doesn't exist yet has no queued message to hold. */
const noQueuedMessage = async (): Promise<never> => {
  throw new Error("This chat has no queued messages yet");
};

/**
 * The same composer before its conversation exists (New Chat, a launch).
 * Session-only controls stay inert; `composer.enqueue` hands the message to
 * New Chat's queue, which creates the conversation. Another draft owner is another composer: it opens with that
 * draft's text, files, model and context.
 */
export const NewConversationPrompt = forwardRef<ChatComposerHandle, { target: SessionTarget | null; composer: NewConversationComposer }>(function NewConversationPrompt(
  { target, composer },
  ref,
) {
  return (
    <Prompt
      ref={ref}
      key={`${composer.draftOwner.scopeKey}:${composer.draftOwner.sessionId}`}
      state={emptyPromptState}
      target={target}
      newConversation={composer}
      availableArtifacts={[]}
      headNode={undefined}
      agentRunning={false}
      isConnecting={false}
      error={null}
      connectionError={null}
      errorEventCount={0}
      freshContextFailure={null}
      dispatch={noop}
      editQueuedMessage={async () => undefined}
      dequeueMessage={noop}
      sendNowMessage={async () => undefined}
      holdQueuedMessage={noQueuedMessage}
      releaseQueuedMessage={async () => undefined}
      moveQueuedMessage={async () => undefined}
      handleStop={noop}
      handleResume={() => false}
      handleSendMessage={async () => {
        throw new Error("A new chat's message goes to New Chat's queue");
      }}
      onComposerChoiceChange={composer.onChoiceChange}
    />
  );
});
NewConversationPrompt.displayName = "NewConversationPrompt";
