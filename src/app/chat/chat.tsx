import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownIcon } from "lucide-react";
import { useNavigate } from "@richie-router/react";
import { api, client } from "@/api/client";
import { Button } from "@/components/ui/button";
import type { ChatSession } from "../../../shared/chat-session";
import { WorkerFileViewer } from "./worker-file-viewer";
import { useChatCodeLinks } from "./use-chat-code-links";
import { ChatUI } from "./chat-ui";
import { TransferProgressProvider } from "./transfer-progress";
import { Prompt } from "./prompt";
import type { AvailableArtifact } from "./composer";
import { ListedArtifactsFolderContext, type ListedArtifactsFolder } from "./use-artifact-upload";
import { useChat } from "./use-chat";
import type { SessionTarget } from "../../../shared/session-target";
import { isWorkspaceRemediationMode } from "../../../shared/workspace-remediation";
import { navigateToChatSession, getChatSessionHref } from "./session-navigation";
import { isAgentStartupStatus, isRecoveringStatus } from "./agent-start-status";
import { composerCollapseHeight, useChatAutoScroll } from "./use-chat-auto-scroll";
import { useTranscriptLink } from "./transcript-link";
import { AgentNotificationDialog, useAgentNotificationLink } from "./agent-notification-dialog";
import { useComposerKeyboardInset } from "./use-composer-keyboard-inset";
import { chatSessionQueryOptions } from "./chat-session-registry";
import { PendingRequestsBanner, PendingRequestsContext, queuedReplies, type PendingRequests, type RevealOutcome } from "./pending-requests";
import { OpenQuestions, OpenQuestionsContext, useOpenQuestions } from "./open-questions";
import { sessionTargetScopeKey } from "../../../shared/session-target";
import { chatIsSettled, PromptTargetContext, promptTargetFields, type ComposerChoice, type PromptTarget, type PromptTargetDefaults } from "./prompt-target";
import { SessionContextMeterProvider, type SessionContextMeterState } from "./context-panel";
import { selectedModelContextWindow } from "./context-window";
import type { DraftActions } from "./drafts-banner";
import { WorkerFileLinkContext } from "@/components/ui/worker-file-link-context";
import { ARCHIVED_OWNER, ARCHIVED_SESSION_OWNER, ChatAccessContext } from "./chat-access";
import { ArchivedComposerNotice } from "@/app/archive/archived-branch-notices";
import { ArchivedSessionNotice } from "@/app/archive/session-archive";
import { useArchivedBranch } from "@/app/archive/use-archive";
import { apiErrorMessage } from "@/api/api-error";
import { refreshChatLists } from "@/app/components/ChatActionsMenu";
import { useBranchSwitchConfirm, type BranchSwitchDecision } from "./branch-switch-confirm";
import type { MessageEdit } from "./edited-message";
import type { ContinueChoicePlan, ContinueChoices } from "../../../shared/session-choices";
import { choiceRefusalOf } from "../../../shared/chat-session-client";
import { useContinueWithChoices, type ContinueTrigger } from "./session-choices-ui";
import { cliHeadMoveRefusal } from "../../../shared/cli-binding";
import { useSearchConversationShortcut } from "./chat-search-state";
import { ChatSidebarTabs } from "./chat-sidebar/chat-sidebar-tabs";
import { ChatPinsContext, useChatPinsValue, useReportedPins } from "./chat-pins";
import { PromptAccessBanner } from "@/app/teams/prompt-access-banner";

export function Chat({
  sessionId,
  session,
  optimisticUserMessage,
}: {
  sessionId: string;
  session: ChatSession;
  optimisticUserMessage?: { prompt: string; optimisticResponseId: string };
}) {
  // The composer's models and current choice of model and worker:
  // answers to the agent's requests and MCP App messages start from it, each
  // with selectors of its own.
  const [composerChoice, setComposerChoice] = useState<ComposerChoice | null>(null);
  const {
    messageGroups,
    streamingText,
    agentRunning,
    error,
    clearError,
    reportError,
    connectionError,
    errorEventCount,
    freshContextFailure,
    state,
    streamingToolCalls,
    toolProgressByCallId,
    handleSubmitAnswers,
    handleSubmitEnvValues,
    handleDismissRequest,
    dispatch,
    isConnecting,
    editQueuedMessage,
    dequeueMessage,
    sendNowMessage,
    holdQueuedMessage,
    releaseQueuedMessage,
    moveQueuedMessage,
    movingQueuedMessage,
    readContinueChoices,
    readStopChoices,
    handleSendMessage,
    handleStop,
    handleResume,
    headNode,
    // Windowed history
    historyRows,
    pathLeafId,
    pathActive,
    pathPinned,
    showsOtherBranch,
    outline,
    responses,
    loadHistoryRange,
    loadItemBodies,
    findToolCallItem,
    findNodeItem,
    loadToolCallItem,
    selectBranch,
    showSearchResult,
    followHead,
    // Branch navigation
    activePath,
    moveConversationHead,
    forkConversation,
    editUserMessage,
    branchActionPending,
    // The conversation's drafts
    saveDraft,
    discardDraft,
    sendDraft,
    setMessagePinned,
  } = useChat({
    sessionId,
    session,
    optimisticUserMessage,
  });

  const navigate = useNavigate();

  const sessionData = api.getChatSession.useSuspenseQuery(chatSessionQueryOptions(sessionId));
  const resolvedTarget = sessionData.data.status === 200 ? (sessionData.data.payload.target as SessionTarget) : null;
  if (!resolvedTarget) {
    throw new Error("Failed to load the chat");
  }
  const target = resolvedTarget;
  const projectId = target.type === "project" ? target.projectId : undefined;
  const branchName = target.type === "project" ? target.branchName : undefined;
  // An archived branch's conversation is read-only: no
  // composer, draft, edit, rewind or fork, and nothing answers its requests.
  const archivedBranch = useArchivedBranch(projectId, branchName);
  const archived = !!archivedBranch;
  // Links to the checkout's text files open in the Code panel, at their lines.
  const codeLinks = useChatCodeLinks(projectId, branchName);
  // ⌘⇧F opens Search chat.
  useSearchConversationShortcut();
  // So is an archived conversation, but for a fork, a
  // conversation of its own: its notice takes the composer's place, with
  // Unarchive, which brings the composer back with its draft.
  const sessionArchive = sessionData.data.status === 200 ? (sessionData.data.payload.archive ?? null) : null;
  const readOnly = archived || !!sessionArchive;
  // Its pinned messages, which the transcript marks and the Pinned list leads to. Archived, it keeps them as they are.
  const pins = useChatPinsValue(state.pins, readOnly ? undefined : setMessagePinned);
  useReportedPins(state.pins);

  // A phone's keyboard must not cover the composer while the transcript scrolls.
  const composerRef = useRef<HTMLDivElement>(null);
  useComposerKeyboardInset(composerRef);
  // How much collapsing the phone's composer (composer.css) would shorten the page.
  const composerCollapse = useCallback(() => composerCollapseHeight(composerRef.current), []);
  const { pageRef, detached, composerCollapsed, jumpToLatest, pauseFollowing, liveEnd } = useChatAutoScroll(sessionId, { composerCollapse });
  // A link into the transcript (`?item=`, `?call=`: the session table's timeline), shown once the transcript is there.
  const link = useTranscriptLink();
  // A link from an agent notification email or phone push (`?notification=<id>`), shown in a modal over the chat.
  const notificationLink = useAgentNotificationLink();
  // The latest items may not be loaded (another branch or an older page is shown).
  const handleJumpToLatest = useCallback(() => {
    followHead();
    jumpToLatest();
  }, [followHead, jumpToLatest]);
  const [availableArtifacts, setAvailableArtifacts] = useState<AvailableArtifact[]>([]);
  // The worker whose folder that list is, from the latest answer; null until it came, and when it lists nothing.
  const [listedWorker, setListedWorker] = useState<string | null>(null);
  const listedFolder = useMemo<ListedArtifactsFolder | null>(
    // The agent may add files while it works: the list is asked again once it stops.
    () => (listedWorker && !agentRunning ? { workerLabel: listedWorker, filenames: availableArtifacts.map((artifact) => artifact.filename) } : null),
    [agentRunning, availableArtifacts, listedWorker],
  );
  const agentExecutionActive = agentRunning || isAgentStartupStatus(state.status) || state.status.status === "waiting";
  // What the transcript and the sidebar show as work going on; the composer reads an interrupted run by its status.
  const agentWorking = agentExecutionActive || isRecoveringStatus(state.status);
  // Inputs that continue the chat from a control without room for a popover ask, in a dialog, what the server refused
  // them for leaving open; a rollback asks before it moves.
  const { run: continueWithChoices, ask: askContinueChoices, dialog: continueChoiceDialog } = useContinueWithChoices(sessionId);
  /** Sends with what the dialog chose; a cancelled dialog leaves the form as it is. */
  const sentWithChoices = useCallback(
    async (action: (choices?: ContinueChoices) => Promise<unknown>, options: { trigger: ContinueTrigger; confirmLabel: string }) => {
      if (!(await continueWithChoices(action, options))) throw new Error("Not sent: choose how continuing this chat goes to send it.");
    },
    [continueWithChoices],
  );
  const draftActions = useMemo(
    (): DraftActions => ({
      save: (draft, content) => saveDraft({ id: draft.id, expectedRevision: draft.revision, ...content }),
      send: async (draft, delivery) => {
        await sentWithChoices(
          (choices) => sendDraft({ id: draft.id, revision: draft.revision, ...(delivery ? { delivery } : {}), ...(choices ? { choices } : {}) }),
          { trigger: "send", confirmLabel: "Send" },
        );
      },
      discard: (draft) => discardDraft(draft),
    }),
    [discardDraft, saveDraft, sendDraft, sentWithChoices],
  );
  // The transfer banner above the composer scrolls to the call that started a
  // transfer, and the requests banner's Answer to a request's form,
  // learning whether the transcript could show it.
  const revealToolCall = useRef<((toolCallId: string, pulse?: boolean) => Promise<RevealOutcome>) | null>(null);
  const handleRevealReady = useCallback((reveal: ((toolCallId: string, pulse?: boolean) => Promise<RevealOutcome>) | null) => {
    revealToolCall.current = reveal;
  }, []);
  const handleRevealToolCall = useCallback(
    (toolCallId: string, pulse?: boolean): Promise<RevealOutcome> => revealToolCall.current?.(toolCallId, pulse) ?? Promise.resolve("unavailable"),
    [],
  );
  const handleShowNotificationInChat = useCallback(
    (toolCallId: string) => {
      void handleRevealToolCall(toolCallId, true);
    },
    [handleRevealToolCall],
  );
  // Requests to the user: answerable whatever the agent does, until
  // answered or dismissed. The agent's questions wait in the Questions tab (the
  // sidebar's on a large desktop, a dialog below it), with a banner above the
  // composer (open-questions.tsx); its other requests are answered in the
  // transcript and listed above the composer.
  const dismissRequest = useCallback(
    (options: Parameters<typeof handleDismissRequest>[0]) =>
      options.quiet ? handleDismissRequest(options) : sentWithChoices((choices) => handleDismissRequest({ ...options, ...(choices ? { choices } : {}) }), { trigger: "reply", confirmLabel: "Dismiss" }),
    [handleDismissRequest, sentWithChoices],
  );
  const pendingRequests = useMemo((): PendingRequests => ({
    open: state.pendingRequests ? new Map(state.pendingRequests.map((request) => [request.toolCallId, request])) : null,
    replied: queuedReplies(state.queuedMessages),
    dismiss: dismissRequest,
  }), [dismissRequest, state.pendingRequests, state.queuedMessages]);
  const questionRequests = useMemo(
    () => (state.pendingRequests ?? []).filter((request) => request.kind === "question" && !pendingRequests.replied.has(request.toolCallId)),
    [pendingRequests.replied, state.pendingRequests],
  );
  const otherRequests = useMemo(() => (state.pendingRequests ?? []).filter((request) => request.kind !== "question"), [state.pendingRequests]);
  const openQuestions = useOpenQuestions(questionRequests);

  const { confirmBranchSwitch, branchSwitchDialog, branchSwitchChecking } = useBranchSwitchConfirm({
    sessionId,
    hasBranchHistory: Boolean(state.hasBranchHistory),
  });

  // A conversation a CLI agent runs in its own session can't move its head: that session holds exactly the
  // conversation's history, and it can't go back. The transcript disables Continue from here and Edit message and says
  // why; Fork stays.
  const headMoveRefusal = cliHeadMoveRefusal(state.cliBinding);

  // Continue from here asks what a rollback decides: the branch the conversation
  // was on there and the subagents started after it, in a dialog, before anything moves.
  const handleMoveConversationHead = useCallback(
    async (nodeId: string) => {
      if (headMoveRefusal) {
        reportError(headMoveRefusal);
        return;
      }
      let plan: ContinueChoicePlan;
      try {
        plan = await readContinueChoices("head", nodeId);
      } catch (cause) {
        reportError(apiErrorMessage(cause, "Could not check what continuing from here does"));
        return;
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        const choices = await askContinueChoices(plan, { sessionId, trigger: "rollback", confirmLabel: "Continue from here" });
        if (!choices) return;
        try {
          const moved = await moveConversationHead(nodeId, choices);
          if (moved && choices.branch === "switch" && plan.branch && target.type === "project") {
            void refreshChatLists(target);
            void refreshChatLists({ ...target, branchName: plan.branch.nodeBranch });
          }
          return;
        } catch (cause) {
          // A choice that appeared meanwhile: ask it.
          const refusal = choiceRefusalOf(cause);
          if (!refusal || "workingSubagents" in refusal.choices) return;
          plan = refusal.choices;
        }
      }
    },
    [askContinueChoices, headMoveRefusal, moveConversationHead, readContinueChoices, reportError, sessionId, target],
  );

  const handleForkConversation = useCallback(
    async (nodeId: string) => {
      let decision: BranchSwitchDecision;
      try {
        decision = await confirmBranchSwitch("fork", nodeId);
      } catch (cause) {
        reportError(apiErrorMessage(cause, "Could not check the branch at that point in the chat"));
        return;
      }
      if (!decision.proceed) return;
      const forked = await forkConversation(nodeId, decision.branchName);
      if (forked) {
        void refreshChatLists(forked.target);
        navigateToChatSession(navigate, forked.target, forked.sessionId);
      }
    },
    [confirmBranchSwitch, forkConversation, navigate, reportError],
  );

  const handleEditUserMessage = useCallback(
    async (nodeId: string, edit: MessageEdit): Promise<"sent" | "cancelled" | "failed"> => {
      if (headMoveRefusal) {
        reportError(headMoveRefusal);
        return "failed";
      }
      const node = state.conversation.responses[nodeId];
      if (!node || node.type !== "user_message") {
        reportError("The message is no longer available to edit");
        return "failed";
      }
      // What sending it decides was asked in its Send's popover; a refusal for a
      // choice that appeared meanwhile goes back to the editor, which asks it.
      const sent = await editUserMessage(nodeId, edit, edit.choices);
      const plan = editPlans.current.get(nodeId);
      if (sent && edit.choices?.branch === "switch" && plan?.branch && target.type === "project") {
        void refreshChatLists(target);
        void refreshChatLists({ ...target, branchName: plan.branch.nodeBranch });
      }
      return sent ? "sent" : "failed";
    },
    [editUserMessage, headMoveRefusal, reportError, state.conversation.responses, target],
  );
  // What sending an edit of a message asks: from the edited message's parent, where its new branch starts.
  const editPlans = useRef(new Map<string, ContinueChoicePlan>());
  const loadEditChoices = useCallback(
    async (nodeId: string) => {
      const plan = await readContinueChoices("message", state.conversation.responses[nodeId]?.parent ?? null);
      editPlans.current.set(nodeId, plan);
      return plan;
    },
    [readContinueChoices, state.conversation.responses],
  );

  // A `ui/message` from an MCP App view, after the user confirmed it: sent as
  // the user's message on the model and worker its confirmation shows,
  // queued behind a busy agent like any other message.
  const handleAppMessage = useCallback(
    async (text: string, target: PromptTarget | null) => {
      const optimisticResponseId = crypto.randomUUID();
      await sentWithChoices(
        (choices) => handleSendMessage({
          message: text,
          ...promptTargetFields(target),
          optimisticResponseId,
          ...(agentExecutionActive ? { delivery: "queue" as const } : {}),
          ...(choices ? { choices } : {}),
        }),
        { trigger: "send", confirmLabel: "Send" },
      );
    },
    [agentExecutionActive, handleSendMessage, sentWithChoices],
  );
  const submitEnvValues = useCallback(
    (options: Parameters<typeof handleSubmitEnvValues>[0]) =>
      sentWithChoices((choices) => handleSubmitEnvValues({ ...options, ...(choices ? { choices } : {}) }), { trigger: "reply", confirmLabel: "Save" }),
    [handleSubmitEnvValues, sentWithChoices],
  );
  // What prompts sent outside the composer start from, and whether a
  // prompt naming another worker moves the chat first (it isn't running) or
  // when the agent reads it.
  const chatSettled = chatIsSettled(state);
  const workerFixed = isWorkspaceRemediationMode(state.fixedMode);
  const promptTargets = useMemo<PromptTargetDefaults | null>(
    () =>
      composerChoice
        ? {
            providers: composerChoice.providers,
            modelNote: composerChoice.note,
            composer: { selection: composerChoice.selection, workerLabel: composerChoice.workerLabel },
            chatWorkerLabel: state.workerLabel,
            chatSettled,
            workerFixed,
            moveLock: composerChoice.moveLock,
            shellBranch: projectId && branchName ? { projectId, branchName } : null,
          }
        : null,
    [branchName, chatSettled, composerChoice, projectId, state.workerLabel, workerFixed],
  );
  // The composer's context meter, for the editors of the draft and of queued messages and the large desktop's
  // Usage tab, with the composer's fallback window: its selected model's, until a request measured one.
  const tokenUsage = state.conversation.tokenUsage;
  const fallbackWindow = composerChoice ? selectedModelContextWindow(composerChoice.providers, composerChoice.selection) : undefined;
  const contextMeter = useMemo<SessionContextMeterState>(
    () => ({ sessionId, tokenUsage, fallbackWindow, stepId: state.contextStepId, resetId: state.contextResetId }),
    [sessionId, tokenUsage, fallbackWindow, state.contextStepId, state.contextResetId],
  );

  // Fetch available artifacts: on the conversation's worker, so none for an
  // archived branch's, which no worker holds a checkout of, and none before
  // the conversation has a worker (a new chat, until its first prompt picks
  // one). They are listed again once it has one, and when it moves to another
  // worker. While its worker is away (offline, or removed) there is nothing to
  // list, and the answer says so (`unavailable`): what was listed last stays.
  const chatWorkerLabel = state.workerLabel;
  const latestListing = useRef(0);
  const refreshArtifacts = useCallback(async () => {
    const listing = ++latestListing.current;
    setListedWorker(null);
    if (archived || !chatWorkerLabel) {
      setAvailableArtifacts([]);
      return;
    }
    try {
      const response = await client.listArtifacts({ params: { sessionId } });
      // An older listing's answer never takes a newer one's place.
      if (listing === latestListing.current && response.status === 200 && !response.payload.unavailable) {
        setAvailableArtifacts(response.payload.artifacts ?? []);
        setListedWorker(chatWorkerLabel);
      }
    } catch {
      // Ignore errors - artifacts are optional
    }
  }, [sessionId, archived, chatWorkerLabel]);

  // Refresh artifacts on mount, when agent state changes and when a draft
  // (which uploads its files) is saved, sent or discarded.
  const draftRevisions = (state.drafts ?? []).map((draft) => `${draft.id}.${draft.revision}`).join(",");
  useEffect(() => {
    refreshArtifacts();
  }, [refreshArtifacts, agentRunning, draftRevisions]);

  const transcript = (
    <ChatUI
      isConnecting={isConnecting}
      messageGroups={messageGroups}
      streamingText={streamingText}
      streamingToolCalls={streamingToolCalls}
      toolProgressByCallId={toolProgressByCallId}
      streaming={state.streaming}
      projectId={projectId}
      sessionId={sessionId}
      branchName={branchName}
      target={target}
      handleSubmitEnvValues={submitEnvValues}
      agentRunning={agentWorking}
      status={state.status}
      activePath={activePath}
      headNode={headNode}
      historyRows={historyRows}
      responses={responses}
      outline={outline}
      pathActive={pathActive}
      pathPinned={pathPinned}
      pathLeafId={pathLeafId}
      onLoadHistoryRange={loadHistoryRange}
      onLoadItemBodies={loadItemBodies}
      onSelectBranch={selectBranch}
      onShowSearchResult={showSearchResult}
      onSearchStart={pauseFollowing}
      liveEnd={liveEnd}
      onFindToolCall={findToolCallItem}
      onFindNode={findNodeItem}
      onRevealReady={handleRevealReady}
      link={link}
      // The same functions from render to render, as every one here is: the transcript's rows render again with them.
      onMoveConversationHead={readOnly ? undefined : handleMoveConversationHead}
      onForkConversation={archived ? undefined : handleForkConversation}
      onEditUserMessage={readOnly ? undefined : handleEditUserMessage}
      onLoadEditChoices={readOnly ? undefined : loadEditChoices}
      cliBinding={state.cliBinding}
      branchActionPending={branchActionPending || branchSwitchChecking}
      sessionWorkerLabel={state.workerLabel}
      workerFixed={isWorkspaceRemediationMode(state.fixedMode)}
      artifacts={availableArtifacts}
      onAppMessage={handleAppMessage}
    />
  );

  return (
    <TransferProgressProvider key={sessionId} sessionId={sessionId}>
      {/* Worker file previews for the transcript, and artifact previews for the composer too: in the side panel on wide screens, in the sidebar's File tab on a large desktop. */}
      <WorkerFileViewer key={sessionId} sessionId={sessionId} chatHref={getChatSessionHref(target, sessionId)} presentation="panel" codeLinks={codeLinks}>
      {/* What prompts outside the composer start from: the request panels, MCP App messages, message editors. */}
      <PromptTargetContext.Provider value={promptTargets}>
      {/* What the page knows of the chat's folder, for the uploads of all of them. */}
      <ListedArtifactsFolderContext.Provider value={listedFolder}>
      <SessionContextMeterProvider value={contextMeter}>
      <OpenQuestionsContext.Provider value={openQuestions.value}>
      <main aria-label="Chat" ref={pageRef} className="chat-page flex min-w-0 flex-col h-full flex-1">
        <section aria-label="Chat transcript" className="chat-transcript flex-1 pb-2">
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-12 mx-auto">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
              </div>
            }
          >
              <PendingRequestsContext.Provider value={pendingRequests}>
              <ChatPinsContext.Provider value={pins}>
              {archived ? (
                <ChatAccessContext.Provider value={ARCHIVED_OWNER}>{transcript}</ChatAccessContext.Provider>
              ) : sessionArchive ? (
                <ChatAccessContext.Provider value={ARCHIVED_SESSION_OWNER}>{transcript}</ChatAccessContext.Provider>
              ) : (
                transcript
              )}
              </ChatPinsContext.Provider>
              </PendingRequestsContext.Provider>
          </Suspense>
        </section>

        {/* It covers the page's bottom: a message editor's `@` list keeps clear of it (data-page-cover, mention-list-placement.ts). */}
        <div ref={composerRef} className="chat-composer" data-page-cover="bottom" data-collapsed={composerCollapsed ? "" : undefined}>
          {/* Also from another branch, which may be too short to scroll away from. */}
          {(detached || showsOtherBranch) && (
            <div className="chat-scroll-to-latest absolute inset-x-0 bottom-full flex justify-center pb-4">
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="pointer-events-auto rounded-full border-border/70 bg-background/95 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-background/80 cursor-pointer"
                onClick={handleJumpToLatest}
                aria-label="Scroll to latest messages"
                title="Jump to live chat"
              >
                <ArrowDownIcon className="size-4" />
              </Button>
            </div>
          )}
          <div className="flex">
            <div className="min-w-0 flex-1">
              {/* The chat page docks the shared composer: its page spacing lives here, not in Prompt. */}
              <div className="chat-column pointer-events-auto mx-auto px-4 pb-8 md:pb-10">
                {archivedBranch && projectId ? (
                  // In place of the composer: nothing is sent on an archived branch.
                  <ArchivedComposerNotice projectId={projectId} branch={archivedBranch} />
                ) : sessionArchive ? (
                  // Nor to an archived conversation: Unarchive brings the composer back.
                  <ArchivedSessionNotice sessionId={sessionId} archive={sessionArchive} />
                ) : (
                <>
                {/* Readers' requests for prompt access, and who may prompt this chat. */}
                <PromptAccessBanner sessionId={sessionId} target={target} />
                <PendingRequestsBanner
                  requests={otherRequests}
                  replied={pendingRequests.replied}
                  sessionId={sessionId}
                  onShow={handleRevealToolCall}
                />
                {/* The agent's questions: a banner here, and the Questions tab in the sidebar or a dialog (open-questions.tsx). */}
                <OpenQuestions
                  controller={openQuestions}
                  items={state.conversation.responses}
                  loadToolCallItem={loadToolCallItem}
                  projectId={sessionTargetScopeKey(target)}
                  sessionId={sessionId}
                  artifacts={availableArtifacts}
                  onSubmit={(toolCallId, questions, reply) =>
                    sentWithChoices(
                      (choices) => handleSubmitAnswers({
                        pendingQuestions: questions,
                        responses: reply.responses,
                        toolCallId,
                        additionalNotes: reply.notes,
                        attachments: reply.attachments,
                        target: reply.target,
                        optimisticResponseId: reply.optimisticResponseId,
                        ...(choices ? { choices } : {}),
                      }),
                      { trigger: "reply", confirmLabel: "Continue" },
                    )
                  }
                  onDismiss={(toolCallId, dismissal) =>
                    // Nothing the panel holds goes along: only that the questions were dismissed.
                    dismissRequest({
                      toolCallId,
                      quiet: dismissal.mode === "quiet",
                      target: dismissal.target,
                      optimisticResponseId: dismissal.optimisticResponseId,
                    })
                  }
                />
                {/* Links in the composer area keep their ordinary behaviour; artifact previews open in the viewer. */}
                <WorkerFileLinkContext.Provider value={null}>
                <Prompt
                  key={sessionId}
                  target={target}
                  isConnecting={isConnecting}
                  availableArtifacts={availableArtifacts}
                  headNode={headNode}
                  // A saved edit keeps its message's place and continues nothing, so it asks no continue choice; Force
                  // now continues a stopped chat and asks whether the sessions stopped with it continue too.
                  editQueuedMessage={editQueuedMessage}
                  dequeueMessage={dequeueMessage}
                  sendNowMessage={(id) => sentWithChoices((choices) => sendNowMessage(id, choices), { trigger: "send", confirmLabel: "Send now" })}
                  holdQueuedMessage={holdQueuedMessage}
                  releaseQueuedMessage={releaseQueuedMessage}
                  moveQueuedMessage={moveQueuedMessage}
                  movingQueuedMessage={movingQueuedMessage}
                  readContinueChoices={readContinueChoices}
                  readStopChoices={readStopChoices}
                  handleSendMessage={handleSendMessage}
                  saveDraft={saveDraft}
                  draftActions={readOnly ? undefined : draftActions}
                  onArtifactsChanged={() => void refreshArtifacts()}
                  handleStop={handleStop}
                  handleResume={handleResume}
                  state={state}
                  sessionId={sessionId}
                  dispatch={dispatch}
                  agentRunning={agentExecutionActive}
                  error={error}
                  clearError={clearError}
                  connectionError={connectionError}
                  errorEventCount={errorEventCount}
                  freshContextFailure={freshContextFailure}
                  onRevealTransfer={handleRevealToolCall}
                  onComposerChoiceChange={setComposerChoice}
                />
                </WorkerFileLinkContext.Provider>
                </>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
      </OpenQuestionsContext.Provider>
      <AgentNotificationDialog
        sessionId={sessionId}
        notificationId={notificationLink.request?.id ?? null}
        onClose={notificationLink.dismiss}
        onShowInChat={handleShowNotificationInChat}
      />
      {branchSwitchDialog}
      {continueChoiceDialog}
      {/* On a large desktop, the sidebar's strip and its conversation's tabs, which need the chat's state:
          inside the context meter's provider (Usage and its badge read it) and the file viewer, outside the composer's links
          (a file Files opens shows in the File tab). */}
      <ChatSidebarTabs sessionId={sessionId} target={target} planPath={state.shownPlan ?? null} agentRunning={agentWorking} questions={openQuestions.badge} />
      </SessionContextMeterProvider>
      </ListedArtifactsFolderContext.Provider>
      </PromptTargetContext.Provider>
      </WorkerFileViewer>
    </TransferProgressProvider>
  );
}
