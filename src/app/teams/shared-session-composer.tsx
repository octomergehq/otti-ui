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
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Loader2, Lock, MessageSquarePlus, Monitor, Send } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Composer } from "@/app/chat/composer";
import { ChatBanner } from "@/app/chat/chat-banner";
import { ContextMeter } from "@/app/chat/context-panel";
import { ModelChipLabel } from "@/app/chat/model-selector";
import { recordedModelChip } from "@/app/chat/model-selection";
import { DeliverySelector, getMessageDeliveryInfo } from "@/app/chat/delivery-selector";
import { StopAgentControl } from "@/app/chat/stop-agent-control";
import { ContinueChoicePopover } from "@/app/chat/session-choices-ui";
import { continuePlanAsks, type ContinueChoicePlan, type ContinueChoices } from "../../../shared/session-choices";
import { choiceRefusalOf } from "../../../shared/chat-session-client";
import { useQuery } from "@tanstack/react-query";
import { useArtifactUpload } from "@/app/chat/use-artifact-upload";
import { useArtifactPreview } from "@/app/chat/worker-file-viewer";
import { attachmentReferenceText, enterSends } from "@/app/chat/composer-handle";
import { removeArtifactReferences } from "@/app/chat/artifact-reference";
import { isAgentStartupStatus } from "@/app/chat/agent-start-status";
import type { PendingFile } from "@/app/chat/pending-files";
import type { ArtifactReferenceActions, PromptEditorHandle } from "@/app/chat/prompt-editor";
import type { useChat } from "@/app/chat/use-chat";
import type { ReaderPromptAccess } from "../../../contract";
import type { MessageDelivery } from "../../../shared/user-message";
import type { MessageAttachment } from "../../../shared/message-attachments";
import { DEFAULT_CONTEXT_WINDOW } from "../../../shared/model-catalog";
import { isModelEffort, MODEL_EFFORT_LABELS } from "@ricsam/r5d-api/model-efforts";
import { promptAccessUntil } from "../../../shared/prompt-access";
import { refreshPromptAccess } from "./prompt-access";

export type ReaderPromptGrant = NonNullable<ReaderPromptAccess["grant"]>;
/** What the composer needs of the shared chat's transport (`useChat` with the team): it sends and stops on the team's
 * routes. */
export type SharedChatHandle = Pick<ReturnType<typeof useChat>, "handleSendMessage" | "handleStop" | "agentRunning" | "state" | "readStopChoices" | "readContinueChoices">;

/** A teammate's message is queued or steered, never forced. */
const TEAMMATE_DELIVERIES: readonly MessageDelivery[] = ["queue", "steer"];

/** The class of the composer's model and worker chips (model-selector.tsx, worker-selector.tsx), which these copy. */
const CHIP_CLASS =
  "inline-flex min-w-0 shrink cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground data-[state=open]:bg-muted/60 data-[state=open]:text-foreground";

/**
 * A choice the owner made for the teammate's messages, drawn as the owner's composer draws its chip, with a lock where
 * that one has its chevron. A click says who chose it: the teammate can't change it.
 */
function OwnerChoiceChip({ label, className, note, children }: { label: string; className?: string; note: ReactNode; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={label} className={className ? `${CHIP_CLASS} ${className}` : CHIP_CLASS}>
          {children}
          <Lock aria-hidden className="h-3 w-3 shrink-0 opacity-50 @max-[400px]/composer:hidden" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" sideOffset={6} className="w-72 max-w-[calc(100vw-2rem)] p-3 text-xs leading-relaxed text-muted-foreground">
        {note}
      </PopoverContent>
    </Popover>
  );
}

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
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<MessageDelivery>("queue");
  const status = chat.state.status.status;
  const running = chat.agentRunning || isAgentStartupStatus(chat.state.status);
  // The server queues a message whenever a generation runs or the turn is unfinished: the delivery choice shows then.
  const deliverySelectable = running || status === "waiting";
  // Recovering interrupted work, or waiting for Reconcile and resume: Stop ends it, as it ends a running agent.
  const blocked = !running && status === "paused";
  const stopping = status === "stopping";
  // The model as its owner's catalog names it: a teammate has none of the owner's providers.
  const sharedModel = api.getTeamSessionModel.useQuery({
    queryKey: ["getTeamSessionModel", team, sessionId, grant.model],
    queryData: { params: { team, sessionId }, query: { id: grant.model } },
    retry: false,
    refetchOnWindowFocus: false,
  });
  const shared = sharedModel.data?.status === 200 ? (sharedModel.data.payload.model ?? null) : null;
  const model = useMemo(() => {
    const effort = isModelEffort(grant.effort) ? grant.effort : undefined;
    return recordedModelChip(null, { model: grant.model, ...(effort ? { effort } : {}) }, shared);
  }, [grant.effort, grant.model, shared]);
  // In words, as the chip reads: "Claude Opus 5.5 · Max".
  const modelText = model ? `${model.name}${model.effort ? ` · ${MODEL_EFFORT_LABELS[model.effort]}` : ""}` : null;
  const until = promptAccessUntil(grant.expiresAt, ownerName);
  // When its time is up the page asks again, and the driver bar comes back (what is typed stays in the tab).
  useEffect(() => {
    if (!grant.expiresAt) return;
    const left = new Date(grant.expiresAt).getTime() - Date.now();
    const timer = setTimeout(() => void refreshPromptAccess(), Math.max(0, left) + 1_000);
    return () => clearTimeout(timer);
  }, [grant.expiresAt]);
  // The context of its latest request, as the owner's composer meter shows it, read through the team.
  const tokenUsage = chat.state.conversation.tokenUsage;
  const inputTokens = tokenUsage?.inputTokens ?? 0;
  const contextWindow = tokenUsage?.contextWindow ?? DEFAULT_CONTEXT_WINDOW;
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
    setUploadError(null);
    let attachments: MessageAttachment[];
    try {
      // Sent again after a failure, a file resumes from what its worker acknowledged instead of uploading twice.
      attachments = await uploadFiles(sessionId);
    } catch (error) {
      setUploadError(apiErrorMessage(error, "The files couldn't be uploaded."));
      setSending(false);
      return;
    }
    try {
      // The model and worker are the grant's: the server sends the message with them, whatever this names.
      await chat.handleSendMessage({
        message,
        ...(attachments.length ? { attachments } : {}),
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
      {uploadError ? <ChatBanner type="error" message={uploadError} onDismiss={() => setUploadError(null)} /> : null}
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
        sessionId={sessionId}
        references={references}
        files={upload}
        onAddFiles={(files) => void handleAddFiles(files)}
        onRemovePending={handleRemoveFile}
        model={null}
        worker={null}
        // The model and worker the owner chose for their messages, as the owner's chips draw them, locked.
        chips={
          <>
            {model ? (
              <OwnerChoiceChip
                label={`Model: ${modelText}, chosen by ${ownerName}`}
                note={
                  <>
                    <span className="font-medium text-foreground">{modelText}</span>: {ownerName} chose the model your messages run on. Ask them to change it.
                  </>
                }
              >
                <ModelChipLabel maker={model.maker} name={model.name} efforts={model.efforts} effort={model.effort} nameClassName="max-w-44 text-foreground/80 @max-[400px]/composer:max-w-24" />
              </OwnerChoiceChip>
            ) : null}
            <OwnerChoiceChip
              label={`Worker: ${grant.workerLabel}, chosen by ${ownerName}`}
              className="max-w-40"
              note={
                <>
                  <span className="font-medium text-foreground">{grant.workerLabel}</span>: {ownerName} chose the worker your messages run on. Ask them to change it.
                </>
              }
            >
              <Monitor aria-hidden className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{grant.workerLabel}</span>
            </OwnerChoiceChip>
          </>
        }
        context={
          <ContextMeter
            sessionId={sessionId}
            team={team}
            inputTokens={inputTokens}
            estimated={tokenUsage?.estimated}
            contextWindow={contextWindow}
            stepId={chat.state.contextStepId ?? null}
            resetId={chat.state.contextResetId ?? null}
          />
        }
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
              {deliverySelectable ? <DeliverySelector delivery={delivery} setDelivery={setDelivery} options={TEAMMATE_DELIVERIES} disabled={busy} /> : null}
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
                  className="h-7 cursor-pointer rounded-md px-3"
                  aria-label={deliverySelectable ? `${deliveryInfo.label} message` : "Send"}
                  title={deliverySelectable ? `${deliveryInfo.label} message: ${deliveryInfo.description}` : `Send as ${ownerName}`}
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                </Button>
              </ContinueChoicePopover>
            </>
          )
        }
      />
    </div>
  );
}
