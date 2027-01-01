/**
 * A chat's preview: its latest turns, read-only, beside the page.
 *
 * - Its own transport: a private, observe-only `ChatSessionClient` started
 *   from a window fetched under its own query key. The page's chat (its
 *   retained transport, its cached session, the unacknowledged message its
 *   transport keeps) is left alone, also when the preview shows the open chat.
 * - The transcript's own rows (`transcript-model.ts`, `chat-transcript.tsx`)
 *   and items (`VisibleItem`), in an element that scrolls by itself: no window
 *   virtualizer, rail or keyboard navigation of the page. Search has its own
 *   provider and a bounded window around the selected match. Folded tool work
 *   opens here only; Expand all applies as in the chat.
 * - Bounded: the last turns show, earlier ones a few turns at a time (Show
 *   earlier), and only the items of the rows shown load, in history pages.
 *   The rows shown end at a section of a long chat that isn't loaded, which
 *   loads when Show earlier gets there.
 * - It answers nothing: questions and requests say to open the chat
 *   (`ChatAccess.preview`), and no composer, edit, rewind or fork shows.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { parse as parsePartialJson } from "partial-json";
import { ChevronUp, CloudOff, Loader2, MessageCircleQuestion, RefreshCw } from "lucide-react";
import { client as apiClient, queryClient } from "@/api/client";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Streamdown } from "@/components/ui/streamdown";
import { ChatLinksContext } from "@/components/ui/chat-links-context";
import { CHAT_LINKS } from "./chat-links";
import { WorkerFileOriginContext } from "@/components/ui/worker-file-link-context";
import { cn } from "@/lib/utils";
import { ChatSessionClient, extractMessagesFromConversation, type MessageGroup, type RealNodes, type WindowedChatSession } from "../../../shared";
import type { ChatSession } from "../../../shared/chat-session";
import type { UserRequestSummary } from "../../../shared/user-requests";
import { CHAT_WINDOW_QUERY, DEFAULT_CHAT_WINDOW_SIZE, type WindowedConversation } from "../../../shared/chat-window";
import { TEAM_IN_BROWSER } from "../../../shared/team-account";
import { ChatAccessContext, type ChatAccess } from "./chat-access";
import { ChatExpansionScope, TranscriptScope, isTranscriptOpen, setTranscriptOpen, useTranscriptDisclosureVersion } from "./chat-expansion-state";
import { ChatPinsContext, useChatPinsValue } from "./chat-pins";
import { ChatSearch, SearchSnippet, type ChatSearchSelection } from "./chat-search";
import { useChatSearchControl } from "./chat-search-state";
import { isChatNotFoundError } from "./chat-session-registry";
import { chatReadable, markChatGone } from "./deleted-chats";
import { AgentStatusLine, VisibleItem } from "./chat-ui";
import {
  LiveModelStatusContext,
  StreamingCallRows,
  StreamingLiveHeader,
  ThinkingRowView,
  TranscriptContext,
  TranscriptModelProvidersContext,
  TranscriptRowView,
  useTranscriptModelProviders,
  type TranscriptContextValue,
  type TranscriptResult,
} from "./chat-transcript";
import { isAgentStartupStatus, isPausedStatus, isRecoveringStatus, liveHeaderStatus } from "./agent-start-status";
import { isToolRecord, toolEntries } from "./invalid-tool";
import { TransferCallsContext, transferCallsOf } from "./saved-file-preview";
import { PendingRequestsContext, queuedReplies, requestQuestions, type PendingRequests } from "./pending-requests";
import { isToolCallVisible } from "./tool-call-display";
import { buildTranscriptRows, currentTurnDepth, missingDepths, resolveTranscriptOutline, segmentOpenKey, liveOpenKey, trailingWork, transcriptItems, type TranscriptRow } from "./transcript-model";
import type { StreamingToolCall } from "./use-chat";
import { WorkerFileViewer } from "./worker-file-viewer";
import { getChatSessionHref } from "./session-navigation";
import { historyUnavailableBanner } from "../../../shared/history-archive";

/** Turns shown at first and added by each Show earlier. */
const PREVIEW_TURNS = 2;
/** Visible items (messages, answers, cards) shown per turn at most: a long turn shows its end. */
const PREVIEW_ITEMS_PER_TURN = 8;
/** Expand all can make a single turn enormous; reveal its rows progressively too. */
const PREVIEW_ROW_PAGE = 80;
/** Items needed this close together load in one history page with the tool work between them. */
const LOAD_GAP = 8;
/** Search shows this many neighbouring rows, not the entire history up to a hit. */
const SEARCH_ROWS_AROUND = 8;
/** The owner's view that answers nothing (see `ChatAccess`). */
const PREVIEW_ACCESS: ChatAccess = { readOnly: false, preview: true };
/** What the server says about a chat that was deleted (or never was the user's). */
const GONE = /^(chat|project) not found/i;

/** The preview's window, under its own key: never the chat page's cached session. */
export function chatPreviewQueryOptions(sessionId: string) {
  return {
    queryKey: ["chatPreview", sessionId] as const,
    queryFn: async (): Promise<ChatSession> => {
      const response = await apiClient.getChatSession({ params: { sessionId }, query: CHAT_WINDOW_QUERY });
      if (response.status !== 200) throw new Error("This chat could not be loaded.");
      return response.payload as ChatSession;
    },
    // The preview's transport keeps a shown chat current; a cached window starts the next visit.
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: (failureCount: number, error: unknown) => !isChatNotFoundError(error) && failureCount < 1,
  };
}

/** Loads a neighbour's window ahead of time, so Next and Previous show it at once. */
export function prefetchChatPreview(sessionId: string) {
  void queryClient.prefetchQuery(chatPreviewQueryOptions(sessionId));
}

/**
 * The preview's scrolling transcript, at the end of the conversation. `onReady`
 * fires once the transcript shows; `onOpenChat` opens the chat (to answer it).
 */
export function ChatPreview({ sessionId, onReady, onOpenChat }: { sessionId: string; onReady?: () => void; onOpenChat: () => void }) {
  const query = useQuery(chatPreviewQueryOptions(sessionId));
  if (query.data) return <PreviewTranscript sessionId={sessionId} session={query.data} onReady={onReady} onOpenChat={onOpenChat} />;
  if (query.isError) {
    // In the desktop app's window: Go to chat leads to where the browser opens it.
    if (apiErrorCode(query.error) === TEAM_IN_BROWSER)
      return <p className="flex min-h-0 flex-1 items-center justify-center px-6 text-center text-sm text-muted-foreground">{apiErrorMessage(query.error, "")}</p>;
    const gone = isChatNotFoundError(query.error);
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center" role="alert">
        <p className="text-sm font-medium">{gone ? "This chat no longer exists" : "Could not load this chat"}</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          {gone ? "It was deleted, or it isn't yours to read." : apiErrorMessage(query.error, "Check your connection and try again.")}
        </p>
        {gone ? null : (
          <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
            <RefreshCw className={query.isFetching ? "animate-spin" : undefined} />
            Retry
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="min-h-0 flex-1 overflow-hidden" role="status" aria-label="Loading the chat">
      <div className="chat-column mx-auto flex flex-col gap-6 px-4 py-6" aria-hidden="true">
        <div className="ml-auto h-14 w-2/3 rounded-2xl bg-muted/70" />
        <div className="h-3 w-40 rounded bg-muted" />
        <div className="space-y-2">
          <div className="h-3 w-full rounded bg-muted" />
          <div className="h-3 w-5/6 rounded bg-muted" />
          <div className="h-3 w-2/3 rounded bg-muted" />
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
          Loading the chat…
        </div>
      </div>
    </div>
  );
}

/** One group per item, as the chat groups them (useChat). */
function messageGroupsOf(conversation: WindowedConversation): MessageGroup[] {
  const { messages } = extractMessagesFromConversation(conversation);
  const byId: Record<string, RealNodes> = {};
  for (const message of messages) if (message.type !== "thinking") byId[message.id] = message;
  const groups: MessageGroup[] = [];
  for (const message of messages) {
    if (message.type === "message" && !message.content.trim() && !message.toolCalls?.length && !message.noReply) continue;
    const nodeId = message.type === "thinking" ? message.messageId : message.id;
    const node = byId[nodeId];
    if (!node) continue;
    const last = groups.at(-1);
    if (last?.nodeId === nodeId) last.messages.push(message);
    else groups.push({ nodeId, startTime: node.timestamp, messages: [message], mode: node.meta.mode, fileOrigin: conversation.responses[nodeId]?.fileOrigin });
  }
  return groups;
}

/** Where the rows shown start: the last `turns` turns, at most `PREVIEW_ITEMS_PER_TURN` visible items each, as far back as
 * the chat is loaded. */
function firstShownRow(rows: readonly TranscriptRow[], turns: number): number {
  let turnStarts = 0;
  let visibleItems = 0;
  for (let index = rows.length - 1; index >= 0; index--) {
    const row = rows[index]!;
    if (row.type === "gap") return index + 1;
    if (row.type !== "item") continue;
    visibleItems++;
    if (row.block.kind === "user" || row.block.kind === "answers") turnStarts++;
    if (turnStarts >= turns || visibleItems >= turns * PREVIEW_ITEMS_PER_TURN) return index;
  }
  return 0;
}

function requestLabel(request: UserRequestSummary): string {
  if (request.kind === "question") return requestQuestions(request)[0] || "The agent asked you something";
  if (request.kind === "credentials") return `Environment values: ${request.summary}`;
  return `${request.summary} asks for your input`;
}

const noAnswer = async () => {};
const ignore = () => {};

function PreviewTranscript({ sessionId, session, onReady, onOpenChat }: { sessionId: string; session: ChatSession; onReady?: () => void; onOpenChat: () => void }) {
  // Never the registry's transport, which the chat page shares and disconnects (useChat). Its reads wait while this tab
  // deletes the chat and stop once it is gone, which its poll's not found tells the whole tab (deleted-chats.ts).
  const [client] = useState(() => {
    const client = new ChatSessionClient({ sessionId, session, windowSize: DEFAULT_CHAT_WINDOW_SIZE, observeOnly: true, readGate: chatReadable });
    client.onGone(() => markChatGone(sessionId, { answered: true }));
    return client;
  });
  const [state, setState] = useState<WindowedChatSession>(() => client.getState());
  const browsedHistory = useRef(false);
  // A command failure (a history page, an item body) or a chat that is gone;
  // and a poll that failed and is retried. A successful poll clears both.
  const [error, setError] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const gone = !!error && GONE.test(error);
  useEffect(() => {
    client.syncSession(session);
  }, [client, session]);
  useEffect(() => {
    const unsubscribe = client.subscribe(setState);
    const unsubscribeErrors = client.onError((message) => {
      setError(message);
      // A deleted chat answers 404 for good: stop asking.
      if (GONE.test(message)) client.disconnect();
    });
    const unsubscribePollingErrors = client.onPollingError((message) => {
      setConnectionError(message);
      if (message === null) setError(null);
    });
    client.connect();
    return () => {
      unsubscribe();
      unsubscribeErrors();
      unsubscribePollingErrors();
      client.disconnect();
      // Never seed the next visit with a search/alternate-branch window. Keep
      // its original head window, stale so a fresh head loads on reopening.
      const queryKey = chatPreviewQueryOptions(sessionId).queryKey;
      if (browsedHistory.current) void queryClient.invalidateQueries({ queryKey, exact: true, refetchType: "none" });
      else queryClient.setQueryData(queryKey, client.getState());
    };
  }, [client, sessionId]);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  useEffect(() => {
    readyRef.current?.();
  }, []);

  // It marks the pinned messages; pinning one is the chat's.
  const pins = useChatPinsValue(state.pins);
  const conversation = state.conversation;
  const windowView = conversation.window;
  const target = state.target;
  const projectId = target.type === "project" ? target.projectId : undefined;
  const branchName = target.type === "project" ? target.branchName : undefined;
  // As the chat page counts it: starting, waiting, continuing after an interruption and running are all work in progress.
  const agentRunning = state.agentRunning || isAgentStartupStatus(state.status) || state.status.status === "waiting" || isRecoveringStatus(state.status);
  const paused = isPausedStatus(state.status);

  const items = useMemo(() => transcriptItems(conversation, new Map(messageGroupsOf(conversation).map((group) => [group.nodeId, group]))), [conversation]);
  const active = windowView.path.active;
  const pathPinned = windowView.path.through !== null;
  const headId = conversation.head || null;
  const headDepth = headId ? (items.find(headId)?.depth ?? (!pathPinned && active > 0 ? active - 1 : -1)) : -1;
  const headOnPath = headDepth >= 0 && headDepth === active - 1;
  const outline = useMemo(() => resolveTranscriptOutline(items, windowView.outline, { active, headOnPath }), [active, headOnPath, items, windowView.outline]);

  // Every recorded result on the path, for the rows of their calls.
  const results = useMemo(() => {
    const byCall = new Map<string, TranscriptResult[]>();
    for (const item of items.loaded) {
      const node = item.node;
      if (node.type !== "tool_result") continue;
      for (const entry of toolEntries(node.toolResults)) {
        if (!isToolRecord(entry) || typeof entry.toolCallId !== "string") continue;
        const list = byCall.get(entry.toolCallId) ?? [];
        list.push({ depth: item.depth, itemId: item.id, entry, node });
        byCall.set(entry.toolCallId, list);
      }
    }
    return byCall;
  }, [items]);
  // The calls that started transfers, for their polls' and notices' files (an upload's are in its call).
  const transferCalls = useMemo(() => transferCallsOf(items.loaded.map((item) => item.node)), [items]);

  const streaming = state.streaming;
  const streamingText = streaming?.text ?? "";
  const streamingToolCalls = useMemo((): StreamingToolCall[] => {
    const toolJson = streaming?.tool ?? {};
    const toolMeta = streaming?.toolMeta ?? {};
    return Object.entries(toolJson)
      .filter(([, json]) => json.trim() !== "")
      .map(([toolCallId, json]) => {
        let input: Record<string, unknown> = {};
        try {
          input = parsePartialJson(json) ?? {};
        } catch {
          // A partial input that does not parse yet shows without its arguments.
        }
        return { id: toolCallId, name: toolMeta[toolCallId]?.name ?? "unknown", input } as StreamingToolCall;
      })
      .filter((call) => isToolCallVisible(call, "streaming"));
  }, [streaming?.tool, streaming?.toolMeta]);
  const [streamingSince] = useState(() => new Date().toISOString());
  const streamingStart = (state.status as { startedAt?: string }).startedAt ?? streamingSince;

  // Separate disclosure keys from the page's, but honor the browser's Expand all preference.
  const scope = `latest-preview:${sessionId}`;
  const disclosureVersion = useTranscriptDisclosureVersion();
  const toggle = useCallback((key: string, open: boolean) => setTranscriptOpen(`${scope}:${key}`, open), [scope]);
  const [searchSelection, setSearchSelection] = useState<ChatSearchSelection | null>(null);
  const search = useChatSearchControl();
  const layout = useMemo(
    () =>
      buildTranscriptRows({
        items,
        outline,
        active,
        headDepth: headOnPath ? headDepth : -1,
        running: agentRunning,
        paused,
        streamingText: !!streamingText,
        streamingCalls: streamingToolCalls.length,
        isOpen: (key) => isTranscriptOpen(`${scope}:${key}`),
      }),
    // Changes in the external disclosure store rebuild the rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, outline, active, headDepth, headOnPath, agentRunning, paused, streamingText, streamingToolCalls.length, scope, disclosureVersion],
  );
  const rows = layout.rows;
  // The model request's status where nothing the model streams shows its progress yet, as in the chat.
  const streamed = !!streaming?.thinking || !!streamingText || streamingToolCalls.length > 0;
  const liveModelStatus = layout.live && !streamed ? liveHeaderStatus(state.status) : null;
  const [turns, setTurns] = useState(PREVIEW_TURNS);
  const [rowLimit, setRowLimit] = useState(PREVIEW_ROW_PAGE);
  const searchRow = searchSelection ? layout.rowOfItem.get(searchSelection.id) ?? rows.findIndex((row) =>
    (row.type === "work" || row.type === "part") && items.at(row.depth)?.id === searchSelection.id,
  ) : -1;
  const searching = searchRow >= 0;
  const gapBefore = searching ? rows.findLastIndex((row, index) => index < searchRow && row.type === "gap") : -1;
  const gapAfter = searching ? rows.findIndex((row, index) => index > searchRow && row.type === "gap") : -1;
  const start = searching ? Math.max(gapBefore + 1, searchRow - SEARCH_ROWS_AROUND) : Math.max(firstShownRow(rows, turns), rows.length - rowLimit);
  const end = searching ? Math.min(gapAfter < 0 ? rows.length : gapAfter, searchRow + SEARCH_ROWS_AROUND + 1) : rows.length;
  const shownRows = useMemo(() => rows.slice(start, end), [rows, start, end]);
  const earlierMessages = useMemo(
    () => rows.slice(0, start).reduce((count, row) => count + (row.type === "item" ? 1 : row.type === "gap" ? row.block.end.user + row.block.end.item - row.block.start.user - row.block.start.item : 0), 0),
    [rows, start],
  );
  // The rows shown start at a section that isn't loaded, with fewer turns than there should be.
  const before = rows[start - 1];
  const section = !searching && before?.type === "gap" ? before.block : null;
  useEffect(() => {
    if (section) void client.loadSection(Math.max(section.from, section.to - DEFAULT_CHAT_WINDOW_SIZE + 1));
    // The same section again when the rows are new: it can have failed to load.
  }, [client, section, rows]);
  // A match inside folded work reveals that segment only in this preview.
  useEffect(() => {
    if (!searchSelection || layout.rowOfItem.has(searchSelection.id)) return;
    const depth = items.find(searchSelection.id)?.depth;
    if (depth === undefined) return;
    const trailing = trailingWork(outline);
    for (const block of outline.blocks) {
      if (block.type !== "work" || depth < block.from || depth > block.to) continue;
      if (!block.pin && !isTranscriptOpen(`${scope}:${segmentOpenKey(block)}`)) toggle(segmentOpenKey(block), true);
      const live = trailing.includes(block) ? liveOpenKey(trailing) : null;
      if (live && !isTranscriptOpen(`${scope}:${live}`)) toggle(live, true);
    }
  }, [searchSelection, items, layout.rowOfItem, outline, scope, toggle]);

  // Load the items the rows shown need (and the results their calls show), nearest the end first; folded work needs none.
  useEffect(() => {
    const depths = [...missingDepths(shownRows, items)].sort((left, right) => right - left);
    let end = -1;
    let previous = -1;
    for (const depth of [...depths, -Infinity]) {
      if (end >= 0 && (previous - depth > LOAD_GAP || end - depth >= DEFAULT_CHAT_WINDOW_SIZE)) {
        void client.loadRange(previous, end + 1);
        end = -1;
      }
      if (depth === -Infinity) break;
      if (end < 0) end = depth;
      previous = depth;
    }
  }, [client, items, shownRows]);

  // The current turn starts at the user's last message or answers; calls below it run while the agent works.
  const turnDepth = useMemo(() => currentTurnDepth(outline), [outline]);
  // The names of the models the turn dividers show.
  const modelProviders = useTranscriptModelProviders(projectId, branchName);

  const selectBranch = useCallback((itemId: string) => {
    browsedHistory.current = true;
    client.selectBranch(itemId);
  }, [client]);
  const loadItemBodies = useCallback((ids: string[]) => client.loadItemBodies(ids), [client]);
  const renderItem = useCallback(
    (row: Extract<TranscriptRow, { type: "item" }>) => (
      <VisibleItem
        row={row}
        item={items.at(row.depth)}
        editingId={null}
        editor={null}
        onEditCancel={ignore}
        agentRunning={agentRunning}
        branchActionPending={false}
        projectId={projectId}
        branchName={branchName}
        sessionId={sessionId}
        target={target}
        handleSubmitEnvValues={noAnswer}
        onSelectBranch={selectBranch}
        onLoadItemBodies={loadItemBodies}
      />
    ),
    [agentRunning, branchName, items, loadItemBodies, projectId, selectBranch, sessionId, target],
  );
  const context = useMemo(
    (): TranscriptContextValue => ({
      items,
      results,
      active,
      headOnPath,
      headId,
      turnDepth,
      agentRunning,
      branchActionPending: false,
      onSelectBranch: selectBranch,
      onLoadBodies: loadItemBodies,
      renderItem,
      projectId,
      branchName,
      sessionId,
    }),
    [active, agentRunning, branchName, headId, headOnPath, items, loadItemBodies, projectId, renderItem, results, selectBranch, sessionId, turnDepth],
  );
  const pendingRequests = useMemo(
    (): PendingRequests => ({
      open: state.pendingRequests ? new Map(state.pendingRequests.map((request) => [request.toolCallId, request])) : null,
      replied: queuedReplies(state.queuedMessages),
    }),
    [state.pendingRequests, state.queuedMessages],
  );
  const openRequest = state.pendingRequests?.find((request) => !pendingRequests.replied.has(request.toolCallId));

  // Starts at the end and follows it while the reader is there: new output, items loading.
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const matchRef = useRef<HTMLDivElement>(null);
  const navigateSearch = useCallback((id: string, signal: AbortSignal) => {
    browsedHistory.current = true;
    following.current = false;
    return client.showSearchResult(id, signal);
  }, [client]);
  const returnToLatest = useCallback(() => {
    setSearchSelection(null);
    setTurns(PREVIEW_TURNS);
    setRowLimit(PREVIEW_ROW_PAGE);
    client.followHead();
    following.current = true;
    requestAnimationFrame(() => {
      const scroller = scrollRef.current;
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    });
  }, [client]);
  // Closing this preview's search restores its live end, not the page's path.
  const wasSearching = useRef(false);
  useEffect(() => {
    if (wasSearching.current && !search.open) returnToLatest();
    wasSearching.current = search.open;
  }, [search.open, returnToLatest]);
  const matchPresent = searching;
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (!searchSelection || !matchPresent || !scroller || !content) return;
    following.current = false;
    // History above the hit may still be loading. Hold it in view briefly as
    // those rows size themselves, but stop immediately when the reader moves.
    const align = () => {
      const match = matchRef.current;
      if (match) scroller.scrollTop += match.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 12;
    };
    const observer = new ResizeObserver(align);
    const stop = () => {
      observer.disconnect();
      clearTimeout(timer);
      for (const event of ["wheel", "touchstart", "pointerdown", "keydown"]) scroller.removeEventListener(event, stop);
    };
    const timer = setTimeout(stop, 2_000);
    align();
    observer.observe(content);
    for (const event of ["wheel", "touchstart", "pointerdown", "keydown"]) scroller.addEventListener(event, stop, { passive: true });
    return stop;
  }, [searchSelection, matchPresent]);
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    const follow = () => {
      if (following.current) scroller.scrollTop = scroller.scrollHeight;
    };
    follow();
    const observer = new ResizeObserver(follow);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  const empty = rows.length === 0 && !streamingText && streamingToolCalls.length === 0;
  return (
    <ChatAccessContext.Provider value={PREVIEW_ACCESS}>
      <PendingRequestsContext.Provider value={pendingRequests}>
        {/* File links and worker images open read-only, as in the chat, in a dialog over the preview. */}
        <WorkerFileViewer sessionId={sessionId} chatHref={getChatSessionHref(session.target, sessionId)}>
        {/* Links to browser tabs and computers, as in the chat. */}
        <ChatLinksContext.Provider value={CHAT_LINKS}>
        <ChatExpansionScope scope="latest-preview">
          <TranscriptScope scope={scope}>
            <TranscriptContext.Provider value={context}>
            <ChatPinsContext.Provider value={pins}>
            <TransferCallsContext.Provider value={transferCalls}>
            <LiveModelStatusContext.Provider value={liveModelStatus}>
            <TranscriptModelProvidersContext.Provider value={modelProviders}>
              {/* Above the transcript, so it shows wherever the reader is. */}
              {gone || connectionError || error ? (
                <div
                  role={gone || error ? "alert" : "status"}
                  className={cn(
                    "flex shrink-0 items-center gap-2 border-b px-4 py-2 text-xs",
                    gone || error ? "border-destructive/20 bg-destructive/5 text-destructive" : "border-amber-500/20 bg-amber-500/10 text-amber-800 dark:text-amber-300",
                  )}
                >
                  {gone || error ? null : <CloudOff aria-hidden="true" className="size-3.5 shrink-0" />}
                  <span className="min-w-0 flex-1">
                    {gone
                      ? "This chat no longer exists. It was deleted."
                      : error
                        ? error
                        : historyUnavailableBanner(connectionError) ?? "Reconnecting… What shows may be out of date."}
                  </span>
                  {gone ? null : (
                    <Button variant="ghost" size="xs" className="shrink-0" onClick={() => client.connect()} title="Check again now">
                      <RefreshCw />
                      Retry
                    </Button>
                  )}
                </div>
              ) : null}
              <ChatSearch
                sessionId={sessionId}
                onNavigate={navigateSearch}
                onSelection={setSearchSelection}
                className="shrink-0 py-2"
              />
              {searchSelection ? (
                <div className="flex shrink-0 items-center justify-between gap-2 px-4 py-1 text-xs text-muted-foreground">
                  <span>Showing the selected message and nearby history</span>
                  <Button size="xs" variant="ghost" onClick={returnToLatest}>Return to latest</Button>
                </div>
              ) : null}
              <div
                ref={scrollRef}
                tabIndex={0}
                role="region"
                aria-label="Chat transcript"
                onScroll={(event) => {
                  const scroller = event.currentTarget;
                  following.current = !searchSelection && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 48;
                }}
                className="chat-surface min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/30"
              >
                <div ref={contentRef} className="chat-column mx-auto flex flex-col px-4 pt-4 pb-6 [overflow-wrap:anywhere]">
                  {start > 0 && !searching ? (
                    <button
                      type="button"
                      onClick={() => {
                        setTurns((count) => count + PREVIEW_TURNS);
                        setRowLimit((count) => count + PREVIEW_ROW_PAGE);
                      }}
                      className="mb-3 flex w-full cursor-pointer items-center gap-2 rounded-md py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      <span aria-hidden="true" className="h-px flex-1 bg-border" />
                      <ChevronUp aria-hidden="true" className="size-3.5" />
                      Show earlier{earlierMessages > 0 ? ` · ${earlierMessages} ${earlierMessages === 1 ? "message" : "messages"}` : " tool work"}
                      <span aria-hidden="true" className="h-px flex-1 bg-border" />
                    </button>
                  ) : null}
                  {empty ? <p className="py-10 text-center text-sm text-muted-foreground">No messages yet.</p> : null}
                  {shownRows.map((row, index) => {
                    const match = searching && start + index === searchRow;
                    return (
                      <div
                        key={row.key}
                        ref={match ? matchRef : undefined}
                        data-search-match={match ? "true" : undefined}
                        className={cn("min-w-0", match && "rounded-lg bg-yellow-500/5 ring-2 ring-yellow-500")}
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
                  <WorkerFileOriginContext.Provider value={streaming?.fileOrigin ?? null}>
                    {streaming?.thinking ? <ThinkingRowView id="streaming" thinking={streaming.thinking} nested={layout.live} detached={false} streaming /> : null}
                    {streamingText ? (
                      <div className="flex justify-start py-2.5">
                        <div className="chat-assistant-message text-left">
                          <Streamdown className="prose prose-sm max-w-none dark:prose-invert [&_p]:mb-2 [&_p:last-child]:mb-0">{streamingText}</Streamdown>
                        </div>
                      </div>
                    ) : null}
                    {streamingToolCalls.length > 0 ? (
                      layout.live ? (
                        <StreamingCallRows calls={streamingToolCalls} nested />
                      ) : (
                        <>
                          <StreamingLiveHeader calls={streamingToolCalls.length} start={streamingStart} />
                          <StreamingCallRows calls={streamingToolCalls} nested />
                        </>
                      )
                    ) : null}
                  </WorkerFileOriginContext.Provider>
                  <AgentStatusLine
                    status={state.status}
                    isConnecting={!!connectionError}
                    agentRunning={agentRunning}
                    quiet={streamed || layout.live}
                  />
                  {openRequest ? (
                    <div role="status" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-violet-500/30 bg-violet-500/5 px-3 py-2 text-sm">
                      <MessageCircleQuestion aria-hidden="true" className="size-4 shrink-0 text-violet-500" />
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">Waiting for your answer</span>
                        <span className="block truncate text-xs text-muted-foreground" title={requestLabel(openRequest)}>
                          {requestLabel(openRequest)}
                        </span>
                      </span>
                      <Button size="sm" variant="outline" onClick={onOpenChat}>
                        Open chat to answer
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            </TranscriptModelProvidersContext.Provider>
            </LiveModelStatusContext.Provider>
            </TransferCallsContext.Provider>
            </ChatPinsContext.Provider>
            </TranscriptContext.Provider>
          </TranscriptScope>
        </ChatExpansionScope>
        </ChatLinksContext.Provider>
        </WorkerFileViewer>
      </PendingRequestsContext.Provider>
    </ChatAccessContext.Provider>
  );
}
