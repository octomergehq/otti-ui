import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { ArrowDownIcon, Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { Onboarding } from "@/app/chat/onboarding";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ChatUI } from "@/app/chat/chat-ui";
import { useChat } from "@/app/chat/use-chat";
import { isRecoveringStatus } from "@/app/chat/agent-start-status";
import { composerCollapseHeight, useChatAutoScroll } from "@/app/chat/use-chat-auto-scroll";
import { useComposerKeyboardInset } from "@/app/chat/use-composer-keyboard-inset";
import { useTranscriptLink } from "@/app/chat/transcript-link";
import { ChatAccessContext, type ChatAccess } from "@/app/chat/chat-access";
import { ChatBlockedContext, isBlockedStatus } from "@/app/chat/chat-blocked";
import { failedReadInterval, isChatNotFoundError, teamChatSessionQueryKey, teamSessionsBasePath } from "@/app/chat/chat-session-registry";
import { ChatBanner } from "@/app/chat/chat-banner";
import { PlanBanner } from "@/app/chat/plan-banner";
import { useChatSidePanel } from "@/app/chat/chat-side-panel";
import { useSearchConversationShortcut } from "@/app/chat/chat-search-state";
import { ChatFilePanelAside, ChatSidePanelAside } from "@/app/chat/chat-side-panel-aside";
import { BRANCH_VIEW_NAMES } from "@/app/branch/branch-views";
import { isTeamBranchView, TeamBranchViewPanel, TeamBranchViewSheet, useTeamSessionGitButton } from "./team-branch-view-panel";
import { ChatSidebar } from "@/app/chat/chat-sidebar/chat-sidebar";
import { ChatSidebarModal } from "@/app/chat/chat-sidebar/chat-sidebar-modal";
import { ChatSidebarTabs } from "@/app/chat/chat-sidebar/chat-sidebar-tabs";
import type { ChatSidebarTab } from "@/app/chat/chat-sidebar/types";
import { SessionContextMeterProvider, type SessionContextMeterState } from "@/app/chat/context-panel";
import { PendingRequestsBanner, PendingRequestsContext, queuedReplies, useToolCallReveal, type PendingRequests } from "@/app/chat/pending-requests";
import { OpenQuestions, OpenQuestionsContext, useOpenQuestions } from "@/app/chat/open-questions";
import { QueuedMessages, type QueuedMessagesReader } from "@/app/chat/queued-messages";
import { DraftsBanner } from "@/app/chat/drafts-banner";
import type { TeammateEditing } from "@/app/chat/message-editor";
import { useChatChanges } from "@/app/chat/use-chat-changes";
import { isAgentStartupStatus } from "@/app/chat/agent-start-status";
import { RunningProcessesBanner } from "@/app/chat/running-processes-banner";
import { WorkerFileViewer } from "@/app/chat/worker-file-viewer";
import { ChatPinsContext, useChatPinsValue, useReportedPins } from "@/app/chat/chat-pins";
import { readerFileSource } from "@/lib/worker-file-cache";
import { CHAT_WINDOW_QUERY } from "../../../shared/chat-window";
import { cliHeadMoveRefusal } from "../../../shared/cli-binding";
import { DEFAULT_CONTEXT_WINDOW } from "../../../shared/model-catalog";
import { readerSessionPath } from "../../../shared/public-sessions";
import type { ChatSession } from "../../../shared/chat-session";
import { useLasting } from "@/platform-hooks/use-lasting";
import { historyUnavailableBanner } from "../../../shared/history-archive";
import { ChatNotLoaded } from "./chat-not-loaded";
import { TeamNotFound } from "./team-page";
import { readerSessionName, readsBranch, useReaderSessionInfo, type ReaderSessionInfo } from "./shared-session-info";
import { useReaderChatTitle } from "@/app/chat/chat-tab-title";
import { SharedSessionDriverBar } from "./shared-session-driver-bar";
import { GrantChips, GrantContextMeter, SharedSessionComposer, useGrantModel } from "./shared-session-composer";
import { useReaderPromptAccess } from "./prompt-access";
import type { ReaderPromptAccess } from "../../../contract";
import { shownSelectionOf, type ContextSelection } from "../../../shared/model-selection";
import { sessionTargetScopeKey } from "../../../shared/session-target";
import { AppLink } from "./team-ui";
import { apiErrorMessage } from "@/api/api-error";
import { useRouter } from "@richie-router/react";

/** `/t/<team>/s/<session>`: a session shared with the team, read-only, or prompted with its owner's prompt
 * access. One of the team's own chats opens on its own page, where every member writes. */
export function SharedSessionPage({ team, sessionId }: { team: string; sessionId: string }) {
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  if (userQuery.isLoading) return <div role="status" className="p-8 text-sm text-muted-foreground">Loading…</div>;
  if (userQuery.data?.status !== 200) return <div className="flex h-[100dvh] w-full flex-col pt-16"><Onboarding prompt="" onSuccess={() => void userQuery.refetch()} /></div>;
  return <SharedSession key={`${team}:${sessionId}`} team={team} sessionId={sessionId} viewerId={String(userQuery.data.payload.id)} />;
}

const NOT_SHARED = "This chat isn't shared with you, or isn't any more. Its owner can share it with you, or with a team you are in.";
/** A poll that failed is made again after 2.5 s: one alone says nothing. */
const RECONNECTING_NOTICE_MS = 4_000;

function SharedSession({ team, sessionId, viewerId }: { team: string; sessionId: string; viewerId: string }) {
  const infoQuery = useReaderSessionInfo(team, sessionId);
  const router = useRouter();
  const teamChat = infoQuery.info?.session.teamChat ? infoQuery.info.session.path : null;
  useEffect(() => {
    if (!teamChat) return;
    router.history.replace(`${teamChat}${window.location.search}${window.location.hash}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, [router, teamChat]);
  // The tab names the session as its header does, and says when its agent works.
  useReaderChatTitle(sessionId, infoQuery.info);
  // The reader's prompt access: never the owner's, who prompts in their own chat.
  const ownSession = !!infoQuery.info?.sourceSessionPath;
  const promptQuery = useReaderPromptAccess(team, sessionId, !!infoQuery.info && !ownSession);
  const promptAccess = !ownSession && promptQuery.data?.status === 200 ? promptQuery.data.payload : null;
  const sessionQuery = api.getTeamChatSession.useQuery({
    queryKey: [...teamChatSessionQueryKey(team, sessionId)],
    queryData: { params: { team, sessionId }, query: CHAT_WINDOW_QUERY },
    retry: false,
    // The chat's own transport keeps it current once it shows.
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchInterval: failedReadInterval(false),
  });
  // Shared with the reader while this page said it wasn't: the live updates bring its head, and the chat opens with it.
  const readable = !!infoQuery.info;
  const wasReadable = useRef(readable);
  const { isError: refused, refetch: reopen } = sessionQuery;
  useEffect(() => {
    if (readable && !wasReadable.current && refused) void reopen();
    wasReadable.current = readable;
  }, [readable, refused, reopen]);
  const refusal = [infoQuery.error, sessionQuery.error].find(isChatNotFoundError);
  if (refusal) {
    const message = apiErrorMessage(refusal, NOT_SHARED);
    return <TeamNotFound message={/not found/i.test(message) ? NOT_SHARED : message} />;
  }
  const failure = infoQuery.error ?? sessionQuery.error;
  if (failure) return <ChatNotLoaded error={failure} />;
  const info = infoQuery.info;
  if (!info || teamChat || sessionQuery.data?.status !== 200)
    return <div role="status" className="flex flex-1 items-center justify-center gap-2 p-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Opening the shared chat…</div>;
  return (
    <SharedChat
      team={team}
      sessionId={sessionId}
      session={sessionQuery.data.payload as ChatSession}
      info={info}
      onUnavailable={() => void infoQuery.refetch()}
      ownChatHref={info.sourceSessionPath}
      viewerId={viewerId}
      promptAccess={promptAccess}
      bar={(selection) => <SharedSessionDriverBar team={team} sessionId={sessionId} info={info} selection={selection} promptAccess={promptAccess} />}
    />
  );
}

/** The chat view without a composer: nothing on it changes the session or reaches a worker but the reads below. In the
 * composer's place, the driver bar says who drives the session and on which model, under the agent's open
 * questions, which wait as in the owner's chat, read-only (open-questions.tsx: a banner, and the Questions tab in the
 * sidebar or a dialog, where the reader steps through them and their options and the foot says who answers), the
 * session's queued and steered messages, read-only, its drafts, whose chips show them whole, and (below a large desktop)
 * the commands it runs and the plan it shows, read through the team.
 *
 * With the owner's prompt access the reader works in it as its owner does (use-chat-changes.ts): their composer stands in
 * the bar's place, with the drafts to change, send and discard, the transcript has Edit message and Continue from here,
 * and the queue its controls.
 *
 * On a large desktop the reader has the chat's sidebar, as its owner does: Plan, Commands (with their output, without Stop), Agents, Files,
 * Usage (the context and the cost) and the branch's Git and Code, read-only, all through the team.
 *
 * Below a large desktop the header's menu has what the sidebar has there: the branch's Git and Code open beside the
 * chat where the page has room for the side panel, and over it, the whole window, where it hasn't (a reader has no
 * pages for them); the sub-agents, the commands and the usage open in dialogs. On a phone all of them are tabs of the
 * chat's modal, as on its owner's.
 *
 * Its files open in the chat's side panel where the page has room (as in an owner's chat), in the sidebar's
 * File tab on a large desktop, and in a dialog elsewhere, with the team as source: the files its messages link, attach
 * and save, as they were recorded, through the team's content route.
 *
 * A published conversation's page (`/p/<session>`) is this chat too, read by anyone through
 * its public routes (`team` PUBLIC_READ_TEAM: a publication shows what a team member sees), with its own bar. */
export function SharedChat({ team, sessionId, session, info, onUnavailable, ownChatHref, bar, viewerId = null, promptAccess = null, opensAtStart = false, defaultTab = null }: {
  team: string;
  sessionId: string;
  session: ChatSession;
  info: ReaderSessionInfo;
  onUnavailable: () => void;
  /** The reader's own chat, when they are its owner reading it here: their messages read unlabelled, and they answer
   * its questions there. */
  ownChatHref: string | null;
  /** What stands where the owner's composer would: whose session it is and the model it runs on. */
  bar: (selection: ContextSelection | null) => ReactNode;
  /** The signed-in reader: what they wrote with prompt access reads "You". */
  viewerId?: string | null;
  /** The reader's prompt access (a member on the team's page, never a published
   * chat's reader): with a grant, their composer stands in the bar's place and they answer the agent's questions. */
  promptAccess?: ReaderPromptAccess | null;
  /** The chat opens at its first message rather than at its end (a published chat's page). */
  opensAtStart?: boolean;
  /** The tab a published chat's sidebar opens at by itself; null: only its strip shows. */
  defaultTab?: ChatSidebarTab | null;
}) {
  const ownerName = ownChatHref ? null : info.session.owner.name;
  // Nobody prompts an archived chat: the bar says so in the composer's place, as in its owner's chat.
  const promptGrant = (!info.session.archived && promptAccess?.grant) || null;
  const prompts = !!promptGrant;
  const access = useMemo<ChatAccess>(() => ({ readOnly: true, team, basePath: teamSessionsBasePath(team), ownerName, viewerId, prompts }), [team, ownerName, viewerId, prompts]);
  const files = useMemo(() => readerFileSource(team, ownerName), [team, ownerName]);
  const chat = useChat({ sessionId, session, team, ownerDisabled: promptAccess?.ownerDisabled });
  // An interrupted run that goes on by itself reads as work going on, as in its owner's chat.
  const agentWorking = chat.agentRunning || isRecoveringStatus(chat.state.status);
  const { activePanel, request, closePanel, sidebar, modal, room, setBranchless, setDefaultTab } = useChatSidePanel();
  // An account workspace chat has no branch, and a published chat may keep its own: no Git or Code, in the sidebar or
  // beside the chat.
  const branchless = !readsBranch(info);
  useEffect(() => {
    setBranchless(branchless);
    return () => setBranchless(false);
  }, [branchless, setBranchless]);
  // Before the sidebar is painted, so that it doesn't unfold afterwards.
  useLayoutEffect(() => {
    setDefaultTab(defaultTab);
    return () => setDefaultTab(null);
  }, [defaultTab, setDefaultTab]);
  const besideSidebar = sidebar !== null;
  // Without room for the side panel, the branch's Git or Code covers the chat until Close.
  const sheetView = !besideSidebar && !modal && room === false && request && isTeamBranchView(request.view) && !branchless ? request.view : null;
  // A teammate with prompt access has the owner's chat input (shared-session-composer.tsx): a phone's keyboard doesn't
  // cover it, and it folds while they scroll up the transcript, as the owner's does.
  const composerRef = useRef<HTMLDivElement>(null);
  useComposerKeyboardInset(composerRef);
  const composerCollapse = useCallback(() => (promptGrant ? composerCollapseHeight(composerRef.current) : 0), [promptGrant]);
  const { pageRef, detached, composerCollapsed, jumpToLatest, pauseFollowing, liveEnd } = useChatAutoScroll(sessionId, { composerCollapse, opensAtStart });
  // ⌘⇧F opens Search chat, as on the owner's chat.
  useSearchConversationShortcut();
  // A teammate reads the branch's Git and Code, never its Shell or Settings, which are its owner's: an address that
  // names one of them opens nothing; nor Git or Code where the reader has none.
  useEffect(() => {
    if (request && (request.view === "shell" || request.view === "settings" || (branchless && isTeamBranchView(request.view)))) closePanel();
  }, [branchless, closePanel, request]);
  // A link into the transcript (`?item=`, `?call=`: the session table's timeline on a teammate's session).
  const link = useTranscriptLink();
  const handleJumpToLatest = () => {
    chat.followHead();
    jumpToLatest();
  };
  // While its polls fail the chat stays as it was last read: a notice says so once that lasts.
  const reconnecting = useLasting(chat.connectionError !== null, RECONNECTING_NOTICE_MS);
  // A revoked share answers 404 to the next poll: the page then says so.
  const lastError = useRef<string | null>(null);
  useEffect(() => {
    if (chat.error && chat.error !== lastError.current && /not found/i.test(chat.error)) onUnavailable();
    lastError.current = chat.error;
  }, [chat.error, onUnavailable]);
  // Its pinned messages, as its owner's chat has them. A teammate with prompt access pins and unpins too, until it is
  // archived.
  const pins = useChatPinsValue(chat.state.pins, prompts ? chat.setMessagePinned : undefined);
  useReportedPins(chat.state.pins);
  const target = chat.state.target;
  const projectId = target.type === "project" ? target.projectId : undefined;
  const branchName = target.type === "project" ? target.branchName : undefined;
  const shownPlan = chat.state.shownPlan ?? null;
  // The context of its latest request, as the owner's composer meter has it: the Usage tab and its badge read it, and so
  // does a teammate's composer. Before a request measured it, it is as large as the model their messages run on.
  const tokenUsage = chat.state.conversation.tokenUsage;
  const stepId = chat.state.contextStepId ?? null;
  const resetId = chat.state.contextResetId ?? null;
  const grantModel = useGrantModel(team, sessionId, promptGrant?.model);
  const fallbackWindow = grantModel === undefined ? undefined : (grantModel?.contextWindow ?? DEFAULT_CONTEXT_WINDOW);
  const contextMeter = useMemo<SessionContextMeterState>(
    () => ({ sessionId, tokenUsage, fallbackWindow, stepId, resetId }),
    [sessionId, tokenUsage, fallbackWindow, stepId, resetId],
  );
  // Below a large desktop the commands it runs show above the driver bar, as above the owner's composer: read-only.
  const processReader = useMemo(() => ({ team, sessionId }), [team, sessionId]);
  // The branch's Git state as the team reads it, for the sidebar's Git badge and card (none for a workspace chat).
  const git = useTeamSessionGitButton((besideSidebar || modal?.open) && !branchless ? team : null, sessionId);
  // What prompt access changes in the chat. An agent may run it in a session of its own, which can't go back: the
  // transcript says so.
  const changes = useChatChanges({ sessionId, chat, headMoveRefusal: cliHeadMoveRefusal(chat.state.cliBinding, { forks: false }) });
  const agentBusy = chat.agentRunning || isAgentStartupStatus(chat.state.status) || chat.state.status.status === "waiting";
  const chatOwner = info.session.owner.name;
  const editing = useMemo<TeammateEditing | undefined>(
    () =>
      promptGrant
        ? {
            team,
            chips: <GrantChips team={team} sessionId={sessionId} ownerName={chatOwner} grant={promptGrant} />,
            context: <GrantContextMeter team={team} sessionId={sessionId} />,
          }
        : undefined,
    [chatOwner, promptGrant, sessionId, team],
  );
  const { editQueuedMessage, dequeueMessage, sendNowMessage, holdQueuedMessage, releaseQueuedMessage, moveQueuedMessage, movingQueuedMessage, saveDraft } = chat;
  const { sentWithChoices } = changes;
  const queueReader = useMemo(
    (): QueuedMessagesReader => ({
      team,
      sessionId,
      ownerName,
      viewerId,
      ...(editing
        ? {
            changes: {
              editQueuedMessage,
              dequeueMessage,
              // Send now continues a stopped chat, and asks whether the sessions stopped with it continue too.
              sendNowMessage: (id) => sentWithChoices((choices) => sendNowMessage(id, choices), { trigger: "send", confirmLabel: "Send now" }),
              holdQueuedMessage,
              releaseQueuedMessage,
              moveQueuedMessage,
              movingQueuedMessage,
              editing: { sessionId, target, sessionWorkerLabel: null, workerFixed: false, teammate: editing, saveDraft },
            },
          }
        : {}),
    }),
    [dequeueMessage, editQueuedMessage, editing, holdQueuedMessage, moveQueuedMessage, movingQueuedMessage, ownerName, releaseQueuedMessage, saveDraft, sendNowMessage, sentWithChoices, sessionId, target, team, viewerId],
  );
  const displayName = readerSessionName(info);
  const sidebarReader = useMemo(() => ({ team, ownerName, displayName, git }), [team, ownerName, displayName, git]);
  // The model and effort it runs on, for the driver bar: its latest message's, as the owner's composer chip shows them.
  const headContext = chat.headNode?.context;
  const selection = useMemo(() => (headContext ? shownSelectionOf(headContext) : null), [headContext]);
  // The open requests: the transcript's forms learn which are open (an open question's card shows it in the Questions
  // tab, a closed one says so), and the tab shows the open questions. The queue a reader gets (`sharedChatSession`) holds
  // the owner's replies not yet delivered: their questions leave the tab as soon as a reply is queued, as in the owner's
  // chat. With prompt access the reader replies too, on the model and worker of their grant.
  const { answerQuestions, provideEnvironment, dismissRequest } = changes;
  const replyChips = editing?.chips;
  const pendingRequests = useMemo(
    (): PendingRequests => ({
      open: chat.state.pendingRequests ? new Map(chat.state.pendingRequests.map((request) => [request.toolCallId, request])) : null,
      replied: queuedReplies(chat.state.queuedMessages),
      ...(replyChips ? { dismiss: dismissRequest, replyChips } : {}),
    }),
    [chat.state.pendingRequests, chat.state.queuedMessages, dismissRequest, replyChips],
  );
  // Its environment requests show their form where the agent asked, which a banner above the composer leads to.
  const environmentRequests = useMemo(() => (chat.state.pendingRequests ?? []).filter((request) => request.kind === "credentials"), [chat.state.pendingRequests]);
  const { onRevealReady, revealToolCall } = useToolCallReveal();
  const questionRequests = useMemo(
    () => (chat.state.pendingRequests ?? []).filter((request) => request.kind === "question" && !pendingRequests.replied.has(request.toolCallId)),
    [pendingRequests.replied, chat.state.pendingRequests],
  );
  const openQuestions = useOpenQuestions(questionRequests, chat.caughtUp);
  // Who answers the questions, in the tab's foot: the owner; reading their own session here, the owner in their chat.
  const questionsNote = ownChatHref ? (
    <>
      Read-only here.{" "}
      <AppLink href={ownChatHref} className="font-medium text-foreground underline underline-offset-2 hover:text-primary">
        Answer in your chat
      </AppLink>
    </>
  ) : promptAccess?.prompters.length ? (
    <>
      <span className="font-medium text-foreground">{info.session.owner.name}</span> answers, or someone with prompt access.
    </>
  ) : (
    <>
      Only <span className="font-medium text-foreground">{info.session.owner.name}</span> answers.
    </>
  );

  return (
    <section className="relative flex h-full flex-1 items-stretch">
      <div className="flex min-h-full min-w-0 flex-1 flex-col">
        <div className="flex min-h-full w-full flex-1 flex-col">
          <ChatAccessContext.Provider value={access}>
            <ChatBlockedContext.Provider value={isBlockedStatus(chat.state.status)}>
            <WorkerFileViewer key={sessionId} sessionId={sessionId} chatHref={readerSessionPath(team, sessionId)} presentation="panel" source={files}>
              <SessionContextMeterProvider value={contextMeter}>
              <OpenQuestionsContext.Provider value={openQuestions.value}>
              <PendingRequestsContext.Provider value={pendingRequests}>
              <ChatPinsContext.Provider value={pins}>
              <div ref={pageRef} className="chat-page flex h-full min-w-0 flex-1 flex-col">
                <div className="chat-transcript flex-1 pb-2">
                  <Suspense fallback={<div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}>
                    <ChatUI
                      isConnecting={chat.isConnecting}
                      messageGroups={chat.messageGroups}
                      streamingText={chat.streamingText}
                      streamingToolCalls={chat.streamingToolCalls}
                      toolProgressByCallId={chat.toolProgressByCallId}
                      streaming={chat.state.streaming}
                      projectId={projectId}
                      sessionId={sessionId}
                      branchName={branchName}
                      target={target}
                      handleSubmitEnvValues={provideEnvironment}
                      onRevealReady={onRevealReady}
                      agentRunning={agentWorking}
                      status={chat.state.status}
                      headNode={chat.headNode}
                      headMovedBy={chat.state.headMovedBy}
                      items={chat.items}
                      responses={chat.responses}
                      outline={chat.outline}
                      pathActive={chat.pathActive}
                      pathPinned={chat.pathPinned}
                      pathLeafId={chat.pathLeafId}
                      onLoadHistoryRange={chat.loadHistoryRange}
                      onLoadHistorySection={chat.loadHistorySection}
                      onWatchView={chat.watchView}
                      onLoadItemBodies={chat.loadItemBodies}
                      onSelectBranch={chat.selectBranch}
                      onKeepBranch={chat.keepBranch}
                      onShowSearchResult={chat.showSearchResult}
                      onSearchStart={pauseFollowing}
                      liveEnd={liveEnd}
                      onFindToolCall={chat.findToolCallItem}
                      onFindNode={chat.findNodeItem}
                      link={link}
                      onMoveConversationHead={prompts ? changes.moveHead : undefined}
                      onDeleteContent={prompts ? chat.deleteContent : undefined}
                      onEditUserMessage={prompts ? changes.editMessage : undefined}
                      onLoadEditChoices={prompts ? changes.loadEditChoices : undefined}
                      cliBinding={prompts ? chat.state.cliBinding : undefined}
                      // A turn owns the head it started from, also while it starts or waits.
                      branchActionPending={chat.branchActionPending || agentBusy}
                      teammate={editing}
                    />
                  </Suspense>
                </div>
                {chat.error && !/not found/i.test(chat.error) ? (
                  <p role="alert" className="mx-auto w-full max-w-2xl px-4 pb-4 text-xs text-destructive">{chat.error}</p>
                ) : null}
                {/* It covers the page's bottom: a message editor's `@` list keeps clear of it (mention-list-placement.ts). */}
                <div ref={composerRef} className="chat-composer" data-page-cover="bottom" data-collapsed={promptGrant && composerCollapsed ? "" : undefined}>
                  {(detached || chat.showsOtherBranch) && (
                    <div className="chat-scroll-to-latest absolute inset-x-0 bottom-full flex justify-center pb-4">
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        className="pointer-events-auto rounded-full border-border/70 bg-background/95 shadow-lg backdrop-blur"
                        onClick={handleJumpToLatest}
                        aria-label="Scroll to latest messages"
                        title="Jump to live chat"
                      >
                        <ArrowDownIcon className="size-4" />
                      </Button>
                    </div>
                  )}
                  {/* The driver bar is one line: it keeps less space under it than a composer does. A teammate's
                      composer keeps the owner's (chat.tsx). */}
                  <div className={cn("chat-column pointer-events-auto mx-auto space-y-2 px-4", promptGrant ? "pb-8 md:pb-10" : "pb-4 md:pb-6")}>
                    {/* The agent's requests, where the owner's chat has them: read-only, or answered by a teammate
                        with prompt access (as the owner, on the model and worker of their grant, which the reply's chips
                        show locked). An MCP server's request stays the owner's. */}
                    {promptGrant ? <PendingRequestsBanner requests={environmentRequests} replied={pendingRequests.replied} sessionId={sessionId} draftScope={sessionTargetScopeKey(target)} onShow={revealToolCall} /> : null}
                    {promptGrant ? (
                      <OpenQuestions
                        controller={openQuestions}
                        items={chat.state.conversation.responses}
                        loadToolCallItem={chat.loadToolCallItem}
                        projectId={`team:${team}`}
                        sessionId={sessionId}
                        team={team}
                        replyChips={editing}
                        onSubmit={(toolCallId, questions, reply) =>
                          answerQuestions({
                            pendingQuestions: questions,
                            responses: reply.responses,
                            toolCallId,
                            additionalNotes: reply.notes,
                            // Uploaded through the team before the reply goes (the panel's `team`).
                            attachments: reply.attachments,
                            target: null,
                            optimisticResponseId: reply.optimisticResponseId,
                          })
                        }
                        onDismiss={(toolCallId, dismissal) =>
                          dismissRequest({
                            toolCallId,
                            quiet: dismissal.mode === "quiet",
                            target: null,
                            optimisticResponseId: dismissal.optimisticResponseId,
                          })
                        }
                      />
                    ) : (
                      <OpenQuestions
                        readOnly={{ note: questionsNote }}
                        controller={openQuestions}
                        items={chat.state.conversation.responses}
                        loadToolCallItem={chat.loadToolCallItem}
                        sessionId={sessionId}
                      />
                    )}
                    {/* Below a large desktop, what the sidebar's Plan and Commands show there: the commands it runs, read-only (their
                        output a click away, without Stop), and the plan it shows, one of its own files. */}
                    {besideSidebar ? null : <RunningProcessesBanner sessionId={sessionId} reader={processReader} />}
                    {shownPlan && !besideSidebar ? <PlanBanner sessionId={sessionId} team={team} path={shownPlan} agentRunning={agentWorking} /> : null}
                    {/* Its queued and steered messages, as its owner's composer lists them, read-only without prompt access. */}
                    <QueuedMessages state={chat.state} reader={queueReader} />
                    {reconnecting ? (
                      <ChatBanner type="warning" role="status" message={historyUnavailableBanner(chat.connectionError) ?? "Reconnecting… What shows may be out of date."} />
                    ) : null}
                    {promptGrant && editing ? (
                      <SharedSessionComposer
                        team={team}
                        sessionId={sessionId}
                        ownerName={chatOwner}
                        viewerId={viewerId}
                        grant={promptGrant}
                        // A teammate who writes follows the answer, as the owner does (chat.tsx).
                        chat={{ ...chat, handleSendMessage: (payload) => (liveEnd.followOnceInSight(), chat.handleSendMessage(payload)) }}
                        draftActions={changes.draftActions}
                        editing={editing}
                      />
                    ) : (
                      <>
                        {/* Its drafts, to read. An archived chat shows none, to its owner either. */}
                        {info.session.archived ? null : <DraftsBanner drafts={chat.state.drafts ?? []} sessionId={sessionId} reader={{ ownerName, viewerId }} />}
                        {bar(selection)}
                      </>
                    )}
                  </div>
                </div>
              </div>
              {/* On a large desktop, the sidebar's strip and its conversation's tabs, read through the team, inside the
                  context meter's provider and the file viewer, as the owner's chat renders them. */}
              <ChatSidebarTabs sessionId={sessionId} target={target} planPath={shownPlan} agentRunning={agentWorking} questions={openQuestions.badge} reader={sidebarReader} />
              {changes.dialog}
              </ChatPinsContext.Provider>
              </PendingRequestsContext.Provider>
              </OpenQuestionsContext.Provider>
              </SessionContextMeterProvider>
            </WorkerFileViewer>
            </ChatBlockedContext.Provider>
          </ChatAccessContext.Provider>
        </div>
      </div>
      {/* The sidebar on a large desktop, with the branch's Git and Code read through the team; elsewhere its previewed files
          and those two views beside the chat, where the page has room, or on a phone in the modal. */}
      {sidebar ? (
        <ChatSidebar
          // A chat without a project has no branch: no Git or Code, also while a tab this browser remembers from another
          // chat names one before the sidebar learns it is branchless (`setBranchless`).
          branchView={(view) => (!branchless && (view === "git" || view === "code") ? <TeamBranchViewPanel key={view} view={view} team={team} sessionId={sessionId} placement="sidebar" /> : null)}
        />
      ) : modal ? (
        <ChatSidebarModal
          branchView={(view) => (!branchless && (view === "git" || view === "code") ? <TeamBranchViewPanel key={view} view={view} team={team} sessionId={sessionId} placement="modal" /> : null)}
        />
      ) : activePanel === "file" ? (
        <ChatFilePanelAside />
      ) : (activePanel === "git" || activePanel === "code") && !branchless ? (
        <ChatSidePanelAside panel={activePanel} label={`${BRANCH_VIEW_NAMES[activePanel]} panel`}>
          <TeamBranchViewPanel view={activePanel} team={team} sessionId={sessionId} placement="panel" />
        </ChatSidePanelAside>
      ) : sheetView ? (
        <TeamBranchViewSheet key={sheetView} view={sheetView} team={team} sessionId={sessionId} />
      ) : null}
    </section>
  );
}

