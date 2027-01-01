/**
 * The chat transcript.
 *
 * Tool work folds by default without hiding anything: each run of tool work
 * is one line (level 1), opens into one row per tool call (level 2), and a
 * row opens into the call and its result (level 3). Messages, agent text,
 * questions, cards and MCP calls that involve the user (views, requests to
 * the user) always show. The server's outline of
 * the displayed path (`shared/chat-outline.ts`) says which items show and how
 * work folds, so folded work loads none of its items. `transcript-model.ts`
 * lays the rows out and `chat-transcript.tsx` draws them.
 */
import { AnswersPanel } from "@/bin-components/answers-panel";
import { AskedQuestionsCard, OpenQuestionsContext } from "@/app/chat/open-questions";
import { RequestMarkdown } from "@/app/chat/request-markdown";
import { useAccount } from "@/app/account-scope";
import { EnvInputPanel } from "@/app/chat/env-input-panel";
import { Link } from "@richie-router/react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { offersPlans } from "@/app/billing/plan-offers";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronLeft, ChevronRight, CirclePause, CornerUpLeft, Loader2 } from "lucide-react";
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { LiveEnd } from "./use-chat-auto-scroll";
import { depthInGap, readingFraction, rowTop, useChatHistoryVirtualizer, type RowPlaces } from "./use-chat-history-virtualizer";
import { PagePlace } from "./page-place";
import { ChatSearch, SearchSnippet, type ChatSearchSelection } from "./chat-search";
import { useChatSearchNavigation } from "./use-chat-search-navigation";
import { Streamdown } from "@/components/ui/streamdown";
import { WorkerFileOriginContext } from "@/components/ui/worker-file-link-context";
import { ChatLinksContext } from "@/components/ui/chat-links-context";
import { CHAT_LINKS } from "./chat-links";
import type { ResponseNode } from "../../../shared/conversation";
import type { StreamingState } from "../../../shared/chat-queue";
import type { AgentStatus } from "../../../shared/chat-session";
import type { WebResearchProgress } from "../../../shared/agent-tool-results";
import type { MessageGroup } from "./chat-state";
import {
  ChatExpansionLoader,
  ChatExpansionScope,
  TranscriptScope,
  isTranscriptOpen,
  onBeforeExpandAll,
  openItemDisclosures,
  setTranscriptOpen,
  useChatExpansion,
  useTranscriptDisclosureVersion,
} from "./chat-expansion-state";
import { ToolResults } from "./tool-results";
import { isToolRecord, toolEntries } from "./invalid-tool";
import { SubagentFinishedCard } from "./subagent-finished-card";
import { WorkspaceRemediationCard } from "./workspace-remediation-card";
import { RemediationChatLink } from "@/app/workspace-remediation";
import { remediationNeedText, type RemediationNeedingUser } from "../../../shared/workspace-remediation";
import { ModelFailureCard, ProviderUnavailableCard } from "./provider-unavailable-card";
import type { StreamingToolCall } from "./use-chat";
import { DEFAULT_CHAT_WINDOW_SIZE } from "../../../shared/chat-window";
import type { ChatOutline, ChatOutlineItem, ChatOutlineWork } from "../../../shared/chat-outline";
import { freshContextAfter, NO_REPLY_NOTE, outlineGapAt, outlineMark, outlineStepCallRoles } from "../../../shared/chat-outline";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "@/components/ui/toast";
import type { Message } from "../../../shared/chat-messages";
import { MissingMessageError } from "../../../shared/chat-session-client";
import { describeMessageOrigin, describeMessageWorkerMove, formatMessageAttribution, isHumanMessageOrigin, messageSentBy, sentByName, withoutWorkerNames, type MessageOrigin, type MessageSentBy } from "../../../shared/message-origin";
import { withSkillNames } from "../../../shared/skill-references";
import { AgentMessageRow } from "./agent-message-row";
import { PinnedMark } from "./chat-pins";
import { SessionMentionMarkdown, UserMessageContent } from "./user-message-content";
import { McpAppsProvider, type McpAppsToolState } from "./mcp-apps/context";
import { McpAppsLayer } from "./mcp-apps/layer";
import { mayRewind, ownerMessageLabel, readsRequestsOnly, RecordedWorkersContext, teammateMessageLabel, useChatAccess, useNamesWorkers, useRecordedWorkers } from "./chat-access";
import { autoMountToolCallId, isMcpCallName, mcpCallLabel } from "./mcp-apps/tool-names";
import {
  getAgentCompactionStatusLabel,
  getAgentModelStatusLabel,
  getAgentStartupStatusDisplay,
  isAgentStartupStatus,
  isPausedStatus,
  liveHeaderStatus,
  type AgentCompactionStatus as AgentCompactionStatusValue,
  type AgentModelStatus as AgentModelStatusValue,
  type AgentStartupStatus as AgentStartupStatusValue,
} from "./agent-start-status";
import type { SessionTarget } from "../../../shared/session-target";
import type { ContinueChoicePlan } from "../../../shared/session-choices";
import { sessionTargetScopeKey } from "../../../shared/session-target";
import { isToolCallVisible } from "./tool-call-display";
import { TransferCallsContext, transferCallsOf } from "./saved-file-preview";
import {
  buildTranscriptRows,
  currentTurnDepth,
  hasStepText,
  itemsInView,
  liveOpenKey,
  missingDepths,
  resolveTranscriptOutline,
  ROW_HEIGHT,
  rowDepth,
  rowDepths,
  segmentOpenKey,
  trailingWork,
  workRowContent,
  workRowKey,
  type TranscriptItem,
  type TranscriptItems,
  type TranscriptRow,
} from "./transcript-model";
import {
  CallRowView,
  LiveModelStatusContext,
  MessageActions,
  StepThinking,
  StreamingCallRows,
  StreamingLiveHeader,
  ThinkingRowView,
  TranscriptContext,
  TranscriptModelProvidersContext,
  TranscriptRowView,
  recordedWorkerLabels,
  useTranscript,
  useTranscriptModelProviders,
  type CallView,
  type TranscriptContextValue,
  type TranscriptResult,
} from "./chat-transcript";
import { pageCoverEdges } from "./page-covers";
import { transcriptTopInset, useTranscriptJump, type TranscriptJump } from "./use-transcript-jump";
import type { TranscriptLinkRequest } from "./transcript-link";
import { ChatRail, type RailMarks } from "./chat-rail";
import { useRailNavigation } from "./use-rail-navigation";
import { requestState, usePendingRequests, useReopenedRequest, type RevealOutcome } from "./pending-requests";
import { inDesktop } from "@/app/desktop/bridge";
import { userRequestAgentDismissal, type UserRequestAgentDismissal } from "../../../shared/user-requests";
import type { PromptTarget } from "./prompt-target";
import { cliDeletionRefusal, cliHeadMoveRefusal, type CliBinding } from "../../../shared/cli-binding";
import type { ChatDeletion } from "../../../shared/chat-deletion";
import { DeleteFromChatDialog, type TranscriptDeletion } from "./delete-from-chat";
import { agentWorkBefore, editCliBinding } from "./cli-availability";
import type { DismissMode } from "./dismiss-request-button";
import type { MessageAttachment } from "../../../shared/message-attachments";
import type { MessageEdit } from "./edited-message";
import { MessageEditor, type TeammateEditing } from "./message-editor";
import type { AvailableArtifact } from "./composer";

interface ChatUIProps {
  messageGroups: MessageGroup[];
  streamingText: string;
  streamingToolCalls: StreamingToolCall[];
  toolProgressByCallId?: Record<string, WebResearchProgress>;
  streaming: StreamingState | null;
  projectId?: string;
  sessionId?: string;
  branchName?: string;
  target?: SessionTarget;
  isConnecting: boolean;
  agentRunning: boolean;
  status: AgentStatus;
  handleSubmitEnvValues: (options: {
    /** The model and worker chosen in the panel; null: the scope's default model on the chat's worker. */
    target: PromptTarget | null;
    response: import("../../../shared/agent-tool-results").PendingEnvResponse;
    envVars?: Array<{ name: string; description: string }>;
    toolCallId: string;
    optimisticResponseId: string;
  }) => Promise<void>;
  containerRef?: React.RefObject<HTMLDivElement | null>;
  // Branch navigation
  headNode?: ResponseNode;
  /** The teammate who took the chat back to its head, which the transcript's marker there names. */
  headMovedBy?: MessageSentBy | null;
  /** Point the conversation at another recorded node. Transcript only; no files change. */
  onMoveConversationHead?: (nodeId: string) => void;
  /** Copy the branch ending at a node into a new session. */
  onForkConversation?: (nodeId: string) => void;
  /** Erase something of the chat for good, once the reader confirmed it. Rejects with why it wasn't. */
  onDeleteContent?: (deletion: ChatDeletion) => Promise<void>;
  /** Resend an edited user prompt from the original prompt's parent node, as the embedded composer left it. */
  onEditUserMessage?: (nodeId: string, edit: MessageEdit) => Promise<"sent" | "cancelled" | "failed">;
  /** What sending an edit of the message `nodeId` asks. */
  onLoadEditChoices?: (nodeId: string) => Promise<ContinueChoicePlan>;
  /**
   * Which agent of Your agents may run the conversation's next turn (shared/cli-binding.ts): the editors' model menus
   * offer what it allows, and a conversation an agent runs in its own session can't move its head (Continue from
   * here, Edit message). Absent: no restriction (a team member's read).
   */
  cliBinding?: CliBinding;
  branchActionPending?: boolean;
  /** The conversation's worker: what an edited message names when it names none. */
  sessionWorkerLabel?: string | null;
  /** A workspace remediation chat: its messages can't choose a worker. */
  workerFixed?: boolean;
  /** Who edits a message isn't the chat's owner: a teammate with prompt access (message-editor.tsx). The same from render to render. */
  teammate?: TeammateEditing;
  /** The conversation's artifacts folder: new uploads never replace its files, and the composers' Select artifact offers them. */
  artifacts?: readonly AvailableArtifact[];
  /**
   * The displayed path, of which only some items are loaded: the others load
   * with `onLoadHistoryRange` as their rows come near. Without it,
   * `messageGroups` are shown as they are (onboarding).
   */
  items?: TranscriptItems;
  /** The loaded items by id, as recorded. */
  responses?: Record<string, ResponseNode>;
  /** The server's outline of the displayed path. */
  outline?: ChatOutline;
  /** Leading path items on the head's branch. */
  pathActive?: number;
  /** The path is pinned through a selected branch alternative. */
  pathPinned?: boolean;
  /** Last item of the displayed path in a windowed history. */
  pathLeafId?: string | null;
  /** Load the path items at depths [from, to). */
  onLoadHistoryRange?: (from: number, to: number) => void;
  /** Load the section of the path that holds a depth, where the outline has a gap. */
  onLoadHistorySection?: (depth: number) => void;
  /** What reads the items in view; null once this is gone. */
  onWatchView?: (inView: (() => string[]) | null) => void;
  /** Load complete bodies of summarized items (an opened row). */
  onLoadItemBodies?: (ids: string[]) => void;
  /** Display the branch through a branch alternative in a windowed history. */
  onSelectBranch?: (itemId: string) => void;
  /** Keep the branch of a message in view while it is edited; null once no edit is open. */
  onKeepBranch?: (itemId: string | null) => void;
  onShowSearchResult?: (itemId: string, signal: AbortSignal) => Promise<boolean>;
  /** Stop following the live end: the reader navigates (search, the rail, opening something). */
  onSearchStart?: () => void;
  /** The page's end, which the reader may follow: the transcript keeps to it before each paint (`useChatAutoScroll`). */
  liveEnd?: LiveEnd;
  /** The item holding a tool call, for one that is not loaded (the transfer banner). */
  onFindToolCall?: (toolCallId: string) => Promise<string | null>;
  /** The item that shows a conversation node: a search match linked by its node (`?match=`). */
  onFindNode?: (nodeId: string) => Promise<string | null>;
  /** Receives the function that scrolls to a tool call's row and opens its segment, and says whether it could show the call. */
  onRevealReady?: (reveal: ((toolCallId: string, pulse?: boolean) => Promise<RevealOutcome>) | null) => void;
  /**
   * A link into the transcript to show (`?item=`, `?call=`, `?match=` in the chat's address, transcript-link.ts: the
   * session table's timeline opens what started a run, or a wait; the search page a match): its row brought to the top
   * with the rail's pulse, the work that folds it opened, the window around it loaded first where it isn't, once the
   * chat shows its history. A match is looked up as the item that shows its node first.
   */
  link?: TranscriptLinkRequest | null;
  /** Send a user-confirmed `ui/message` from an MCP App view as the user's next message, on the model and worker its confirmation shows. */
  onAppMessage?: (text: string, target: PromptTarget | null) => Promise<void>;
  /** Hide the turn dividers (onboarding). */
  showConversationDividers?: boolean;
}

/** Rows this far beyond the rendered rows load ahead of scrolling. */
const HISTORY_PREFETCH_ROWS = 10;
/** A section of the chat this many views away from the reader loads ahead of them. */
const SECTION_PREFETCH_VIEWS = 3;
const HISTORY_LOAD_THROTTLE_MS = 120;
/** How long a reveal waits for its call to show once the window around the call's item has loaded. */
const REVEAL_LOAD_MS = 5_000;

/** What a reveal shows: a tool call's row (the transfer banner, a request's Answer, a link), or an item's (a link). */
type RevealTarget = { kind: "call" | "item"; id: string };
/** What a reveal did; `gone`: the chat has no such call or item, which can have been deleted. */
type Revealed = RevealOutcome | "gone";
/** A reveal waiting for its item to load. `pulse`: its row pulses once shown, as the rail's marks do. */
type PendingReveal = { target: RevealTarget; pulse: boolean; resolve: (outcome: Revealed) => void; timer?: ReturnType<typeof setTimeout> };

/** Unmeasured row heights, by row type. A loaded item's work row is a line per part (and its thinking); a results item's is empty. */
function estimateRow(row: TranscriptRow | undefined, items: TranscriptItems): number {
  switch (row?.type) {
    case "item":
      return row.block.kind === "user" || row.block.kind === "answers" ? ROW_HEIGHT.user : ROW_HEIGHT.item;
    case "divider":
      return ROW_HEIGHT.divider;
    case "work": {
      const item = items.at(row.depth);
      if (!item) return ROW_HEIGHT.line;
      const content = workRowContent(item, row.block, row.itemBlock);
      return (content.parts.length + (content.thinking ? 1 : 0)) * ROW_HEIGHT.line;
    }
    case "segment":
    case "live":
    case "earlier":
    case "part":
      return ROW_HEIGHT.line;
    case "gap":
      return row.height;
    default:
      return 40;
  }
}

export function ChatUI(props: ChatUIProps) {
  if (!props.items) return <PlainChat {...props} />;
  return <WindowedChat {...props} items={props.items} />;
}

function WindowedChat({
  streamingText,
  streamingToolCalls,
  streaming,
  projectId,
  sessionId,
  branchName,
  target,
  handleSubmitEnvValues,
  isConnecting,
  agentRunning,
  status,
  containerRef,
  headNode,
  headMovedBy,
  onMoveConversationHead,
  onForkConversation,
  onDeleteContent,
  onEditUserMessage,
  onLoadEditChoices,
  cliBinding,
  branchActionPending = false,
  sessionWorkerLabel = null,
  workerFixed = false,
  teammate,
  artifacts,
  items,
  responses = {},
  outline,
  pathActive,
  pathPinned = false,
  pathLeafId,
  onLoadHistoryRange,
  onLoadHistorySection,
  onWatchView,
  onLoadItemBodies,
  onSelectBranch,
  onKeepBranch,
  onShowSearchResult,
  onSearchStart,
  liveEnd,
  onFindToolCall,
  onFindNode,
  onRevealReady,
  link,
  onAppMessage,
}: ChatUIProps & { items: TranscriptItems }) {
  const access = useChatAccess();
  const internalContainerRef = useRef<HTMLDivElement>(null);
  const resolvedContainerRef = containerRef ?? internalContainerRef;
  const historyStartRef = useRef<HTMLDivElement>(null);
  const [historyScrollMargin, setHistoryScrollMargin] = useState(0);
  // The message being edited, and its item as it was loaded when the edit started.
  const [editing, setEditing] = useState<{ id: string; item: TranscriptItem } | null>(null);
  const editingMessageId = editing?.id ?? null;
  // What was written in the edits that were neither sent nor cancelled, by message. An editor that leaves the screen (the
  // reader looks at another branch, or edits another message) starts from it when it is back.
  const unsentEdits = useRef(new Map<string, string>());
  const closeEditor = useCallback((nodeId: string) => {
    unsentEdits.current.delete(nodeId);
    setEditing((current) => (current?.id === nodeId ? null : current));
  }, []);
  const [searchSelection, setSearchSelection] = useState<ChatSearchSelection | null>(null);
  const [jump, setJump] = useState<TranscriptJump | null>(null);
  const scope = sessionId ?? "chat";
  // A conversation a CLI agent runs in its own session can't move its head: why, for the actions that would.
  const headMoveRefusal = cliHeadMoveRefusal(cliBinding, { forks: !access.readOnly });
  const rewinds = mayRewind(access);

  const active = pathActive ?? items.length;
  const headId = headNode?.id ?? null;
  const headDepth = headId ? (items.find(headId)?.depth ?? (!pathPinned && active > 0 ? active - 1 : -1)) : -1;
  const headOnPath = headDepth >= 0 && headDepth === active - 1;
  const resolvedOutline = useMemo(() => resolveTranscriptOutline(items, outline, { active, headOnPath }), [active, headOnPath, items, outline]);

  // An edit continues from the edited message's parent, a thread of its own (cli-availability.ts): its model menu
  // offers what that thread may run on, any agent while no agent worked before the message on the path.
  const editWorkBefore = useMemo(() => (editing ? agentWorkBefore(items, resolvedOutline, editing.item.depth) : false), [editing, items, resolvedOutline]);
  const cliBindingKey = cliBinding ? JSON.stringify(cliBinding) : null;
  const editBinding = useMemo(
    () => editCliBinding(cliBindingKey ? (JSON.parse(cliBindingKey) as CliBinding) : undefined, editWorkBefore),
    [cliBindingKey, editWorkBefore],
  );

  // The embedded composer sends the edit; it stays open until the edit is accepted.
  const editor = useMemo(
    (): MessageEditing | null =>
      onEditUserMessage && sessionId && rewinds
        ? {
            sessionId,
            target,
            sessionWorkerLabel,
            workerFixed,
            artifacts,
            cliBinding: editBinding,
            teammate,
            send: async (nodeId: string, edit: MessageEdit) => {
              const outcome = await onEditUserMessage(nodeId, edit);
              if (outcome === "cancelled") return false;
              if (outcome === "failed") throw new Error("The edited message was not sent. Try again.");
              closeEditor(nodeId);
              liveEnd?.followOnceInSight();
              return true;
            },
            unsent: unsentEdits.current,
            // A turn owns the head it started from: the edit stays open, and waits for its end.
            sendOff: agentRunning || branchActionPending ? "You can send it once the agent is done." : null,
            ...(onLoadEditChoices ? { loadSendChoices: onLoadEditChoices } : {}),
          }
        : null,
    [agentRunning, artifacts, branchActionPending, closeEditor, editBinding, liveEnd, onEditUserMessage, onLoadEditChoices, rewinds, sessionId, sessionWorkerLabel, target, teammate, workerFixed],
  );

  // Every recorded result on the path, for the rows of their calls, and the
  // MCP calls' inputs, which name their server and tool.
  const { results, allToolResults, allToolErrors, mcpCalls } = useMemo(() => {
    const byCall = new Map<string, TranscriptResult[]>();
    const outputs: Record<string, import("../../../shared/agent-tool-results").ToolResult> = {};
    const errors: Record<string, string> = {};
    const mcpInputs = new Map<string, unknown>();
    for (const item of items.loaded) {
      const node = item.node;
      if (node.type === "assistant_message") {
        for (const call of toolEntries(node.toolCalls)) if (isToolRecord(call) && typeof call.id === "string" && isMcpCallName(call.name)) mcpInputs.set(call.id, call.input);
      }
      if (node.type !== "tool_result") continue;
      for (const entry of toolEntries(node.toolResults)) {
        if (!isToolRecord(entry) || typeof entry.toolCallId !== "string") continue;
        const list = byCall.get(entry.toolCallId) ?? [];
        list.push({ depth: item.depth, itemId: item.id, entry, node });
        byCall.set(entry.toolCallId, list);
        // A later result of an MCP call (continued after the user answered its server's request) replaces the earlier one.
        const replaces = mcpInputs.has(entry.toolCallId);
        if (typeof entry.toolError === "string") {
          errors[entry.toolCallId] = entry.toolError;
          if (replaces) delete outputs[entry.toolCallId];
        }
        if (entry.result) {
          outputs[entry.toolCallId] = entry.result;
          if (replaces && typeof entry.toolError !== "string") delete errors[entry.toolCallId];
        }
      }
    }
    return { results: byCall, allToolResults: outputs, allToolErrors: errors, mcpCalls: mcpInputs };
  }, [items]);
  // The calls that started transfers, for their polls' and notices' files (an upload's are in its call).
  const transferCalls = useMemo(() => transferCallsOf(items.loaded.map((item) => item.node)), [items]);
  // The workers the loaded records name (one array for the same items).
  const recordedWorkers = recordedWorkerLabels(items);
  const hasMcpToolCalls = mcpCalls.size > 0;
  const mcpToolStates = useMemo(() => {
    const states: Record<string, McpAppsToolState> = {};
    for (const id of Object.keys(allToolResults)) states[id] = { state: "completed" };
    for (const [id, error] of Object.entries(allToolErrors)) states[id] = { state: "error", error };
    return states;
  }, [allToolErrors, allToolResults]);
  const mcpAutoMount = useMemo(() => {
    if (!hasMcpToolCalls) return null;
    const toolCallId = autoMountToolCallId(items, allToolResults, allToolErrors, agentRunning);
    if (!toolCallId) return null;
    const output: unknown = allToolResults[toolCallId];
    return { toolCallId, label: mcpCallLabel(mcpCalls.get(toolCallId), output), output };
  }, [agentRunning, allToolErrors, allToolResults, hasMcpToolCalls, items, mcpCalls]);

  const visibleStreamingToolCalls = useMemo(
    () => toolEntries(streamingToolCalls).filter((toolCall) => isToolCallVisible(toolCall, "streaming")),
    [streamingToolCalls],
  );

  // The rows, for the disclosures that are open. They depend on whether the agent writes, not on what: the text it
  // writes shows below them, and they keep still while it comes in.
  const writes = !!streamingText;
  const paused = isPausedStatus(status);
  const disclosureVersion = useTranscriptDisclosureVersion();
  const layout = useMemo(
    () =>
      buildTranscriptRows({
        items,
        outline: resolvedOutline,
        active,
        headDepth: headOnPath ? headDepth : -1,
        running: agentRunning,
        paused,
        streamingText: writes,
        streamingCalls: visibleStreamingToolCalls.length,
        isOpen: (key) => isTranscriptOpen(`${scope}:${key}`),
      }),
    // The disclosure version re-reads the open state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, resolvedOutline, active, headDepth, headOnPath, agentRunning, paused, writes, visibleStreamingToolCalls.length, scope, disclosureVersion],
  );
  const rows = layout.rows;

  // The current turn starts at the user's last message or answers; calls below it run while the agent works.
  const turnDepth = useMemo(() => currentTurnDepth(resolvedOutline), [resolvedOutline]);
  // The names of the models the turn dividers show.
  const modelProviders = useTranscriptModelProviders(projectId, branchName);

  const historyKeys = useMemo(() => rows.map((row) => row.key), [rows]);
  // Where the rows are on the path, for the reader's place as sections of a long chat load.
  const places = useMemo(
    (): RowPlaces => ({
      gaps: rows.flatMap((row) => (row.type === "gap" ? [row.key] : [])).join(" "),
      depthsOf: (index) => (rows[index] ? rowDepths(rows[index]) : null),
      shows: (index) => {
        const row = rows[index];
        const id = row?.type === "work" ? items.at(row.depth)?.id : undefined;
        // An item can have calls in two folds.
        return row?.type === "work" && id !== undefined ? `${id}:${row.depth === row.block.first.depth ? row.block.first.index : 0}` : null;
      },
    }),
    [items, rows],
  );
  const estimate = useCallback((index: number) => estimateRow(rows[index], items), [items, rows]);
  // The item an item row shows: the loaded one. While the edited message isn't loaded (a search or a link loaded
  // another part of the conversation in its place), its row shows it as the edit started, so the editor stays as it is.
  const itemOfRow = useCallback(
    (row: { depth: number; id: string }) => items.at(row.depth) ?? (editing?.id === row.id ? editing.item : undefined),
    [editing, items],
  );
  // Rows showing a placeholder for an item that is not loaded yet.
  const isPlaceholder = useCallback((index: number) => {
    const row = rows[index];
    if (row?.type === "item") return !itemOfRow(row);
    return row?.type === "work" && !items.at(row.depth);
  }, [itemOfRow, items, rows]);
  // The edited message's row stays rendered while the reader scrolls away from it: unmounted, its editor would start
  // over from the message's text, files and model.
  const editedRow = editingMessageId === null ? undefined : layout.rowOfItem.get(editingMessageId);
  const keepRow = editedRow === undefined ? null : (rows[editedRow]?.key ?? null);
  // Its branch stays on screen too, whoever else sends a message or an edit meanwhile.
  const openEdit = editor && editedRow !== undefined ? editingMessageId : null;
  useEffect(() => {
    if (!openEdit) return;
    onKeepBranch?.(openEdit);
    return () => onKeepBranch?.(null);
  }, [onKeepBranch, openEdit]);
  // Before the rows are laid out: whoever wrote there follows as soon as their message has taken the later ones' place.
  const leavesBehind = headOnPath && active < items.length;
  useLayoutEffect(() => {
    if (liveEnd) liveEnd.leavesBehind = leavesBehind;
  }, [leavesBehind, liveEnd]);
  const transcriptRows = useChatHistoryVirtualizer(historyKeys, historyScrollMargin, estimate, isPlaceholder, keepRow, liveEnd, places);
  const { virtualizer: historyVirtualizer, view: historyView, height: historyHeight, holdPlace } = transcriptRows;
  const virtualItems = historyVirtualizer.getVirtualItems();
  // The rows rendered for the view; the edited message's row is rendered wherever the view is.
  const firstVirtualIndex = historyView?.first ?? -1;
  const lastVirtualIndex = historyView?.last ?? -1;
  // A match is a visible item's row, or the row of an item in open tool work.
  const searchRowIndex = useMemo(() => {
    if (!searchSelection) return -1;
    const itemRow = layout.rowOfItem.get(searchSelection.id);
    if (itemRow !== undefined) return itemRow;
    const depth = items.find(searchSelection.id)?.depth;
    return depth === undefined ? -1 : rows.findIndex((row) => (row.type === "work" || row.type === "part") && row.depth === depth);
  }, [items, layout, rows, searchSelection]);
  useChatSearchNavigation(searchSelection, searchRowIndex, transcriptRows, resolvedContainerRef);
  // A match inside folded work opens the segments that cover it (and the live segment's earlier rows).
  useEffect(() => {
    if (!searchSelection || layout.rowOfItem.has(searchSelection.id)) return;
    const depth = items.find(searchSelection.id)?.depth;
    if (depth === undefined) return;
    const trailing = trailingWork(resolvedOutline);
    for (const block of resolvedOutline.blocks) {
      if (block.type !== "work" || depth < block.from || depth > block.to) continue;
      if (!block.pin) setTranscriptOpen(`${scope}:${segmentOpenKey(block)}`, true);
      const live = trailing.includes(block) ? liveOpenKey(trailing) : null;
      if (live) setTranscriptOpen(`${scope}:${live}`, true);
    }
    // Only a new search navigation opens anything.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchSelection?.navigation, searchSelection?.id]);
  useTranscriptJump(jump, historyKeys, transcriptRows, resolvedContainerRef, onSearchStart);

  // The chat can change elsewhere so that all rows are asked for anew: those in view come with the answer.
  const inView = useRef<() => string[]>(() => []);
  inView.current = () => {
    const [top, bottom] = [window.scrollY, window.scrollY + window.innerHeight];
    return itemsInView(virtualItems.flatMap(({ index, start, end }) => (rows[index] && end > top && start < bottom ? [rows[index]] : [])), items);
  };
  useEffect(() => {
    onWatchView?.(() => inView.current());
    return () => onWatchView?.(null);
  }, [onWatchView]);

  // Load the items of rows near the rendered ones, and the results
  // their calls show. Folded segments need none. Loads are throttled and read
  // the latest range when they run: a fling passes rows it need not load.
  // A section of a long chat loads as the reader comes near it: its end or its
  // start, which they reach first, or where they are in it (the scroll bar, Home)
  // once they are there: what they pass on the way loads nothing.
  const scheduledLoad = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduledTop = useRef(0);
  const scheduleLoad = useCallback(() => {
    if (scheduledLoad.current !== null) return;
    scheduledTop.current = window.scrollY;
    scheduledLoad.current = setTimeout(() => {
      scheduledLoad.current = null;
      loadVisibleRanges.current();
    }, HISTORY_LOAD_THROTTLE_MS);
  }, []);
  const loadVisibleRanges = useRef(() => {});
  loadVisibleRanges.current = () => {
    if (!onLoadHistoryRange || firstVirtualIndex < 0) return;
    const top = window.scrollY;
    const bottom = top + window.innerHeight;
    let near = SECTION_PREFETCH_VIEWS * window.innerHeight;
    let section = -1;
    let within = false;
    rows.forEach((row, index) => {
      const place = row.type === "gap" ? historyVirtualizer.measurementsCache[index] : undefined;
      if (row.type !== "gap" || !place) return;
      const distance = Math.max(0, top - place.end, place.start - bottom);
      if (distance >= near) return;
      near = distance;
      const { from: first, to: last } = row.block;
      within = place.start < top && place.end > bottom;
      section = within ? depthInGap(first, last, readingFraction(place)) : place.end <= bottom ? Math.max(first, last - DEFAULT_CHAT_WINDOW_SIZE + 1) : first;
    });
    if (within && Math.abs(top - scheduledTop.current) > window.innerHeight) scheduleLoad();
    else if (section >= 0) onLoadHistorySection?.(section);
    const from = Math.max(0, firstVirtualIndex - HISTORY_PREFETCH_ROWS);
    const to = Math.min(rows.length - 1, lastVirtualIndex + HISTORY_PREFETCH_ROWS);
    const depths = [...missingDepths(rows.slice(from, to + 1), items)].sort((a, b) => a - b);
    let start = -1;
    let previous = -1;
    for (const depth of [...depths, Infinity]) {
      if (start >= 0 && (depth !== previous + 1 || depth - start >= DEFAULT_CHAT_WINDOW_SIZE)) {
        onLoadHistoryRange(start, previous + 1);
        start = -1;
      }
      if (depth === Infinity) break;
      if (start < 0) start = depth;
      previous = depth;
    }
  };
  useEffect(() => {
    if (onLoadHistoryRange && firstVirtualIndex >= 0) scheduleLoad();
  }, [firstVirtualIndex, lastVirtualIndex, rows, onLoadHistoryRange, scheduleLoad]);
  // A reader who scrolls within a section that isn't loaded has the same rows in view all along.
  const inGap = firstVirtualIndex >= 0 && rows.slice(firstVirtualIndex, lastVirtualIndex + 1).some((row) => row.type === "gap");
  useEffect(() => {
    if (!inGap) return;
    window.addEventListener("scroll", scheduleLoad, { passive: true });
    return () => window.removeEventListener("scroll", scheduleLoad);
  }, [inGap, scheduleLoad]);
  useEffect(
    () => () => {
      if (scheduledLoad.current !== null) clearTimeout(scheduledLoad.current);
      scheduledLoad.current = null;
    },
    [],
  );

  useLayoutEffect(() => {
    const historyStart = historyStartRef.current;
    if (!historyStart) return;
    const updateScrollMargin = () => {
      const nextMargin = historyStart.getBoundingClientRect().top + window.scrollY;
      setHistoryScrollMargin((current) => (Math.abs(current - nextMargin) < 1 ? current : nextMargin));
    };
    updateScrollMargin();
    // Search is absent while closed and occupies space while open. Its result
    // list can grow without a window resize, changing the transcript's origin.
    // Banners above the chat come and go (the maintenance notice, which the
    // reader dismisses): they move the transcript without resizing it,
    // and change the page's height instead.
    const observer = new ResizeObserver(updateScrollMargin);
    if (resolvedContainerRef.current) observer.observe(resolvedContainerRef.current);
    observer.observe(document.body);
    window.addEventListener("resize", updateScrollMargin);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateScrollMargin);
    };
  }, [resolvedContainerRef]);

  // "Expand all tool work" opens and closes folds above and below what its reader is at: of the messages in view, the one
  // that shows most stays where it is; among tool work alone, a row of that. Who follows the chat's end stays there.
  const holdReading = useRef(() => {});
  holdReading.current = () => {
    if (liveEnd?.isShown()) return;
    const container = resolvedContainerRef.current;
    // What the header and the message box leave free.
    const covered = container ? pageCoverEdges(container, container.getBoundingClientRect()).bottom : Infinity;
    const [top, bottom] = [window.scrollY + transcriptTopInset(container), window.scrollY + Math.min(window.innerHeight, covered)];
    const shown = virtualItems.flatMap(({ index, start, end }) => (rows[index] && end > top && start < bottom ? [{ row: rows[index], height: Math.min(end, bottom) - Math.max(start, top) }] : []));
    const messages = shown.filter(({ row }) => row.type === "item");
    const [first, ...others] = messages.length ? messages : shown;
    if (first) holdPlace(others.reduce((most, next) => (next.height > most.height ? next : most), first).row.key);
  };
  useEffect(() => onBeforeExpandAll(() => holdReading.current()), []);

  // Opening or closing something keeps the clicked line where it is: stop
  // following the live end, and hold the line while the rows it shows load
  // and push down what is below. "Show N earlier" is replaced by the rows it
  // shows: the header above it stays.
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const toggle = useCallback(
    (key: string, open: boolean) => {
      onSearchStart?.();
      const current = rowsRef.current;
      const index = current.findIndex((row) => "openKey" in row && row.openKey === key);
      const held = current[index]?.type === "earlier" ? current[index - 1] : current[index];
      if (held) holdPlace(held.key);
      setTranscriptOpen(`${scope}:${key}`, open);
    },
    [holdPlace, onSearchStart, scope],
  );

  // Jump to a tool call's row (the transfer banner), or to the item that shows
  // it (a question, an environment request or an MCP call that involves the
  // user): open the segment that folds it, loading the window
  // around its item when it is not loaded. A request's item pulses, so the
  // reader sees which form Answer means also when it is in view already. The
  // outcome says whether the call could be shown: not when the
  // conversation has no such call, loading it failed, it is not shown within
  // REVEAL_LOAD_MS of loading, or its item shows no form for the request.
  // A link (`link`) shows a call, or an item: its row, or the work row that
  // shows it in the segment that folds it, with the rail's pulse.
  const pendingReveal = useRef<PendingReveal | null>(null);
  const openRequests = usePendingRequests().open;
  /** Opens what folds a work block (its segment, or the live segment's earlier rows) and brings the row of the item at
   * `depth` in it to the top. */
  const showWorkRow = useCallback(
    (block: ChatOutlineWork, depth: number, pulse: boolean) => {
      if (!block.pin) setTranscriptOpen(`${scope}:${segmentOpenKey(block)}`, true);
      const trailing = trailingWork(resolvedOutline);
      const live = trailing.includes(block) ? liveOpenKey(trailing) : null;
      if (live) setTranscriptOpen(`${scope}:${live}`, true);
      onSearchStart?.();
      setJump({ key: workRowKey(block, depth), navigation: Date.now(), ...(pulse ? { pulse } : {}) });
    },
    [onSearchStart, resolvedOutline, scope],
  );
  const revealItemLoaded = useCallback(
    (itemId: string, pulse: boolean): RevealOutcome | "not_loaded" => {
      // A row of its own (a message, an answer, agent text, a card), loaded or not.
      const row = layout.rowOfItem.get(itemId);
      if (row !== undefined && rows[row]) {
        onSearchStart?.();
        setJump({ key: rows[row]!.key, navigation: Date.now(), ...(pulse ? { pulse } : {}) });
        return "shown";
      }
      // Else it shows in tool work (a step's calls, a notice): an item of the path whose ID is known. One in a section
      // that isn't loaded has no row yet.
      const depth = items.find(itemId)?.depth;
      if (depth === undefined || outlineGapAt(resolvedOutline, depth)) return "not_loaded";
      const block = resolvedOutline.blocks.find(
        (candidate): candidate is ChatOutlineWork => candidate.type === "work" && candidate.first.depth <= depth && depth <= candidate.last.depth,
      );
      // On the path without a row: a result that shows with its call.
      if (!block) return "unavailable";
      showWorkRow(block, depth, pulse);
      return "shown";
    },
    [items, layout, onSearchStart, resolvedOutline, rows, showWorkRow],
  );
  const revealLoaded = useCallback(
    (target: RevealTarget, pulse: boolean): RevealOutcome | "not_loaded" => {
      if (target.kind === "item") return revealItemLoaded(target.id, pulse);
      const toolCallId = target.id;
      for (const item of items.loaded) {
        const node = item.node;
        if (node.type !== "assistant_message") continue;
        const calls = toolEntries(node.toolCalls);
        const index = calls.findIndex((call) => isToolRecord(call) && call.id === toolCallId);
        if (index < 0) continue;
        const itemBlock = resolvedOutline.blocks.find((candidate): candidate is ChatOutlineItem => candidate.type === "item" && candidate.depth === item.depth);
        const role = outlineStepCallRoles(calls, itemBlock)[index];
        if (role !== "work") {
          // A call that shows with its item (a question, a form, an app): jump
          // to the item's row, also when its batch has work around it.
          const row = layout.rowOfItem.get(item.id);
          if (row === undefined || !rows[row]) continue;
          // An MCP server's request is answered in its call's row, which starts folded. The desktop app shows a note there
          // instead of the card.
          const mcpRequest = openRequests?.get(toolCallId)?.kind === "mcp_elicitation";
          if (mcpRequest) setTranscriptOpen(`${scope}:row:${item.id}:${index}`, true);
          onSearchStart?.();
          setJump({ key: rows[row]!.key, navigation: Date.now(), pulse: true, ...(mcpRequest && !inDesktop ? { answer: toolCallId } : {}) });
          // A question or an environment request shows its form with its item: without one, nothing answers it here.
          const request = role === "question" || role === "form";
          const form = item.group?.messages.some((message) => (message.type === "questions" || message.type === "env_input") && message.toolCallId === toolCallId);
          return !request || form ? "shown" : "unavailable";
        }
        const block = resolvedOutline.blocks.find(
          (candidate): candidate is ChatOutlineWork =>
            candidate.type === "work" &&
            (candidate.first.depth < item.depth || (candidate.first.depth === item.depth && candidate.first.index <= index)) &&
            (candidate.last.depth > item.depth || (candidate.last.depth === item.depth && candidate.last.index >= index)),
        );
        if (!block) continue;
        // Open what folds the call (its segment, or the live segment's earlier rows) and the call's row.
        setTranscriptOpen(`${scope}:row:${item.id}:${index}`, true);
        showWorkRow(block, item.depth, pulse);
        return "shown";
      }
      return "not_loaded";
    },
    [items, layout, onSearchStart, openRequests, resolvedOutline, revealItemLoaded, rows, scope, showWorkRow],
  );
  const settleReveal = useCallback((reveal: PendingReveal, outcome: Revealed) => {
    if (pendingReveal.current !== reveal) return;
    pendingReveal.current = null;
    clearTimeout(reveal.timer);
    reveal.resolve(outcome);
  }, []);
  const reveal = useCallback(
    (target: RevealTarget, pulse = false): Promise<Revealed> => {
      // A newer reveal replaces one still loading.
      if (pendingReveal.current) settleReveal(pendingReveal.current, "superseded");
      const loaded = revealLoaded(target, pulse);
      if (loaded !== "not_loaded") return Promise.resolve(loaded);
      if ((target.kind === "call" && !onFindToolCall) || !onShowSearchResult) return Promise.resolve("unavailable");
      return new Promise<Revealed>((resolve) => {
        const pending: PendingReveal = { target, pulse, resolve };
        pendingReveal.current = pending;
        void (async () => {
          const itemId = target.kind === "item" ? target.id : await onFindToolCall!(target.id);
          if (pendingReveal.current !== pending) return;
          if (!itemId) return settleReveal(pending, "gone");
          await onShowSearchResult(itemId, new AbortController().signal);
          // The loaded items render, and the effect below shows the call, by then.
          if (pendingReveal.current === pending) pending.timer = setTimeout(() => settleReveal(pending, "unavailable"), REVEAL_LOAD_MS);
        })().catch((error) => settleReveal(pending, error instanceof MissingMessageError ? "gone" : "unavailable"));
      });
    },
    [onFindToolCall, onShowSearchResult, revealLoaded, settleReveal],
  );
  useEffect(() => {
    const pending = pendingReveal.current;
    if (!pending) return;
    const outcome = revealLoaded(pending.target, pending.pulse);
    if (outcome !== "not_loaded") settleReveal(pending, outcome);
  }, [revealLoaded, settleReveal]);
  useEffect(() => () => {
    if (pendingReveal.current) settleReveal(pendingReveal.current, "superseded");
  }, [settleReveal]);
  useEffect(() => {
    if (!onRevealReady) return;
    onRevealReady(async (toolCallId, pulse = false) => {
      const outcome = await reveal({ kind: "call", id: toolCallId }, pulse);
      return outcome === "gone" ? "unavailable" : outcome;
    });
    return () => onRevealReady(null);
  }, [onRevealReady, reveal]);
  // A link shows what it names once the history is there (the path's outline, or its rows): each link once. A match
  // (a search's, by its node) is the item that shows its node, looked up first. An item's own words show unfolded: a
  // peer agent's message opened, a long message's start expanded. One that was deleted since says so.
  const revealRef = useRef(reveal);
  revealRef.current = reveal;
  const findNodeRef = useRef(onFindNode);
  findNodeRef.current = onFindNode;
  const historyShown = !!outline || items.length > 0;
  useEffect(() => {
    if (!link || !historyShown) return;
    const gone = (what: string) => toast.info(`This ${what} is no longer in the chat`);
    const show = async (target: RevealTarget) => {
      if ((await revealRef.current(target, true)) === "gone") gone(target.kind === "call" ? "tool call" : "message");
    };
    if (link.kind === "call") {
      void show({ kind: "call", id: link.id });
      return;
    }
    const showItem = (itemId: string) => {
      openItemDisclosures(itemId);
      void show({ kind: "item", id: itemId });
    };
    if (link.kind === "item") {
      showItem(link.id);
      return;
    }
    let current = true;
    void findNodeRef.current?.(link.id)
      .then((itemId) => {
        if (!current) return;
        if (itemId) showItem(itemId);
        else gone("message");
      })
      .catch(() => {});
    return () => {
      current = false;
    };
    // Only a new link shows anything.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link?.navigation, historyShown]);

  // The rail's marks and Alt+arrow keys: the user's messages, final answers and questions.
  // They are numbered through the sections that are not loaded, whose outline gaps say how many they have.
  const marks = useMemo((): RailMarks => {
    const loaded: RailMarks["loaded"] = [];
    const gaps: RailMarks["gaps"] = [];
    let at = 0;
    rows.forEach((row, index) => {
      if (row.type === "gap") {
        const { from, to, start, end } = row.block;
        if (end.mark > start.mark) gaps.push({ index, at: start.mark, count: end.mark - start.mark, from, to });
        at = end.mark;
      }
      const kind = row.type === "item" ? outlineMark(row.block.kind) : null;
      if (row.type === "item" && kind) loaded.push({ index, at: at++, key: row.key, id: row.id, kind, time: row.block.time, sender: row.block.sender, origin: row.block.origin });
    });
    return { count: at, loaded, gaps };
  }, [rows]);
  const { jumpToMark, loadMark, selectedKey } = useRailNavigation(marks, historyVirtualizer, resolvedContainerRef, setJump, onSearchStart, onLoadHistorySection);

  // What the reader is asked whether to delete. A CLI agent's own session keeps what would go, so nothing goes there.
  const [deletion, setDeletion] = useState<TranscriptDeletion | null>(null);
  const deletes = rewinds && !!onDeleteContent && !cliDeletionRefusal(cliBinding);

  const readOnly = access.readOnly;
  const visibleBranchTipNodeId = pathLeafId ?? undefined;
  const renderItem = useCallback(
    (row: Extract<TranscriptRow, { type: "item" }>) => {
      const item = itemOfRow(row);
      return (
        <VisibleItem
          row={row}
          item={item}
          editingId={editingMessageId}
          editor={editor}
          onEditStart={editor && item ? (nodeId) => setEditing({ id: nodeId, item }) : undefined}
          onEditCancel={closeEditor}
          onContinueFromBranch={onMoveConversationHead && visibleBranchTipNodeId && rewinds ? () => onMoveConversationHead(visibleBranchTipNodeId) : undefined}
          agentRunning={agentRunning}
          branchActionPending={branchActionPending}
          projectId={projectId}
          branchName={branchName}
          sessionId={sessionId}
          target={target}
          handleSubmitEnvValues={handleSubmitEnvValues}
          onSelectBranch={onSelectBranch}
          onLoadItemBodies={onLoadItemBodies}
        />
      );
    },
    [
      agentRunning,
      branchActionPending,
      branchName,
      closeEditor,
      editingMessageId,
      editor,
      handleSubmitEnvValues,
      itemOfRow,
      onLoadItemBodies,
      onMoveConversationHead,
      onSelectBranch,
      projectId,
      rewinds,
      sessionId,
      target,
      visibleBranchTipNodeId,
    ],
  );

  const context = useMemo(
    (): TranscriptContextValue => ({
      items,
      results,
      active,
      headOnPath,
      headId,
      headMovedBy,
      turnDepth,
      agentRunning,
      branchActionPending,
      onMoveHead: rewinds ? onMoveConversationHead : undefined,
      onFork: readOnly ? undefined : onForkConversation,
      onDelete: deletes ? setDeletion : undefined,
      headMoveRefusal,
      onSelectBranch,
      onLoadBodies: onLoadItemBodies,
      renderItem,
      projectId,
      branchName,
      sessionId,
    }),
    [active, agentRunning, branchActionPending, branchName, deletes, headId, headMovedBy, headMoveRefusal, headOnPath, items, onForkConversation, onLoadItemBodies, onMoveConversationHead, onSelectBranch, projectId, readOnly, renderItem, results, rewinds, sessionId, turnDepth],
  );

  const streamingStart = (status as { startedAt?: string }).startedAt;
  const [streamingSince] = useState(() => new Date().toISOString());
  // What the model streams shows its progress. Until it streams something
  // shown, the model request's status does: in the live segment's
  // header while the agent works through tool calls, else on its own line
  // below the transcript.
  const streamed = !!streaming?.thinking || !!streamingText || visibleStreamingToolCalls.length > 0;
  const liveModelStatus = layout.live && !streamed ? liveHeaderStatus(status) : null;
  // The agent works on the head's branch: a view of another one shows nothing of it.
  const showsHead = !pathPinned || active >= items.length;

  return (
    <McpAppsProvider
      // A team member never interacts with MCP Apps: no views, no server requests.
      sessionId={readOnly ? "" : (sessionId ?? "")}
      active={hasMcpToolCalls && sessionId !== undefined && !readOnly}
      autoMount={mcpAutoMount}
      toolStates={mcpToolStates}
      sendAppMessage={onAppMessage}
      agentRunning={agentRunning}
    >
      <TranscriptScope scope={scope}>
        {/* Links to the owner's browser tabs and computers; read-only, they do nothing. */}
        <ChatLinksContext.Provider value={CHAT_LINKS}>
        <TranscriptContext.Provider value={context}>
          {/* The workers its records name, for the rows that show the platform's text (`withoutWorkerNames`). */}
          <RecordedWorkersContext.Provider value={recordedWorkers}>
          <TransferCallsContext.Provider value={transferCalls}>
          <LiveModelStatusContext.Provider value={liveModelStatus}>
          <TranscriptModelProvidersContext.Provider value={modelProviders}>
          <div ref={resolvedContainerRef} className="chat-surface flex min-w-0 flex-col [overflow-wrap:anywhere]" style={{ overflowAnchor: "none" }}>
            <PagePlace />
            {sessionId && onShowSearchResult && (
              <ChatSearch
                key={sessionId}
                sessionId={sessionId}
                onNavigate={onShowSearchResult}
                onSelection={setSearchSelection}
                onSearchStart={onSearchStart}
                {...(readOnly ? { basePath: access.basePath } : {})}
              />
            )}
            <div className="flex-1 py-6">
              <div className="chat-column relative mx-auto flex flex-col px-4" data-transcript-column>
                <ChatRail
                  marks={marks}
                  virtualizer={historyVirtualizer}
                  container={resolvedContainerRef}
                  selectedKey={selectedKey}
                  sessionId={sessionId}
                  basePath={readOnly ? access.basePath : "/api/sessions"}
                  responses={responses}
                  onJump={jumpToMark}
                  onNeed={loadMark}
                />
                {/* Rows not measured yet sit at their estimated places, and a taller one reaches past the list's estimated
                    end until it is measured (before the paint). Clipped, it doesn't lengthen the page meanwhile, which
                    would follow the chat's end into it, past its own end. */}
                <div ref={historyStartRef} className="relative w-full overflow-y-clip" style={{ height: historyHeight }}>
                  {virtualItems.map((virtualRow) => {
                    const row = rows[virtualRow.index]!;
                    const match = virtualRow.index === searchRowIndex && !!searchSelection;
                    const depth = rowDepth(row);
                    return (
                      <div
                        key={row.key}
                        data-index={virtualRow.index}
                        data-row-key={row.key}
                        data-item-id={depth === null ? undefined : items.at(depth)?.id}
                        data-search-match={match ? "true" : undefined}
                        ref={historyVirtualizer.measureElement}
                        // Each row paints over the rows before it. One whose message editor shows its `@` list
                        // paints over the rows after it too, where the list opens when the editor is near the top
                        // of the window (composer.css).
                        className={cn("absolute left-0 isolate w-full has-[.prompt-mention-list]:z-10", match && "rounded-lg bg-yellow-500/5 ring-2 ring-yellow-500")}
                        style={{ top: rowTop(virtualRow, historyScrollMargin) }}
                      >
                        {match && searchSelection ? (
                          <div className="rounded-t-lg bg-yellow-500/10 p-2 text-xs" aria-label="Selected search match">
                            <SearchSnippet result={searchSelection} />
                          </div>
                        ) : null}
                        <TranscriptRowView row={row} onToggle={toggle} />
                      </div>
                    );
                  })}
                </div>

                {showsHead ? (
                  <>
                    <WorkerFileOriginContext.Provider value={streaming?.fileOrigin ?? null}>
                      {streaming?.thinking ? <ThinkingRowView id="streaming" thinking={streaming.thinking} nested={layout.live} detached={false} streaming /> : null}
                      {streamingText ? (
                        <div className="flex justify-start py-2.5">
                          <div className="chat-assistant-message text-left">
                            <Streamdown className="prose prose-sm max-w-none dark:prose-invert [&_p]:mb-2 [&_p:last-child]:mb-0">{streamingText}</Streamdown>
                          </div>
                        </div>
                      ) : null}
                      {visibleStreamingToolCalls.length > 0 ? (
                        layout.live ? (
                          <StreamingCallRows calls={visibleStreamingToolCalls} nested />
                        ) : (
                          <>
                            <StreamingLiveHeader calls={visibleStreamingToolCalls.length} start={streamingStart ?? streamingSince} />
                            <StreamingCallRows calls={visibleStreamingToolCalls} nested />
                          </>
                        )
                      ) : null}
                    </WorkerFileOriginContext.Provider>
                    <AgentStatusLine
                      status={status}
                      isConnecting={isConnecting}
                      agentRunning={agentRunning}
                      quiet={streamed || layout.live}
                    />
                  </>
                ) : null}
                {/* Live MCP App views, drawn over their transcript slots (after the rows, so on top of them). */}
                {hasMcpToolCalls && <McpAppsLayer />}
              </div>
            </div>
          </div>
          {onDeleteContent ? (
            <DeleteFromChatDialog
              target={deletion}
              summarized={!!deletion && freshContextAfter(resolvedOutline, deletion.depth)}
              onDelete={onDeleteContent}
              onClose={() => setDeletion(null)}
            />
          ) : null}
          </TranscriptModelProvidersContext.Provider>
          </LiveModelStatusContext.Provider>
          </TransferCallsContext.Provider>
          </RecordedWorkersContext.Provider>
        </TranscriptContext.Provider>
        </ChatLinksContext.Provider>
      </TranscriptScope>
    </McpAppsProvider>
  );
}

/**
 * What the agent does now, below the transcript. Running work spins, a paused
 * chat shows the pause icon; nothing pulses. A model request shows as
 * "Waiting for model response · 14 s" unless `quiet`: the transcript shows
 * the work in progress already, in what the model streams or in the live
 * segment, whose header names the model request.
 */
export function AgentStatusLine({ status, isConnecting, agentRunning, quiet }: { status: AgentStatus; isConnecting: boolean; agentRunning: boolean; quiet: boolean }) {
  if (isConnecting) return <LiveStatus text="Connecting" />;
  switch (status.status) {
    case "thinking":
      return quiet ? null : <AgentModelStatus status={status} />;
    case "processing":
      return <LiveStatus text="Processing" />;
    case "running":
      return <LiveStatus text={status.message} />;
    case "compacting":
      return <AgentCompactionStatus status={status} />;
    case "paused":
      // An interrupted run goes on by itself; otherwise it waits for the user, whom the composer asks.
      return status.recovering ? <LiveStatus text={status.message} /> : <p className="pt-2 text-[13px] text-muted-foreground">{status.message}</p>;
    case "waiting":
      return (
        <div role="status" className="pt-2 text-[13px] text-muted-foreground">
          <div>Waiting · checking again {new Date(status.wakeAt).toLocaleString()}</div>
          <div className="mt-1">{status.message}</div>
        </div>
      );
    case "error":
      return (
        <Alert variant="destructive" className="mt-2">
          <AlertDescription className="text-xs">{status.message}</AlertDescription>
        </Alert>
      );
    case "aborted":
      return <p className="pt-2 text-[13px] text-red-600 dark:text-red-400">Aborted</p>;
    default:
      if (status.status === "synchronizing" && status.remediation) return <RemediationNeedsYou message={status.message} remediation={status.remediation} />;
      if (isAgentStartupStatus(status)) return <AgentStartupStatus status={status} />;
      return agentRunning && status.status === "idle" && !quiet ? <LiveStatus text="Working" /> : null;
  }
}

function LiveStatus({ text, detail, paused }: { text: string; detail?: ReactNode; paused?: boolean }) {
  return (
    <div role="status" className="pt-2">
      <div className="flex h-7 items-center gap-2 text-[13px] text-muted-foreground">
        {paused ? <CirclePause aria-hidden className="size-3.5 shrink-0" /> : <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" />}
        <span className="min-w-0 truncate">{text}</span>
      </div>
      {detail ? <div className="pl-[22px] text-xs text-muted-foreground">{detail}</div> : null}
    </div>
  );
}

/** A chat that waits for the remediation of its worker while no agent works on that: nothing moves until you go on with
 * it in its chat. */
function RemediationNeedsYou({ message, remediation }: { message: string; remediation: RemediationNeedingUser }) {
  return (
    <div role="status" className="flex items-start gap-2 pt-2 text-[13px] text-amber-700 dark:text-amber-400">
      <CirclePause aria-hidden className="mt-[3px] size-3.5 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {message}. The repair needs you: {remediationNeedText(remediation.needsUser)}. <RemediationChatLink remediation={remediation} />
      </span>
    </div>
  );
}

/** The current time, refreshed every second while `key` is unchanged. */
function useSecondsTicker(key: string): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    setNowMs(Date.now());
    const intervalId = window.setInterval(() => setNowMs(Date.now()), 1_000);
    return () => window.clearInterval(intervalId);
  }, [key]);
  return nowMs;
}

function AgentStartupStatus({ status }: { status: AgentStartupStatusValue }) {
  const nowMs = useSecondsTicker(`${status.status}:${status.phaseStartedAt}:${status.acceptedAt}`);
  const display = getAgentStartupStatusDisplay(status, nowMs);
  // Its owner, on Free, can choose a plan whose agents start sooner.
  const plans = !useChatAccess().readOnly && offersPlans && status.status === "starting" && status.queuedFor?.free === true;
  return (
    <LiveStatus
      text={display.label}
      paused={isPausedStatus(status)}
      detail={
        display.detail && plans ? (
          <>
            {display.detail}{" "}
            <Link to={APP_ROUTE_PATHS.plans} className="font-medium underline underline-offset-4">
              See the plans
            </Link>
          </>
        ) : (
          display.detail
        )
      }
    />
  );
}

function AgentModelStatus({ status }: { status: AgentModelStatusValue }) {
  const nowMs = useSecondsTicker(status.startedAt ?? "working");
  return <LiveStatus text={getAgentModelStatusLabel(status, nowMs)} />;
}

/** Reported by the server, so it survives a reload and shows in every tab. */
function AgentCompactionStatus({ status }: { status: AgentCompactionStatusValue }) {
  const nowMs = useSecondsTicker(status.startedAt);
  return <LiveStatus text={getAgentCompactionStatusLabel(status, nowMs)} />;
}

// ---------------------------------------------------------------------------
// Visible items

/** What editing an earlier message needs: where it is sent and the embedded composer's context. */
type MessageEditing = {
  sessionId: string;
  target?: SessionTarget;
  sessionWorkerLabel: string | null;
  workerFixed: boolean;
  artifacts?: readonly AvailableArtifact[];
  /** The binding the edit of the message being edited runs under (`editCliBinding`): its model menu offers what it allows. */
  cliBinding?: CliBinding;
  teammate?: TeammateEditing;
  send: (nodeId: string, edit: MessageEdit) => Promise<boolean>;
  /** What sending the edit of this message asks: its Send asks it in a popover. */
  loadSendChoices?: (nodeId: string) => Promise<ContinueChoicePlan>;
  /** What was written in edits that are neither sent nor cancelled, by message. */
  unsent: Map<string, string>;
  /** Why no edit can be sent for now. */
  sendOff: string | null;
};

/** An item that shows at every level: a message, agent text, a question, a card, an MCP call that involves the user. */
export function VisibleItem({
  row,
  item,
  editingId,
  editor,
  onEditStart,
  onEditCancel,
  onContinueFromBranch,
  agentRunning,
  branchActionPending,
  projectId,
  branchName,
  sessionId,
  target,
  handleSubmitEnvValues,
  onSelectBranch,
  onLoadItemBodies,
}: {
  row: Extract<TranscriptRow, { type: "item" }>;
  item: TranscriptItem | undefined;
  /** The message being edited, if any. */
  editingId: string | null;
  editor: MessageEditing | null;
  onEditStart?: (nodeId: string) => void;
  onEditCancel: (nodeId: string) => void;
  onContinueFromBranch?: () => void;
  agentRunning: boolean;
  branchActionPending: boolean;
  projectId?: string;
  branchName?: string;
  sessionId?: string;
  target?: SessionTarget;
  handleSubmitEnvValues: ChatUIProps["handleSubmitEnvValues"];
  onSelectBranch?: (itemId: string) => void;
  onLoadItemBodies?: (ids: string[]) => void;
}) {
  const group = item?.group;
  const node = item?.node;
  const loadId = item?.meta?.summary ? item.id : undefined;
  const loadBodies = useMemo(() => (loadId && onLoadItemBodies ? () => onLoadItemBodies([loadId]) : null), [loadId, onLoadItemBodies]);
  if (!group || !node) {
    // Not loaded yet (or nothing to show): keep the row's space until it loads.
    return node ? null : <ItemPlaceholder />;
  }
  const siblings = item.meta?.siblings;
  const time = String(node.timestamp ?? "");
  const content = (
    <div className={cn("group/message", row.detached && "opacity-60 transition-opacity hover:opacity-100 focus-within:opacity-100")}>
      {siblings && siblings.length > 1 ? (
        <BranchCarousel
          siblingIds={siblings}
          currentId={node.id}
          isDetached={row.detached}
          onSwitchBranch={(id) => onSelectBranch?.(id)}
          onContinueFromBranch={onContinueFromBranch}
          disabled={agentRunning}
          continueDisabled={agentRunning || branchActionPending}
        />
      ) : null}
      {group.messages.map((message, index) => (
        <ItemMessage
          key={index}
          message={message}
          node={node}
          time={time}
          kind={row.block.kind}
          results={row.block.results}
          detached={row.detached}
          editingId={editingId}
          editor={editor}
          onEditStart={onEditStart}
          onEditCancel={onEditCancel}
          projectId={projectId}
          branchName={branchName}
          sessionId={sessionId}
          target={target}
          handleSubmitEnvValues={handleSubmitEnvValues}
        />
      ))}
    </div>
  );
  return (
    <WorkerFileOriginContext.Provider value={group.fileOrigin ?? null}>
      <ChatExpansionLoader onExpand={loadBodies}>
        <ChatExpansionScope scope={node.id}>{content}</ChatExpansionScope>
      </ChatExpansionLoader>
    </WorkerFileOriginContext.Provider>
  );
}

function ItemPlaceholder() {
  return (
    <div aria-hidden="true" data-loading className="flex h-[84px] flex-col justify-center gap-2 py-4">
      <div className="h-3 w-2/3 rounded bg-muted" />
      <div className="h-3 w-1/2 rounded bg-muted" />
    </div>
  );
}

function ItemMessage({
  message,
  node,
  time,
  kind,
  results,
  detached,
  editingId,
  editor,
  onEditStart,
  onEditCancel,
  projectId,
  branchName,
  sessionId,
  target,
  handleSubmitEnvValues,
}: {
  message: Message;
  node: ResponseNode;
  time: string;
  kind: string;
  /** Where the results of the calls that show with the item are on the path (the outline's). */
  results: ChatOutlineItem["results"];
  detached: boolean;
  editingId: string | null;
  editor: MessageEditing | null;
  onEditStart?: (nodeId: string) => void;
  onEditCancel: (nodeId: string) => void;
  projectId?: string;
  branchName?: string;
  sessionId?: string;
  target?: SessionTarget;
  handleSubmitEnvValues: ChatUIProps["handleSubmitEnvValues"];
}) {
  switch (message.type) {
    case "thinking":
      return <StepThinking node={node} item={{ results }} detached={false} />;
    case "message": {
      if (message.role === "user") {
        // Platform notices fold into tool work; a message shows here.
        if (message.origin?.kind === "platform" || !message.content.trim()) return null;
        if (!isHumanMessageOrigin(message)) return (
          <>
            <PinnedMark itemId={message.id} className="pt-2" />
            <div className="relative pr-7">
              <AgentMessageRow content={message.content} origin={message.origin} sender={message.sender} workerMove={message.workerMove} messageKind={message.messageKind} />
              <MessageActions itemId={message.id} time={time} text={message.content} className="right-0 top-1" />
            </div>
          </>
        );
        return (
          <div className="relative pb-3">
            <UserMessageBubble
              mark={<PinnedMark itemId={message.id} />}
              content={message.content}
              expansionKey={message.id}
              sender={message.sender}
              origin={message.origin}
              workerMove={message.workerMove}
              attachments={node.type === "user_message" ? node.attachments : undefined}
              sessionId={sessionId}
              editor={
                editor && editingId === message.id ? (
                  // The embedded composer: the original's text and files, its model, Cancel and Send.
                  <MessageEditor
                    className="chat-max-width"
                    sessionId={editor.sessionId}
                    target={editor.target}
                    mode="message"
                    initialMessage={editor.unsent.get(message.id) ?? message.content}
                    onText={(text) => void editor.unsent.set(message.id, text)}
                    initialAttachments={node.type === "user_message" ? (node.attachments ?? []) : []}
                    initialContext={node.context}
                    initialWorkerLabel={null}
                    sessionWorkerLabel={editor.sessionWorkerLabel}
                    workerFixed={editor.workerFixed}
                    // Only a remediation chat's messages can't choose their worker here, and it has no skills.
                    offersSkills={!editor.workerFixed}
                    artifacts={editor.artifacts}
                    cliBinding={editor.cliBinding}
                    teammate={editor.teammate}
                    onCancel={() => onEditCancel(message.id)}
                    onSend={(edit) => editor.send(message.id, edit)}
                    sendOff={editor.sendOff}
                    sendChoices={editor.loadSendChoices ? { load: () => editor.loadSendChoices!(message.id), trigger: "edit" } : undefined}
                    sendTitle="Send the edited message as a new branch from here (Ctrl/⌘+Enter)"
                  />
                ) : null
              }
              actions={
                <MessageActions
                  itemId={message.id}
                  time={time}
                  text={withSkillNames(message.content)}
                  className="-left-8 top-1.5"
                  onEdit={onEditStart ? () => onEditStart(message.id) : undefined}
                />
              }
            />
          </div>
        );
      }
      return (
        <>
          {message.content.trim() ? (
            <div className="relative flex justify-start py-2.5">
              <div className="chat-assistant-message relative text-left">
                <PinnedMark itemId={message.id} className="pb-1.5" />
                {/* Sessions it names read as chips, as in the person's messages. */}
                <SessionMentionMarkdown content={message.content} className="prose prose-sm max-w-none dark:prose-invert [&_p]:mb-2 [&_p:last-child]:mb-0 word-break-break-all" />
              </div>
              <MessageActions itemId={message.id} time={time} text={message.content} className="right-0 top-3" />
            </div>
          ) : message.noReply ? (
            <div className="relative py-2.5 pr-8">
              <p className="text-sm italic text-muted-foreground">{NO_REPLY_NOTE}</p>
              <MessageActions itemId={message.id} time={time} kind="notice" className="right-0 top-2" />
            </div>
          ) : null}
          {/* Environment requests and MCP calls that involve the user show with their item; other calls fold into tool work. */}
          <VisibleCalls node={node} results={results} detached={detached} />
        </>
      );
    }
    case "injected_context":
      return null;
    case "fresh_context":
      return <FreshContextDivider content={message.content} />;
    case "provider_unavailable":
      return (
        <div className="relative py-1.5 pr-8">
          <ProviderUnavailableCard notice={message.notice} content={message.content} />
          <MessageActions itemId={message.id} time={time} kind="notice" className="right-0 top-2" />
        </div>
      );
    case "model_failure":
      return (
        <div className="relative py-1.5 pr-8">
          <ModelFailureCard notice={message.notice} />
          <MessageActions itemId={message.id} time={time} kind="notice" className="right-0 top-2" />
        </div>
      );
    case "subagent_finished":
      return (
        <div className="relative py-1.5 pr-8">
          <SubagentFinishedCard subagent={message.subagent} ordinal={message.ordinal} content={message.content} projectId={projectId} />
          <MessageActions itemId={message.id} time={time} kind="notice" className="right-0 top-2" />
        </div>
      );
    case "workspace_remediation":
      return (
        <div className="relative py-1.5 pr-8">
          <WorkspaceRemediationCard remediation={message.remediation} content={message.content} />
          <MessageActions itemId={message.id} time={time} kind="notice" className="right-0 top-2" />
        </div>
      );
    case "deleted_message":
      return <DeletedMessageLine message={message} time={time} />;
    case "answers":
      return (
        <div className="relative py-2.5 pr-8">
          {/* The files the questions link are the step's that asked them. */}
          <WorkerFileOriginContext.Provider value={message.askedFrom ?? null}>
            <AnswersPanel
              answers={message.answers}
              additionalNotes={message.content}
              dismissed={message.dismissed === true}
              quiet={message.quiet === true}
              answeredBy={message.answeredBy}
              sentBy={message.sentBy}
              workerMove={message.workerMove}
              attachments={message.attachments}
              sessionId={sessionId}
              questions={message.questions}
              expansionKey={message.id}
            />
          </WorkerFileOriginContext.Provider>
          <MessageActions itemId={message.id} time={time} kind="answer" className="right-0 top-2" />
        </div>
      );
    case "tool_result":
      // Results without their call on the path that show with their item (an environment response, an MCP result).
      return kind === "form" || kind === "app" ? (
        <div className="py-1.5">
          <ToolResults toolResults={message.toolResults} projectId={projectId} branchName={branchName} sessionId={sessionId} />
        </div>
      ) : null;
    case "questions":
    case "env_input":
      return sessionId && target ? (
        // Beside a step's text, the text's menu is theirs too.
        <div className={cn("relative py-2.5", !hasStepText(node) && "pr-8")}>
          <ToolResultsPanels
            target={target}
            sessionId={sessionId}
            msg={message}
            handleSubmitEnvValues={handleSubmitEnvValues}
          />
          {hasStepText(node) ? null : (
            <MessageActions itemId={message.id} time={time} kind={message.type === "questions" ? "question" : "request"} className="right-0 top-3" />
          )}
        </div>
      ) : null;
  }
}

/** In the place of a message that a teammate with prompt access deleted, or anyone in a team's own chat: who did, where the
 * reader is told. The chat's owner can remove the line; in a team's own chat, who started it and the team's admins. */
function DeletedMessageLine({ message, time }: { message: Extract<Message, { type: "deleted_message" }>; time: string }) {
  const access = useChatAccess();
  const { deletedBy } = message;
  const who = deletedBy && (access.viewerId === deletedBy.userId ? "You" : sentByName(deletedBy));
  return (
    <div className="relative py-2.5 pr-8">
      <p className="text-sm italic text-muted-foreground">{who ? `${who} deleted a message` : "A message was deleted"}</p>
      {access.readOnly || access.deletedLinesStay ? null : <MessageActions itemId={message.id} time={time} kind="notice" className="right-0 top-2" />}
    </div>
  );
}

/** A step's calls that show with it: environment requests and MCP calls that involve the user (their views stay visible). */
function VisibleCalls({ node, results, detached }: { node: ResponseNode; results: ChatOutlineItem["results"]; detached: boolean }) {
  if (node.type !== "assistant_message") return null;
  const roles = outlineStepCallRoles(node.toolCalls, { results });
  return (
    <>
      {toolEntries(node.toolCalls).map((call, index) => {
        if (!isToolRecord(call)) return null;
        if (roles[index] !== "form" && roles[index] !== "app") return null;
        return <VisibleCallRow key={typeof call.id === "string" ? call.id : index} node={node} index={index} results={results} detached={detached} />;
      })}
    </>
  );
}

function VisibleCallRow({ node, index, results, detached }: { node: ResponseNode & { type: "assistant_message" }; index: number; results: ChatOutlineItem["results"]; detached: boolean }) {
  const view = useVisibleCallView(node, index, results, detached);
  if (!view) return null;
  return <CallRowView view={view} nested={false} detached={false} />;
}

function useVisibleCallView(node: ResponseNode & { type: "assistant_message" }, index: number, results: ChatOutlineItem["results"], detached: boolean): CallView | null {
  const transcript = useTranscript();
  return useMemo(() => {
    const call = toolEntries(node.toolCalls)[index];
    if (!call || !isToolRecord(call)) return null;
    const callId = typeof call.id === "string" ? call.id : null;
    const depth = transcript.items.find(node.id)?.depth ?? -1;
    const { active, headOnPath } = transcript;
    // A call on the head's branch shows its result there, as `useCallView` does.
    // An MCP call shows its latest: a result after the user answered its
    // server replaces the open request, as it does for the model.
    const latest = isMcpCallName(call.name);
    const shown = <T,>(list: T[], depthOf: (entry: T) => number): T | undefined => {
      const pick = (entries: T[]) => (latest ? entries.at(-1) : entries[0]);
      if (depth >= active) return pick(list);
      const onBranch = list.filter((entry) => depthOf(entry) < active);
      return onBranch.length ? pick(onBranch) : headOnPath ? undefined : pick(list);
    };
    // Where the outline says that result is: far below the call, it may
    // not be loaded yet. The row loads it and says so, never "Running".
    const recorded = shown((results ?? []).flatMap(([callIndex, at]) => (callIndex === index && at < transcript.items.length ? [at] : [])), (at) => at);
    const below = callId ? (transcript.results.get(callId) ?? []).filter((candidate) => candidate.depth > depth) : [];
    const loaded = shown(below, (candidate) => candidate.depth);
    // A section that loaded before an MCP server's later answer came doesn't say where that is.
    const later = latest && recorded !== undefined && loaded !== undefined && loaded.depth > recorded;
    const result = recorded !== undefined && !later ? below.find((candidate) => candidate.depth === recorded) : loaded;
    const running = transcript.agentRunning && !result && depth >= transcript.turnDepth && !detached;
    return {
      openKey: `row:${node.id}:${index}`,
      call,
      callItem: { id: node.id, depth, time: String(node.timestamp ?? ""), fileOrigin: node.fileOrigin },
      state: result ? "done" : recorded !== undefined ? "loading" : running ? "running" : "no-result",
      result: result ? { ...result, siblings: transcript.items.at(result.depth)?.meta?.siblings } : undefined,
      defaultOpen: false,
    } satisfies CallView;
  }, [detached, index, node, results, transcript]);
}

// ---------------------------------------------------------------------------
// The plain chat: messages without a path (onboarding)

function PlainChat({ messageGroups, streamingText, isConnecting }: ChatUIProps) {
  return (
    <div className="chat-surface flex min-w-0 flex-col py-6 [overflow-wrap:anywhere]">
      <div className="chat-column mx-auto flex flex-col px-4">
        {messageGroups.flatMap((group) =>
          group.messages.map((message, index) =>
            message.type === "message" && message.content.trim() ? (
              message.role === "user" ? (
                <div key={`${group.nodeId}:${index}`} className="pb-3">
                  <UserMessageBubble content={message.content} expansionKey={`${group.nodeId}:${index}`} />
                </div>
              ) : (
                <div key={`${group.nodeId}:${index}`} className="flex justify-start py-2.5">
                  <div className="chat-assistant-message text-left">
                    <SessionMentionMarkdown content={message.content} className="prose prose-sm max-w-none dark:prose-invert [&_p]:mb-2 [&_p:last-child]:mb-0" />
                  </div>
                </div>
              )
            ) : null,
          ),
        )}
        {streamingText ? (
          <div className="flex justify-start py-2.5">
            <div className="chat-assistant-message text-left">
              <Streamdown className="prose prose-sm max-w-none dark:prose-invert [&_p]:mb-2 [&_p:last-child]:mb-0">{streamingText}</Streamdown>
            </div>
          </div>
        ) : null}
        {isConnecting ? <LiveStatus text="Connecting" /> : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Messages

export function UserMessageBubble({
  mark,
  content,
  expansionKey,
  sender,
  origin,
  workerMove,
  attachments,
  sessionId,
  editor,
  actions,
}: {
  /** What is said over the bubble, beside who wrote it: that the message is pinned. */
  mark?: ReactNode;
  content: string;
  /** Names the message, so that it stays expanded when its row remounts (`UserMessageContent`). */
  expansionKey: string;
  sender?: string;
  origin?: MessageOrigin;
  /** A message that moved this chat to another worker before it was accepted
   * (r5dctl's --move-to; a message from the chat): said above the bubble. */
  workerMove?: unknown;
  /** The message's files: its references to them preview them. */
  attachments?: readonly MessageAttachment[];
  sessionId?: string;
  /** The embedded composer editing this message, shown in the bubble's place. */
  editor?: ReactNode;
  /** The message's ⋯ menu, beside the bubble. */
  actions?: ReactNode;
}) {
  // A plain message from the signed-in user needs no label. Anything else
  // shows the server-verified origin; a bare caller-supplied title is marked
  // unverified so it cannot pass as a person or a known agent. A message that
  // moved the chat to another worker says that too. A teammate reading a shared
  // session reads its owner's name over the owner's messages, where the
  // owner reads none, or "You" with a title. A message a teammate wrote with the
  // owner's prompt access names them for everyone, "You" for themselves.
  const access = useChatAccess();
  const ownerName = access.readOnly ? access.ownerName : null;
  // A teammate's read names no worker.
  const naming = { workers: !access.readOnly };
  const sentBy = messageSentBy({ origin });
  const attribution = sentBy
    ? { label: teammateMessageLabel(sentBy, access, { origin, sender }) }
    : ownerName
      ? { label: ownerMessageLabel(ownerName, { origin, sender }) }
      : sender || (origin && origin.kind !== "user") ? describeMessageOrigin({ origin, sender }, naming) : null;
  const move = describeMessageWorkerMove(workerMove, naming);
  const label = attribution && move ? `${attribution.label} · ${move}` : (attribution?.label ?? move);
  // The owner's name alone needs no attribution header.
  const header = label && (!ownerName || sender || move || sentBy) ? formatMessageAttribution({ origin, sender, workerMove }, naming) : undefined;
  const title = (
    <div className="chat-max-width flex flex-wrap items-center justify-end gap-x-3 gap-y-1 px-1 empty:hidden">
      {mark}
      {label ? (
        <p className="min-w-0 text-right text-xs font-medium text-muted-foreground [overflow-wrap:anywhere]" title={header}>
          {label}
        </p>
      ) : null}
    </div>
  );

  if (editor) {
    return (
      <div className="flex flex-col items-end gap-1.5">
        {title}
        {editor}
      </div>
    );
  }

  return (
    // Reserve the adjacent menu's gutter inside the pane, even for wide content.
    <div className={cn("flex flex-col items-end gap-1.5", actions && "pl-8")}>
      {title}
      {/* Bound the right-aligned wrapper, not just its bubble, so the bubble
          and its adjacent actions share the same right edge at every width. */}
      <div className="relative min-w-0 max-w-[min(100%,calc(100dvw-64px))] md:max-w-[min(100%,40rem)]">
        <UserMessageContent
          content={content}
          attachments={attachments}
          sessionId={sessionId}
          attribution={header}
          expansionKey={expansionKey}
        />
        {actions}
      </div>
    </div>
  );
}

function FreshContextDivider({ content }: { content: string }) {
  const [isExpanded, setIsExpanded] = useChatExpansion("fresh-context", false);
  // The platform's own text, its digest's message headers included ("… via worker laptop; kind: direction"): a
  // teammate's read names no worker in it. What people and agents wrote
  // inside it stays as written.
  const namesWorkers = useNamesWorkers();
  const labels = useRecordedWorkers();
  const text = useMemo(() => (namesWorkers ? content : withoutWorkerNames(content, labels)), [content, labels, namesWorkers]);
  return (
    <div className="my-1">
      <button
        type="button"
        aria-expanded={isExpanded}
        onClick={() => setIsExpanded((value) => !value)}
        className="flex w-full cursor-pointer items-center gap-2 rounded-md py-2 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="h-px flex-1 bg-border" />
        <span className="whitespace-nowrap text-xs font-medium">Fresh context started</span>
        {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        <span className="h-px flex-1 bg-border" />
      </button>
      {isExpanded && (
        <div className="rounded-md border border-border bg-muted/20 p-3">
          <p className="mb-2 text-xs text-muted-foreground">
            Initial continuation prompt sent after the context reset. System instructions and any pending messages are supplied separately.
          </p>
          <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap break-words font-mono text-xs">{text}</pre>
        </div>
      )}
    </div>
  );
}

/**
 * The carousel's inline action. Adopting the branch you are looking at is the
 * reason to reach for the carousel at all, so it names itself.
 */
function BranchActionButton({ label, title, disabled, onClick }: { label: string; title: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        "flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-xs leading-none text-muted-foreground transition-colors",
        disabled ? "cursor-not-allowed" : "cursor-pointer hover:bg-muted hover:text-foreground",
      )}
    >
      <CornerUpLeft className="h-3 w-3" />
      {label}
    </button>
  );
}

/** Branch alternatives of a visible item: ‹ 1/2 ›. */
function BranchCarousel({
  siblingIds,
  currentId,
  isDetached,
  onSwitchBranch,
  onContinueFromBranch,
  disabled,
  continueDisabled,
}: {
  siblingIds: string[];
  currentId: string;
  isDetached?: boolean;
  onSwitchBranch: (nodeId: string) => void;
  onContinueFromBranch?: () => void;
  disabled?: boolean;
  continueDisabled?: boolean;
}) {
  const currentIndex = siblingIds.indexOf(currentId);
  const total = siblingIds.length;
  // A conversation a CLI agent runs in its own session can't adopt another branch: its session can't go back.
  const headMoveRefusal = useContext(TranscriptContext)?.headMoveRefusal ?? null;
  if (total <= 1) return null;
  const go = (offset: number) => {
    if (!disabled) onSwitchBranch(siblingIds[(currentIndex + offset + total) % total]!);
  };
  const arrow = "cursor-pointer rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed";
  return (
    <div className="my-2 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
      <div className="h-px flex-1 bg-border" />
      <button type="button" onClick={() => go(-1)} disabled={disabled} className={arrow} aria-label="Previous branch">
        <ChevronLeft className="h-3 w-3" />
      </button>
      <span className="tabular-nums" title={`Branch ${currentIndex + 1} of ${total} from this point`}>
        {currentIndex + 1}/{total}
      </span>
      <button type="button" onClick={() => go(1)} disabled={disabled} className={arrow} aria-label="Next branch">
        <ChevronRight className="h-3 w-3" />
      </button>
      {isDetached && (
        <span className="whitespace-nowrap text-muted-foreground" title="The next message does not continue this branch">
          off the active branch
        </span>
      )}
      {isDetached && onContinueFromBranch && (
        <BranchActionButton
          label="Continue from here"
          title={
            headMoveRefusal
              ? headMoveRefusal
              : continueDisabled
                ? "Stop the agent first"
                : "The next message continues from the last one shown below. Files stay as they are."
          }
          disabled={continueDisabled || !!headMoveRefusal}
          onClick={onContinueFromBranch}
        />
      )}
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}

/** The agent's own dismissal of its request `toolCallId`, from the
 * results on the displayed path: the outline lists where they are, so the
 * request's row loads them (`agentDismissalResults` on the server). */
function useAgentDismissal(toolCallId: string | undefined): UserRequestAgentDismissal | undefined {
  const transcript = useContext(TranscriptContext);
  return useMemo(() => {
    if (!toolCallId || !transcript) return undefined;
    for (const candidate of transcript.results.get(toolCallId) ?? []) {
      const dismissal = userRequestAgentDismissal(candidate.entry?.result);
      if (dismissal) return dismissal;
    }
    return undefined;
  }, [toolCallId, transcript]);
}

function ToolResultsPanels({
  target,
  sessionId,
  msg,
  handleSubmitEnvValues,
}: {
  target: SessionTarget;
  sessionId: string;
  msg: Message;
  handleSubmitEnvValues: ChatUIProps["handleSubmitEnvValues"];
}) {
  // A team member reads questions and requests; the owner answers them, and so does a teammate with the owner's prompt
  // access. The owner's preview from Latest answers nothing either: the chat does.
  // An archived branch's chat answers once the branch is unarchived, an archived conversation once it is.
  const access = useChatAccess();
  const readOnly = access.readOnly;
  const preview = !access.readOnly && access.preview === true;
  const archived = !access.readOnly && access.archived === true;
  const archivedWords = !access.readOnly && access.archivedSession ? "Unarchive it to answer." : "Unarchive the branch to answer.";
  // A request stays answerable whatever the agent does, until the user
  // answers or dismisses it, or the agent that asked dismisses it
  // itself. A closed one shows what was asked.
  const requests = usePendingRequests();
  const state = msg.type === "questions" || msg.type === "env_input" ? requestState(requests, msg.toolCallId) : "closed";
  const { team } = useAccount();
  const reads = readsRequestsOnly(access);
  const answerable = !reads && !preview && !archived && state !== "closed";
  // A team member's page has the open questions too, read-only (shared-session-page.tsx): here, the card that shows
  // them, as in the owner's chat.
  const openQuestions = useContext(OpenQuestionsContext);
  const shownToReader = reads && msg.type === "questions" && !!msg.toolCallId && state === "open" && !!openQuestions?.ids.has(msg.toolCallId);
  const replied = state === "replied" ? "reply" : state === "quiet" ? "quiet" : false;
  // A reply removed from the queue opens its request again: its form starts over.
  const reopened = useReopenedRequest(!!replied);
  const dismissal = useAgentDismissal(state === "closed" && (msg.type === "questions" || msg.type === "env_input") ? msg.toolCallId : undefined);
  const dismissed = (what: string) => (dismissal ? `The agent dismissed ${what}${dismissal.reason ? `: ${dismissal.reason}` : "."}` : undefined);
  const closedNote = (owner: string, what: string) =>
    dismissed(what) ??
    (state === "closed" ? "This request is closed." : readOnly ? owner : archived ? archivedWords : preview ? "Open the chat to answer." : "This request is closed.");
  const dismiss = (toolCallId: string) =>
    requests.dismiss
      ? (options: { mode: DismissMode; note: string; optimisticResponseId: string; target: PromptTarget | null }) =>
          requests.dismiss!({
            toolCallId,
            quiet: options.mode === "quiet",
            note: options.note,
            target: options.target,
            optimisticResponseId: options.optimisticResponseId,
          })
      : undefined;
  return (
    <>
      {!answerable && !shownToReader && msg.type === "questions" && msg.questions.length > 0 && (
        <div role="note" className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">The agent asked {msg.questions.length === 1 ? "a question" : `${msg.questions.length} questions`}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {msg.questions.map((question) => (
              <li key={question.id}>
                <RequestMarkdown text={question.question} compact className="text-muted-foreground" />
              </li>
            ))}
          </ul>
          <p className="mt-1">{closedNote("The chat's owner answers.", msg.questions.length === 1 ? "this question" : "these questions")}</p>
        </div>
      )}

      {!answerable && msg.type === "env_input" && msg.envVars.length > 0 && (
        <div role="note" className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          The agent asked for environment variables: <span className="font-mono">{msg.envVars.map((variable) => variable.name).join(", ")}</span>.{" "}
          {closedNote("The chat's owner provides them.", "this request")}
        </div>
      )}

      {/* The questions themselves wait in the Questions tab, the sidebar's or a dialog (open-questions.tsx): here, where
          the agent asked, a card says how far the answers are and shows them there. A team member's card shows them
          there, read-only. */}
      {(answerable || shownToReader) && msg.type === "questions" && msg.questions.length > 0 && msg.toolCallId && (
        <AskedQuestionsCard toolCallId={msg.toolCallId} questions={msg.questions} replied={replied} />
      )}

      {/* Every chat answers its environment requests: a project chat saves the values in the
          project's environment variables, a workspace chat in the account's (Settings → Secrets), and a team's own chat,
          where every member may, in the team's. A teammate's with prompt access go where the owner's do. */}
      {answerable && msg.type === "env_input" && msg.envVars.length > 0 && (
        <EnvInputPanel
          key={`${msg.toolCallId}:${reopened}`}
          envVars={msg.envVars}
          destination={
            access.readOnly && access.ownerName
              ? { owner: access.ownerName, through: access.team, project: target.type === "project" }
              : team ? { team: team.name, projectId: target.type === "project" ? target.projectId : undefined } : target.type === "project" ? "project" : "account"
          }
          replyChips={requests.replyChips}
          draftScope={sessionTargetScopeKey(target)}
          sessionId={sessionId}
          toolCallId={msg.toolCallId}
          replied={replied}
          onResolve={(response, optimisticResponseId, replyTarget) =>
            handleSubmitEnvValues({
              target: replyTarget,
              response,
              envVars: msg.envVars,
              toolCallId: msg.toolCallId,
              optimisticResponseId,
            })
          }
          onDismiss={dismiss(msg.toolCallId)}
        />
      )}
    </>
  );
}
