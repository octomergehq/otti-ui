/**
 * The conversation's draft at the end of the transcript: the next
 * message, saved instead of sent, shown like a user message marked Draft,
 * with Send, Edit and Discard under it. Edit opens the embedded composer in
 * its place. Discarding asks for confirmation and, when the draft uploaded
 * files, whether to delete them from their worker too (off by default). A
 * draft that names an agent of Your agents the conversation can't run on
 * (shared/cli-binding.ts) says so, and only Edit, whose menu offers the
 * models it may run on, sends it.
 */
import { useContext, useState } from "react";
import { FilePen, Loader2, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { cliBindingRefusal, type CliBinding } from "../../../shared/cli-binding";
import type { MessageAttachment } from "../../../shared/message-attachments";
import { contextSelectionOf, type ContextSelection } from "../../../shared/model-selection";
import type { SessionDraft } from "../../../shared/session-draft";
import type { SessionTarget } from "../../../shared/session-target";
import { deleteArtifactFile } from "@/lib/worker-file";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { UserMessageContent } from "./user-message-content";
import { MessageEditor } from "./message-editor";
import type { AvailableArtifact } from "./composer";
import { messageModelFields, recordedSelectionLabel } from "./model-selection";
import { formatConversationTimestamp } from "./utils";
import { useArtifactPreview } from "./worker-file-viewer";
import { UploadedFileChip } from "./attachment-chips";
import { getMessageDeliveryInfo } from "./delivery-selector";
import { useRememberedDelivery } from "./delivery-preference";
import { chatWorkerUsable, PromptTargetContext, workerMoveNote } from "./prompt-target";
import { contextAgent } from "./cli-availability";
import { promptWorkers } from "./worker-selection";

/** A draft's content as a save replaces it. */
export type DraftContent = { message: string; attachments: MessageAttachment[]; context: ContextSelection; workerLabel: string | null };

export interface DraftActions {
  /** Save new content for the draft; resolves with the draft as saved. */
  save: (draft: SessionDraft, content: DraftContent) => Promise<SessionDraft | null>;
  /** Send exactly this revision. */
  send: (draft: { id: string; revision: number }, delivery?: "queue" | "steer" | "force") => Promise<void>;
  discard: (draft: { id: string; revision: number }) => Promise<void>;
}

export function DraftMessage({
  draft,
  sessionId,
  target,
  sessionWorkerLabel,
  workerFixed,
  agentBusy,
  artifacts,
  actions,
  cliBinding,
}: {
  draft: SessionDraft;
  sessionId: string;
  target?: SessionTarget;
  sessionWorkerLabel: string | null;
  workerFixed: boolean;
  /** The agent runs or its turn is unfinished: sending delivers with the composer's delivery choice. */
  agentBusy: boolean;
  /** The conversation's artifacts folder, for the editor. */
  artifacts?: readonly AvailableArtifact[];
  actions: DraftActions;
  /** Which agent of Your agents may run the conversation's next turn (shared/cli-binding.ts); absent: any. */
  cliBinding?: CliBinding;
}) {
  const [editing, setEditing] = useState(false);
  // The revision the edit started from: saving names it, so another device's
  // change made meanwhile is refused rather than overwritten.
  const [editingFrom, setEditingFrom] = useState<SessionDraft | null>(null);
  const [pending, setPending] = useState<"send" | "discard" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [deleteFiles, setDeleteFiles] = useState(false);
  const previewArtifact = useArtifactPreview();
  const projectId = target?.type === "project" ? target.projectId : undefined;
  const branchName = target?.type === "project" ? target.branchName : undefined;
  const providersQuery = api.getModelProviders.useQuery({
    queryKey: ["getModelProviders", projectId ?? null, branchName ?? null],
    queryData: { query: { projectId, branchName } },
  });
  const providers = providersQuery.data?.status === 200 ? providersQuery.data.payload : null;
  const model = recordedSelectionLabel(providers, draft.context);
  // A draft naming an agent the conversation can't run on would be refused: why, and Edit, which offers the models it may.
  const agent = contextAgent(providers, contextSelectionOf(draft.context));
  const refusal = agent ? cliBindingRefusal(cliBinding, agent) : null;
  const worker = draft.workerLabel ?? sessionWorkerLabel;
  // A draft that names another worker moves the chat when it is sent:
  // first when the chat isn't running, when the agent reads it while it runs.
  const chat = useContext(PromptTargetContext);
  const workersQuery = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {}, refetchInterval: 3000 });
  const userWorkers = workersQuery.data?.status === 200 ? promptWorkers(workersQuery.data.payload, workersQuery.dataUpdatedAt) : [];
  const moveNote = workerFixed ? null : workerMoveNote({
    subject: "Sending it",
    target: draft.workerLabel,
    chatWorker: sessionWorkerLabel,
    chatSettled: chat?.chatSettled === true,
    chatWorkerUsable: chatWorkerUsable(userWorkers, workersQuery.data?.status === 200, sessionWorkerLabel),
  });
  // Sent to a busy agent, it goes with the Queue or Steer the account chose last in a composer.
  const rememberedDelivery = useRememberedDelivery();
  const delivery = agentBusy ? rememberedDelivery : undefined;
  const deliveryInfo = delivery ? getMessageDeliveryInfo(delivery) : null;
  const savedAt = formatConversationTimestamp(draft.updatedAt);
  const workers = [...new Set(draft.attachments.map((attachment) => attachment.worker?.label ?? sessionWorkerLabel ?? "its worker"))];

  const send = async (revision = draft.revision) => {
    setPending("send");
    setError(null);
    try {
      await actions.send({ id: draft.id, revision }, delivery);
      return true;
    } catch (sendError) {
      setError(apiErrorMessage(sendError, "The draft was not sent. Try again."));
      return false;
    } finally {
      setPending(null);
    }
  };

  const discard = async () => {
    setPending("discard");
    setError(null);
    try {
      // The files go first: a failure leaves the draft and its files as they were.
      if (deleteFiles) for (const attachment of draft.attachments) await deleteArtifactFile(sessionId, attachment.filename, attachment.worker ?? null);
      await actions.discard({ id: draft.id, revision: draft.revision });
      setConfirmDiscard(false);
    } catch (discardError) {
      setError(apiErrorMessage(discardError, "The draft was not discarded. Try again."));
      setConfirmDiscard(false);
    } finally {
      setPending(null);
    }
  };

  if (editing && editingFrom) {
    const changedElsewhere = editingFrom.revision !== draft.revision;
    return (
      <div className="flex flex-col items-end gap-1.5 pb-3" data-draft-id={draft.id}>
        <DraftLabel savedAt={savedAt} />
        {changedElsewhere ? (
          <p role="status" className="chat-max-width text-right text-xs text-amber-700 dark:text-amber-400">
            This draft changed on another device since you started editing. Saving refuses to overwrite it: cancel to see its latest version.
          </p>
        ) : null}
        <MessageEditor
          className="chat-max-width"
          sessionId={sessionId}
          target={target}
          mode="draft"
          initialMessage={editingFrom.message}
          initialAttachments={editingFrom.attachments}
          initialContext={editingFrom.context}
          initialWorkerLabel={editingFrom.workerLabel}
          sessionWorkerLabel={sessionWorkerLabel}
          workerFixed={workerFixed}
          artifacts={artifacts}
          cliBinding={cliBinding}
          onCancel={() => setEditing(false)}
          onSave={async (edit) => {
            await actions.save(editingFrom, { message: edit.message, attachments: edit.attachments, context: messageModelFields(edit.selection), workerLabel: edit.workerLabel });
            setEditing(false);
            return true;
          }}
          onSend={async (edit) => {
            const saved = await actions.save(editingFrom, { message: edit.message, attachments: edit.attachments, context: messageModelFields(edit.selection), workerLabel: edit.workerLabel });
            setEditing(false);
            return saved ? send(saved.revision) : false;
          }}
          sendLabel={deliveryInfo ? deliveryInfo.label : "Send"}
          sendTitle={deliveryInfo ? `Save and ${deliveryInfo.label.toLowerCase()}: ${deliveryInfo.description}` : "Save and send the draft (Ctrl/⌘+Enter)"}
        />
      </div>
    );
  }

  return (
    <section aria-label="Draft" className="flex flex-col items-end gap-1.5 pb-3" data-draft-id={draft.id}>
      <DraftLabel savedAt={savedAt} />
      <div className="relative min-w-0 max-w-[min(100%,calc(100dvw-64px))] rounded-2xl border border-dashed border-primary/40 md:max-w-[min(100%,40rem)]">
        {draft.message.trim() ? (
          <UserMessageContent content={draft.message} attachments={draft.attachments} sessionId={sessionId} attribution="Draft" expansionKey={`draft:${draft.id}`} />
        ) : (
          <p className="px-4 py-3 text-sm italic text-muted-foreground">Attached files only</p>
        )}
      </div>
      {draft.attachments.length > 0 && (
        <div className="flex max-w-[min(100%,40rem)] flex-wrap justify-end gap-1.5">
          {draft.attachments.map((attachment) => (
            <UploadedFileChip
              key={attachment.filename}
              attachment={attachment}
              disabled={pending !== null}
              onPreview={() => previewArtifact?.(attachment.filename, attachment.worker ?? null)}
            />
          ))}
        </div>
      )}
      <p className="text-[11px] text-muted-foreground [overflow-wrap:anywhere]" title="The model and worker this message is sent with">
        <ModelMakerMark maker={model.maker} className="mr-1 inline-block size-3 align-[-2px]" />
        {model.model} · {worker ?? "Choose a worker"}
      </p>
      {refusal ? (
        <p role="note" className="max-w-[min(100%,40rem)] text-right text-[11px] text-amber-700 dark:text-amber-400 [overflow-wrap:anywhere]">
          {refusal} Edit the draft to choose one.
        </p>
      ) : null}
      {moveNote ? (
        <p role="status" className="max-w-[min(100%,40rem)] text-right text-[11px] text-muted-foreground [overflow-wrap:anywhere]">
          {moveNote}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="cursor-pointer rounded-full text-muted-foreground"
          disabled={pending !== null}
          onClick={() => {
            setDeleteFiles(false);
            setConfirmDiscard(true);
          }}
        >
          <Trash2 className="size-3.5" />
          Discard
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="cursor-pointer rounded-full"
          disabled={pending !== null}
          onClick={() => {
            setEditingFrom(draft);
            setEditing(true);
          }}
        >
          <FilePen className="size-3.5" />
          Edit
        </Button>
        <Button
          type="button"
          size="sm"
          className="min-w-18 cursor-pointer rounded-full"
          disabled={pending !== null || !!refusal}
          onClick={() => void send()}
          title={refusal ?? (deliveryInfo ? `${deliveryInfo.label}: ${deliveryInfo.description}` : "Send the draft: the agent starts on it")}
        >
          {pending === "send" ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
          {deliveryInfo ? deliveryInfo.label : "Send"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="max-w-[min(100%,40rem)] text-right text-xs text-destructive [overflow-wrap:anywhere]">
          {error}
        </p>
      )}
      <AlertDialog open={confirmDiscard} onOpenChange={(open) => !open && pending !== "discard" && setConfirmDiscard(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this draft?</AlertDialogTitle>
            <AlertDialogDescription>
              The draft is removed on every device. The agent never sees it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {draft.attachments.length > 0 && (
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <Checkbox checked={deleteFiles} onCheckedChange={(checked) => setDeleteFiles(checked === true)} className="mt-0.5" />
              <span>
                Also delete its {draft.attachments.length === 1 ? "uploaded file" : `${draft.attachments.length} uploaded files`} from {workers.join(", ")}
                <span className="block text-xs text-muted-foreground">Otherwise they stay in the conversation's artifacts folder.</span>
              </span>
            </label>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending === "discard"}>Keep draft</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void discard();
              }}
              disabled={pending === "discard"}
            >
              {pending === "discard" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Discard draft
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function DraftLabel({ savedAt }: { savedAt: string | null }) {
  return (
    <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
      <span className="rounded border border-primary/40 bg-primary/10 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-primary">Draft</span>
      {savedAt ? <span>Saved {savedAt}</span> : null}
    </p>
  );
}
