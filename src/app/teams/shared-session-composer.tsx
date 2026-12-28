/**
 * The composer of a teammate with prompt access, in the driver bar's place on a shared chat's page. It is the chat
 * input's composer (composer.tsx), laid out as the owner's chat lays it out, with a lifecycle of its own: the
 * attachment bar with the context meter at its right, the text, the model and worker chips, delivery, Send and Stop; on
 * a phone it folds while the reader scrolls up, as the owner's does.
 *
 * They send the chat messages as its owner, with files, queued or steered while the agent works, and stop it. Each
 * message runs on the model and worker the owner chose, whose chips show here, locked; its files upload through the
 * team into the chat's artifacts folder, as the owner's do. The server checks the grant on
 * every request and records who wrote the message, which the agent reads and the transcript shows ("You" here, their
 * name for everyone else). A banner above the box says whose name they prompt in, and until when.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, MessageSquarePlus, Monitor, Send } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Composer, NAME_CHIP_CLASS } from "@/app/chat/composer";
import { LockedChip } from "@/app/chat/locked-chip";
import { ChatBanner } from "@/app/chat/chat-banner";
import { ContextMeter, useSessionMeter } from "@/app/chat/context-panel";
import { ModelChipLabel } from "@/app/chat/model-selector";
import { modelWithEffort, recordedModelChip } from "@/app/chat/model-selection";
import { getMessageDeliveryInfo, SEND_SPLIT_START_CLASS, SendWithDelivery } from "@/app/chat/delivery-selector";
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
import type { MessageDelivery } from "../../../shared/user-message";
import { isModelEffort } from "@ricsam/r5d-api/model-efforts";
import { promptAccessUntil } from "../../../shared/prompt-access";
import { refreshPromptAccess } from "./prompt-access";

export type ReaderPromptGrant = NonNullable<ReaderPromptAccess["grant"]>;
/** What the composer needs of the shared chat's transport (`useChat` with the team): it sends and stops on the team's
 * routes. */
export type SharedChatHandle = Pick<ReturnType<typeof useChat>, "handleSendMessage" | "handleStop" | "agentRunning" | "state" | "readStopChoices" | "readContinueChoices">;

/** A teammate's message is queued or steered, never forced. */
const TEAMMATE_DELIVERIES: readonly MessageDelivery[] = ["queue", "steer"];

export function SharedSessionComposer({
  team,
  sessionId,
  ownerName,
  grant,
  chat,
}: {
  team: string;
  sessionId: string;
  ownerName: string;
  grant: ReaderPromptGrant;
  chat: SharedChatHandle;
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
  const [uploadFailure, setUploadFailure] = useState<SendFailure | null>(null);
  const [delivery, setDelivery] = useState<MessageDelivery>("queue");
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
    const left = new Date(grant.expiresAt).getTime() - Date.now();
    const timer = setTimeout(() => void refreshPromptAccess(), Math.max(0, left) + 1_000);
    return () => clearTimeout(timer);
  }, [grant.expiresAt]);
  const deliveryInfo = getMessageDeliveryInfo(delivery);
  const busy = sending || isUploading;
  const hasContent = !!text.trim() || hasPendingFiles;
  const canSend = hasContent && !busy && !stopping;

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
    setUploadFailure(null);
    let uploaded: UploadedFiles;
    try {
      // Sent again after a failure, a file resumes from what its worker acknowledged instead of uploading twice.
      uploaded = await uploadFiles(sessionId);
    } catch (error) {
      setUploadFailure(sendFailure(error, "sent", "The files couldn't be uploaded."));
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
      setText("");
      void clearFiles();
      editorRef.current?.focus();
    } catch (error) {
      // A choice that appeared meanwhile: Send asks it. Else the chat's error line says why; the text and the files stay
      // to send again.
      const refusal = choiceRefusalOf(error);
      if (refusal && !("workingSubagents" in refusal.choices)) setSendChoices(refusal.choices);
    } finally {
      setSending(false);
    }
  };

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
      {uploadFailure ? <ChatBanner type={uploadFailure.cancelled ? "info" : "error"} message={uploadFailure.text} onDismiss={() => setUploadFailure(null)} /> : null}
      <Composer
        label="Message composer"
        collapsible
        busy={busy}
        editorRef={editorRef}
        text={text}
        onTextChange={setText}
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
            <Button disabled variant="destructive" size="sm" className="h-7 rounded-md px-3" aria-label="Stopping agent" title="Stopping agent...">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            </Button>
          ) : running && !hasContent && !busy ? (
            <StopAgentControl sessionId={sessionId} onStop={(options) => chat.handleStop(options)} readStopChoices={chat.readStopChoices} offerWholeJob={false} />
          ) : (
            <>
              {blocked && !busy ? <StopAgentControl sessionId={sessionId} onStop={(options) => chat.handleStop(options)} readStopChoices={chat.readStopChoices} offerWholeJob={false} /> : null}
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
                      className={cn("h-7 cursor-pointer rounded-md px-3", deliverySelectable && SEND_SPLIT_START_CLASS)}
                      aria-label={deliverySelectable ? `${deliveryInfo.label} message` : "Send"}
                      title={deliverySelectable ? `${deliveryInfo.label} message: ${deliveryInfo.description}` : `Send as ${ownerName}`}
                    >
                      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    </Button>
                  </ContinueChoicePopover>
                );
                // While the agent is busy, Send's second half chooses how the message reaches it (never Force).
                return deliverySelectable ? (
                  <SendWithDelivery send={sendButton} delivery={delivery} setDelivery={setDelivery} options={TEAMMATE_DELIVERIES} disabled={busy} />
                ) : (
                  sendButton
                );
              })()}
            </>
          )
        }
      />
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
