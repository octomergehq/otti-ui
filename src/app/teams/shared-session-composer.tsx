/**
 * The composer of a teammate with prompt access, in the driver bar's place on a shared chat's page. It is the chat
 * input's composer (composer.tsx), laid out as the owner's chat lays it out, with a lifecycle of its own: the
 * attachment bar with the context meter at its right, the text, the model and worker chips, delivery, Send and Stop; on
 * a phone it folds while the reader scrolls up, as the owner's does.
 *
 * They send the chat messages as its owner, with files, queued, steered or forced while the agent works, and stop it. Each
 * message runs on the model and worker the owner chose, whose chips show here, locked; its files upload through the
 * team into the chat's artifacts folder, as the owner's do. The server checks the grant on
 * every request and records who wrote the message, which the agent reads and the transcript shows ("You" here, their
 * name for everyone else). A banner above the box says whose name they prompt in, and until when.
 *
 * The chat's drafts work for them as for its owner (drafts-banner.tsx): Save as draft is part of Send, and a chip opens
 * its draft in the box's place, to change, send or discard.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { FilePen, Loader2, MessageSquarePlus, Monitor, Send } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { serverNow } from "@/platform-lib/server-clock";
import { Composer, COMPOSER_ICON_ACTION_CLASS, COMPOSER_ICON_ACTION_SQUARE_CLASS, NAME_CHIP_CLASS } from "@/app/chat/composer";
import { DRAFT_NOT_OPENED, DraftsBanner, OpenDraft, type DraftActions } from "@/app/chat/drafts-banner";
import type { TeammateEditing } from "@/app/chat/message-editor";
import { LockedChip } from "@/app/chat/locked-chip";
import { ChatBanner } from "@/app/chat/chat-banner";
import { ContextMeter, useSessionMeter } from "@/app/chat/context-panel";
import { ModelChipLabel } from "@/app/chat/model-selector";
import { modelWithEffort, recordedModelChip } from "@/app/chat/model-selection";
import { getMessageDeliveryInfo, SEND_SPLIT_END_CLASS, SEND_SPLIT_START_CLASS, SendWithAction, SendWithDelivery, type SendAction } from "@/app/chat/delivery-selector";
import { queueGate } from "@/app/chat/queued-messages";
import { StopAgentControl } from "@/app/chat/stop-agent-control";
import { ContinueChoicePopover } from "@/app/chat/session-choices-ui";
import { continuePlanAsks, type ContinueChoicePlan, type ContinueChoices } from "../../../shared/session-choices";
import { choiceRefusalOf } from "../../../shared/chat-session-client";
import { useQuery } from "@tanstack/react-query";
import { sendFailure, useArtifactUpload, type SendFailure, type UploadedFiles } from "@/app/chat/use-artifact-upload";
import { useArtifactPreview } from "@/app/chat/worker-file-viewer";
import { attachmentReferenceText, enterSends } from "@/app/chat/composer-handle";
import { removeArtifactReferences } from "@/app/chat/artifact-reference";
import { isAgentStartupStatus } from "@/app/chat/agent-start-status";
import type { PendingFile } from "@/app/chat/pending-files";
import type { ArtifactReferenceActions, PromptEditorHandle } from "@/app/chat/prompt-editor";
import type { SkillSource } from "@/app/chat/skill-data";
import type { useChat } from "@/app/chat/use-chat";
import type { ReaderPromptAccess } from "../../../contract";
import type { SessionDraft } from "../../../shared/session-draft";
import type { MessageDelivery } from "../../../shared/user-message";
import { excessMessageLength } from "@ricsam/r5d-api/message-length";
import { isModelEffort } from "@ricsam/r5d-api/model-efforts";
import { promptAccessUntil } from "../../../shared/prompt-access";
import { refreshPromptAccess } from "./prompt-access";

export type ReaderPromptGrant = NonNullable<ReaderPromptAccess["grant"]>;
/** What the composer needs of the shared chat's transport (`useChat` with the team): it sends and stops on the team's
 * routes. */
export type SharedChatHandle = Pick<ReturnType<typeof useChat>, "handleSendMessage" | "handleStop" | "agentRunning" | "state" | "readStopChoices" | "readContinueChoices" | "saveDraft">;

export function SharedSessionComposer({
  team,
  sessionId,
  ownerName,
  viewerId,
  grant,
  chat,
  draftActions,
  editing,
}: {
  team: string;
  sessionId: string;
  ownerName: string;
  viewerId: string | null;
  grant: ReaderPromptGrant;
  chat: SharedChatHandle;
  draftActions: DraftActions;
  /** What the editor of a draft shows in the place of the owner's chips. */
  editing: TeammateEditing;
}) {
  // What is typed here survives a reload of the tab, and prompt access ending and coming back. Files stay on this page
  // until they are sent: a reload leaves their references in the text, unattached.
  const storageKey = `r5d:prompt-access-draft:${team}:${sessionId}`;
  const [text, setText] = useState(() => {
    try {
      return sessionStorage.getItem(storageKey) ?? "";
    } catch {
      return "";
    }
  });
  useEffect(() => {
    try {
      if (text) sessionStorage.setItem(storageKey, text);
      else sessionStorage.removeItem(storageKey);
    } catch {}
  }, [storageKey, text]);
  const editorRef = useRef<PromptEditorHandle>(null);
  // The files upload through the team, in the owner's name, when the message goes.
  const upload = useArtifactUpload({ team });
  const { pendingFiles, addFiles, removeFile, clearFiles, uploadFiles, isUploading, hasPendingFiles } = upload;
  const previewArtifact = useArtifactPreview();
  const [sending, setSending] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [failure, setFailure] = useState<SendFailure | null>(null);
  // How the next message reaches a busy agent: Stop and send is one message's choice, after which it is Queue or Steer again.
  const [waiting, setWaiting] = useState<"queue" | "steer">("queue");
  const [forced, setForced] = useState(false);
  const delivery: MessageDelivery = forced ? "force" : waiting;
  const setDelivery = (next: MessageDelivery) => {
    setForced(next === "force");
    if (next !== "force") setWaiting(next);
  };
  const status = chat.state.status.status;
  const running = chat.agentRunning || isAgentStartupStatus(chat.state.status);
  // The server queues a message whenever a generation runs or the turn is unfinished: the delivery choice shows then.
  const deliverySelectable = running || status === "waiting";
  // Recovering interrupted work, or waiting for Reconcile and resume: Stop ends it, as it ends a running agent.
  const blocked = !running && status === "paused";
  const stopping = status === "stopping";
  const until = promptAccessUntil(grant.expiresAt, ownerName);
  // When its time is up the page asks again, and the driver bar comes back (what is typed stays in the tab).
  useEffect(() => {
    if (!grant.expiresAt) return;
    const left = new Date(grant.expiresAt).getTime() - serverNow();
    const timer = setTimeout(() => void refreshPromptAccess(), Math.max(0, left) + 1_000);
    return () => clearTimeout(timer);
  }, [grant.expiresAt]);
  const pace = queueGate(chat.state) === "held" ? "paused" : "working";
  const deliveryInfo = getMessageDeliveryInfo(delivery, pace);
  const busy = sending || isUploading;
  const hasContent = !!text.trim() || hasPendingFiles;
  const tooLong = useMemo(() => excessMessageLength(text.trim()), [text]);
  const canSend = hasContent && tooLong === null && !busy && !stopping;
  const canSaveDraft = hasContent && tooLong === null && !busy;

  // Files chosen with the paperclip, dropped on the box or pasted into the text: their references go to the caret.
  const handleAddFiles = async (files: File[]) => {
    if (busy || !files.length) return;
    const added = await addFiles(files);
    if (added.length) editorRef.current?.insertTextAtCursor(attachmentReferenceText(added));
  };
  // Removing a file removes its references from the text too.
  const handleRemoveFile = (file: PendingFile) => {
    if (busy) return;
    const index = pendingFiles.findIndex((candidate) => candidate.draftId === file.draftId);
    if (index < 0) return;
    removeFile(index);
    setText((current) => removeArtifactReferences(current, file.filename, sessionId));
  };
  // Chips for the references in the text: a file on this device, which goes with the message, or one it doesn't attach.
  const references: ArtifactReferenceActions = {
    describe: (filename) =>
      pendingFiles.some((file) => file.filename === filename)
        ? { state: "pending", title: `${filename}: on this device, uploaded when you send` }
        : { state: "unknown", title: `${filename}: not attached to this message` },
    preview: (filename) => previewArtifact?.(filename),
    deleteFile: (filename) => {
      const index = pendingFiles.findIndex((file) => file.filename === filename);
      if (index < 0) return false;
      removeFile(index);
      return true;
    },
  };

  const skills = useMemo<SkillSource>(() => ({ kind: "teammate", team, sessionId }), [team, sessionId]);

  // Send's popover: what sending asks while the owner's chat is stopped.
  const [sendChoices, setSendChoices] = useState<ContinueChoicePlan | null>(null);
  const stoppedChat = !chat.agentRunning && (chat.state.status.status === "stopped" || chat.state.resumeState.resumable);
  const continueQuery = useQuery({
    queryKey: ["teamContinueChoices", team, sessionId, chat.state.statusVersion ?? 0],
    queryFn: () => chat.readContinueChoices("message"),
    enabled: stoppedChat,
    staleTime: 3_000,
  });
  const continuePlan = stoppedChat ? (continueQuery.data ?? null) : null;

  const send = async (choices?: ContinueChoices) => {
    const message = text.trim();
    if (!canSend) return;
    // Continuing the owner's stopped chat can be a choice, as in the owner's composer.
    if (!choices && continuePlan && continuePlanAsks(continuePlan)) {
      setSendChoices(continuePlan);
      return;
    }
    setSending(true);
    setFailure(null);
    let uploaded: UploadedFiles;
    try {
      // Sent again after a failure, a file resumes from what its worker acknowledged instead of uploading twice.
      uploaded = await uploadFiles(sessionId);
    } catch (error) {
      setFailure(sendFailure(error, "sent", "The files couldn't be uploaded."));
      setSending(false);
      return;
    }
    try {
      // The model and worker are the grant's: the server sends the message with them, whatever this names.
      await chat.handleSendMessage({
        message: uploaded.inText(message),
        ...(uploaded.attachments.length ? { attachments: uploaded.attachments } : {}),
        context: { mode: "agent" },
        optimisticResponseId: crypto.randomUUID(),
        ...(deliverySelectable ? { delivery } : {}),
        ...(choices && Object.keys(choices).length ? { choices } : {}),
      });
      setSendChoices(null);
      setForced(false);
      setText("");
      void clearFiles();
      // For the next message. On a touch device the keyboard would come up over the answer, which the page doesn't follow
      // while a field has the focus there (`shouldSuspendAutoScroll`).
      if (!window.matchMedia("(pointer: coarse)").matches) editorRef.current?.focus();
    } catch (error) {
      // A choice that appeared meanwhile: Send asks it. Else the chat's error line says why; the text and the files stay
      // to send again.
      const refusal = choiceRefusalOf(error);
      if (refusal && !("workingSubagents" in refusal.choices)) setSendChoices(refusal.choices);
    } finally {
      setSending(false);
    }
  };

  // The message as one of the chat's drafts instead: saved again after a failure, unchanged, it is the same draft.
  const draftAttempt = useRef<{ content: string; id: string } | null>(null);
  const saveAsDraft = async (): Promise<boolean> => {
    if (!canSaveDraft) return false;
    setSending(true);
    setSavingDraft(true);
    setFailure(null);
    try {
      const content = JSON.stringify([text, pendingFiles.map((file) => file.draftId)]);
      if (draftAttempt.current?.content !== content) draftAttempt.current = { content, id: crypto.randomUUID() };
      const uploaded = await uploadFiles(sessionId);
      // Its model and worker are the grant's too, whatever this names.
      await chat.saveDraft({ id: draftAttempt.current.id, expectedRevision: null, message: uploaded.inText(text), attachments: uploaded.attachments, context: {}, workerLabel: null });
      draftAttempt.current = null;
      setText("");
      await clearFiles();
      return true;
    } catch (error) {
      setFailure(sendFailure(error, "saved", "The draft was not saved. Save it again to retry."));
      return false;
    } finally {
      setSending(false);
      setSavingDraft(false);
    }
  };
  // The chat's drafts wait as chips above the box. One opened takes the box's place, until it is sent, saved or
  // cancelled; what the box held is saved as a draft of its own first, as in the owner's chat.
  const drafts = chat.state.drafts ?? [];
  const [draftInBox, setDraftInBox] = useState<SessionDraft | null>(null);
  const openDraft = async (draft: SessionDraft) => {
    if (draftInBox) return;
    if (hasContent && !canSaveDraft) {
      setFailure({ text: DRAFT_NOT_OPENED, cancelled: false });
      return;
    }
    if (hasContent && !(await saveAsDraft())) return;
    setFailure(null);
    setDraftInBox(draft);
  };
  // Chosen with the keyboard, Save as draft gives the focus to the box once it is free again, as the owner's does.
  const [focusBoxWhenFree, setFocusBoxWhenFree] = useState(false);
  useEffect(() => {
    if (!focusBoxWhenFree || busy) return;
    setFocusBoxWhenFree(false);
    if (document.activeElement === null || document.activeElement === document.body) editorRef.current?.focus();
  }, [busy, focusBoxWhenFree]);
  const saveDraftAction: SendAction = {
    label: "Save as draft",
    description: "Keep this message as one of this chat's drafts, a chip above the box, without sending it",
    icon: FilePen,
    disabled: !canSaveDraft,
    pending: savingDraft,
    onSelect: () => void saveAsDraft(),
    returnFocus: () => setFocusBoxWhenFree(true),
  };
  const stopControl = <StopAgentControl sessionId={sessionId} onStop={(options) => chat.handleStop(options)} readStopChoices={chat.readStopChoices} offerWholeJob={false} />;
  const stoppingButton = (
    <Button disabled variant="destructive" size="sm" className="h-7 rounded-md px-3" aria-label="Stopping agent" title="Stopping agent...">
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
    </Button>
  );

  return (
    <div className="space-y-2">
      {/* Whose name they prompt in, and until when: above the box, opaque like the composer's other banners. */}
      <div role="status" className="flex min-w-0 items-start gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
        <MessageSquarePlus aria-hidden className="h-4 w-4 shrink-0" />
        <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          You prompt this chat as <span className="font-medium text-foreground">{ownerName}</span>, {until}. The agent and everyone who reads the chat
          see that you wrote your messages.
        </p>
      </div>
      <DraftsBanner
        drafts={drafts}
        openId={draftInBox?.id ?? null}
        disabled={busy}
        onOpen={(draft) => void openDraft(draft)}
        sessionId={sessionId}
        actions={draftActions}
        reader={{ ownerName, viewerId }}
      />
      {failure ? <ChatBanner type={failure.cancelled ? "info" : "error"} message={failure.text} onDismiss={() => setFailure(null)} /> : null}
      {draftInBox ? (
        <div className="space-y-1.5">
          <OpenDraft
            key={draftInBox.id}
            draft={draftInBox}
            current={drafts.find((draft) => draft.id === draftInBox.id) ?? null}
            sessionId={sessionId}
            target={chat.state.target}
            sessionWorkerLabel={null}
            workerFixed={false}
            pace={deliverySelectable ? pace : null}
            actions={draftActions}
            teammate={{ editing, viewerId, ownerName, delivery: waiting }}
            onClose={() => setDraftInBox(null)}
          />
          {/* Stop stays at hand while the draft has the box's place. */}
          {stopping || running || blocked ? <div className="flex justify-end px-1">{stopping ? stoppingButton : stopControl}</div> : null}
        </div>
      ) : (
      <Composer
        label="Message composer"
        collapsible
        busy={busy}
        editorRef={editorRef}
        text={text}
        onTextChange={setText}
        tooLong={tooLong}
        textLabel="Message"
        placeholder="Ask a question or describe a task..."
        onKeyDown={(event) => {
          // On a touch device Enter adds a line, as in the owner's composer.
          if (!enterSends(event)) return false;
          event.preventDefault();
          void send();
          return true;
        }}
        // The owner's: their messages run as the owner's.
        skills={skills}
        sessionId={sessionId}
        references={references}
        files={upload}
        onAddFiles={(files) => void handleAddFiles(files)}
        onRemovePending={handleRemoveFile}
        model={null}
        worker={null}
        // The model and worker the owner chose for their messages, as the owner's chips draw them, locked: a click says
        // who chose them.
        chips={<GrantChips team={team} sessionId={sessionId} ownerName={ownerName} grant={grant} />}
        context={<GrantContextMeter team={team} sessionId={sessionId} />}
        // Delivery and Send/Stop, as the owner's composer has them.
        actions={
          stopping ? (
            <>
              {hasContent ? (
                <button
                  type="button"
                  onClick={() => void saveAsDraft()}
                  disabled={!canSaveDraft}
                  className={cn(COMPOSER_ICON_ACTION_CLASS, COMPOSER_ICON_ACTION_SQUARE_CLASS)}
                  aria-label="Save as draft"
                  title={`Save as draft: ${saveDraftAction.description}`}
                >
                  <FilePen aria-hidden className="size-3.5 shrink-0" />
                  <span className="@max-[480px]/composer:sr-only">Save draft</span>
                </button>
              ) : null}
              {stoppingButton}
            </>
          ) : running && !hasContent && !busy ? (
            stopControl
          ) : (
            <>
              {blocked && !busy ? stopControl : null}
              {(() => {
                const sendButton = (
                  <ContinueChoicePopover
                    open={!!sendChoices}
                    onOpenChange={(open) => { if (!open) setSendChoices(null); }}
                    plan={sendChoices}
                    sessionId={sessionId}
                    trigger="send"
                    confirmLabel="Send"
                    busy={busy}
                    onConfirm={(choices) => void send(choices)}
                  >
                    <Button
                      onClick={() => void send()}
                      disabled={!canSend}
                      size="sm"
                      className={cn("h-7 cursor-pointer rounded-md px-3", deliverySelectable ? SEND_SPLIT_START_CLASS : SEND_SPLIT_END_CLASS)}
                      aria-label={deliverySelectable ? `${deliveryInfo.label} message` : "Send"}
                      title={deliverySelectable ? `${deliveryInfo.label}: ${deliveryInfo.description}` : `Send as ${ownerName}`}
                    >
                      {busy && !savingDraft ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    </Button>
                  </ContinueChoicePopover>
                );
                // While the agent is busy, Send's second half chooses how the message reaches it, its menu ending in Save
                // as draft; else Save as draft is Send's first half, as in the owner's composer.
                return deliverySelectable ? (
                  <SendWithDelivery send={sendButton} delivery={delivery} setDelivery={setDelivery} pace={pace} disabled={busy} action={hasContent ? saveDraftAction : undefined} />
                ) : (
                  <SendWithAction send={sendButton} action={saveDraftAction} />
                );
              })()}
            </>
          )
        }
      />
      )}
    </div>
  );
}

/** The model a teammate's messages run on (their grant's), as its owner's catalog has it, since a teammate has none of the
 * owner's providers: undefined without a grant and until the server answers, null for one the catalog doesn't list any
 * more or an answer that failed. */
export function useGrantModel(team: string, sessionId: string, modelId: string | undefined) {
  const query = api.getTeamSessionModel.useQuery({
    queryKey: ["getTeamSessionModel", team, sessionId, modelId ?? null],
    queryData: { params: { team, sessionId }, query: { id: modelId ?? "" } },
    enabled: !!modelId,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (query.data?.status === 200) return query.data.payload.model;
  return query.isError ? null : undefined;
}

/** The model and worker the owner chose for a teammate's messages, as the owner's chips draw them, locked: a click says
 * who chose them. The teammate's composer has them, and so does their reply to the agent's questions
 * (questions-panel.tsx `replyChips`). */
export function GrantChips({ team, sessionId, ownerName, grant }: { team: string; sessionId: string; ownerName: string; grant: ReaderPromptGrant }) {
  const shared = useGrantModel(team, sessionId, grant.model);
  const model = useMemo(() => {
    const effort = isModelEffort(grant.effort) ? grant.effort : undefined;
    return recordedModelChip(null, { model: grant.model, ...(effort ? { effort } : {}), ...(grant.speed ? { speed: grant.speed } : {}) }, shared);
  }, [grant.effort, grant.model, grant.speed, shared]);
  // In words, as the chip reads: "Claude Opus 5.6 · Max".
  const modelText = model ? modelWithEffort(model.name, model.effort, model) : null;
  return (
    <>
      {model ? (
        <LockedChip
          label={`Model: ${modelText}, chosen by ${ownerName}`}
          className={NAME_CHIP_CLASS}
          note={
            <>
              <span className="font-medium text-foreground">{modelText}</span>: {ownerName} chose the model your messages run on. Ask them to change it.
            </>
          }
        >
          <ModelChipLabel maker={model.maker} name={model.name} efforts={model.efforts} effort={model.effort} speed={model.speed} nameClassName="text-foreground/80" />
        </LockedChip>
      ) : null}
      <LockedChip
        label={`Worker: ${grant.workerLabel}, chosen by ${ownerName}`}
        className={NAME_CHIP_CLASS}
        note={
          <>
            <span className="font-medium text-foreground">{grant.workerLabel}</span>: {ownerName} chose the worker your messages run on. Ask them to change it.
          </>
        }
      >
        <Monitor aria-hidden className="h-3.5 w-3.5 shrink-0 @max-[400px]/composer:hidden" />
        <span className="truncate">{grant.workerLabel}</span>
      </LockedChip>
    </>
  );
}

/** A teammate's context meter: the context of the chat's latest request, as the owner's composer meter shows it, read
 * through the team. It shows what the page provides its views (`SessionContextMeterProvider`), as their sidebar's Usage
 * does; before a request measured the context, once the page knows how large it is (`fallbackWindow`). */
export function GrantContextMeter({ team, sessionId }: { team: string; sessionId: string }) {
  const meter = useSessionMeter(sessionId);
  const contextWindow = meter?.tokenUsage?.contextWindow ?? meter?.fallbackWindow;
  if (!meter || !contextWindow) return null;
  return (
    <ContextMeter
      sessionId={sessionId}
      team={team}
      inputTokens={meter.tokenUsage?.inputTokens ?? 0}
      estimated={meter.tokenUsage?.estimated}
      contextWindow={contextWindow}
      stepId={meter.stepId ?? null}
      resetId={meter.resetId ?? null}
    />
  );
}
