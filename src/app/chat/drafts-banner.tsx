/**
 * The chat's drafts: messages saved instead of sent, by the user on any device or by an agent with
 * otti. They wait as chips in a banner above the composer, newest first, in a row that scrolls sideways like the
 * composer's attachments, with the same fading edges (`ChipStrip`), and nothing else: the chips say what they are,
 * so the banner has no title. Nothing about them shows in the transcript.
 *
 * A chip opens its draft in the composer's place (`OpenDraft`): the composer's box with the draft's text, files,
 * model and worker, where Send sends it, Save keeps the changes and Cancel leaves it as it was. What the composer
 * held is saved as a draft of its own first, a chip (prompt.tsx). × discards a draft after asking. An agent's draft
 * shows the agent until the user sends it: it is then the user's message, as if they had written it.
 */
import { useEffect, useState } from "react";
import { Bot, FilePen, Loader2, Paperclip, X } from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { apiErrorMessage } from "@/api/api-error";
import { deleteArtifactFile } from "@/lib/worker-file";
import { shortRelativeTime } from "@/app/teams/team-ui";
import type { CliBinding } from "../../../shared/cli-binding";
import type { MessageAttachment } from "../../../shared/message-attachments";
import type { ContextSelection } from "../../../shared/model-selection";
import { sameDraftContent, sessionDraftTitle, type SessionDraft, type SessionDraftAuthor } from "../../../shared/session-draft";
import type { SessionTarget } from "../../../shared/session-target";
import { withReferenceNames } from "./artifact-reference";
import { ChipStrip, type AvailableArtifact } from "./composer";
import { MessageEditor, type MessageEditorResult } from "./message-editor";
import { messageModelFields } from "./model-selection";
import { getMessageDeliveryInfo } from "./delivery-selector";
import { useRememberedDelivery } from "./delivery-preference";
import { formatConversationTimestamp } from "./utils";

/** A draft's content as a save replaces it. */
export type DraftContent = { message: string; attachments: MessageAttachment[]; context: ContextSelection; workerLabel: string | null };

export interface DraftActions {
  /** Save new content for the draft, replacing the revision given; resolves with the draft as saved. */
  save: (draft: SessionDraft, content: DraftContent) => Promise<SessionDraft | null>;
  /** Send exactly this revision. */
  send: (draft: { id: string; revision: number }, delivery?: "queue" | "steer" | "force") => Promise<void>;
  discard: (draft: { id: string; revision: number }) => Promise<void>;
}

/** The agent that wrote a draft, in words: its session's name, else the start of its ID. */
export function draftAgentName(author: SessionDraftAuthor): string {
  return author.sessionName?.trim() || `agent ${author.sessionId.slice(0, 8)}`;
}

/** Who a chip says wrote the draft: an agent until the user saved it. */
const agentAuthor = (draft: SessionDraft): SessionDraftAuthor | null => (draft.author && !draft.editedByOwner ? draft.author : null);

/** The time, a minute at a time, for the chips' "5 min". */
function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

const titleOf = (draft: SessionDraft) =>
  sessionDraftTitle(draft) || (draft.attachments.length === 1 ? "1 file" : `${draft.attachments.length} files`);

export function DraftsBanner({
  drafts,
  openId,
  disabled,
  onOpen,
  sessionId,
  sessionWorkerLabel,
  actions,
}: {
  drafts: readonly SessionDraft[];
  /** The draft open in the composer's place. */
  openId: string | null;
  /** While the composer saves or sends. */
  disabled: boolean;
  onOpen: (draft: SessionDraft) => void;
  sessionId: string;
  sessionWorkerLabel: string | null;
  actions: DraftActions;
}) {
  const now = useMinuteClock();
  const [discarding, setDiscarding] = useState<SessionDraft | null>(null);
  const [deleteFiles, setDeleteFiles] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!drafts.length) return null;
  // The chips read as a person reads the text: its references as the names of their files and skills.
  const asRead = (draft: SessionDraft): SessionDraft => ({ ...draft, message: withReferenceNames(draft.message, sessionId) });

  const discard = async (draft: SessionDraft) => {
    setPending(true);
    setError(null);
    try {
      // The files go first: a failure leaves the draft and its files as they were.
      if (deleteFiles) for (const attachment of draft.attachments) await deleteArtifactFile(sessionId, attachment.filename, attachment.worker ?? null);
      await actions.discard({ id: draft.id, revision: draft.revision });
      setDiscarding(null);
    } catch (discardError) {
      setError(apiErrorMessage(discardError, "The draft was not discarded. Try again."));
      setDiscarding(null);
    } finally {
      setPending(false);
    }
  };
  const fileWorkers = discarding ? [...new Set(discarding.attachments.map((attachment) => attachment.worker?.label ?? sessionWorkerLabel ?? "its worker"))] : [];

  return (
    <section aria-label="Drafts" className="min-w-0 rounded-lg border border-border bg-background px-2 py-1" data-drafts-banner="">
      <div className="flex min-w-0 items-center">
        <ChipStrip>
          {drafts.map((draft) => {
            const open = draft.id === openId;
            const agent = agentAuthor(draft);
            const read = asRead(draft);
            const title = titleOf(read);
            const excerpt = read.message.trim().slice(0, 400);
            const saved = formatConversationTimestamp(draft.updatedAt);
            return (
              <span
                key={draft.id}
                className={cn(
                  "group inline-flex h-7 max-w-full shrink-0 items-center rounded-full border text-xs transition-colors",
                  open
                    ? "border-primary bg-primary/15 text-foreground"
                    : agent
                      ? "border-violet-500/40 bg-violet-500/10 text-foreground hover:border-violet-500/70"
                      : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                )}
                data-draft-id={draft.id}
              >
                <button
                  type="button"
                  disabled={disabled || (!!openId && !open)}
                  aria-pressed={open}
                  onClick={() => onOpen(draft)}
                  className="inline-flex h-full min-w-0 cursor-pointer items-center gap-1.5 rounded-l-full pl-2.5 pr-1 disabled:cursor-not-allowed disabled:opacity-60"
                  aria-label={`${open ? "Draft open in the composer" : "Open draft"}: ${title}${agent ? `, by ${draftAgentName(agent)}` : ""}`}
                  title={
                    openId && !open
                      ? "Save or cancel the open draft before you open another."
                      : `${excerpt || title}\n\n${agent ? `Saved by ${draftAgentName(agent)}` : "Saved"}${saved ? ` ${saved}` : ""}. ${open ? "It is open in the composer." : "Open it in the composer to read, edit or send it."}`
                  }
                >
                  {agent ? <Bot className="size-3.5 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" /> : <FilePen className="size-3.5 shrink-0" aria-hidden="true" />}
                  <span className={cn("min-w-0 max-w-[14rem] truncate", !sessionDraftTitle(read) && "italic")}>{title}</span>
                  {agent ? <span className="min-w-0 max-w-[8rem] shrink truncate text-muted-foreground">{draftAgentName(agent)}</span> : null}
                  {draft.attachments.length && sessionDraftTitle(read) ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5 text-muted-foreground" aria-label={draft.attachments.length === 1 ? "1 file" : `${draft.attachments.length} files`}>
                      <Paperclip className="size-3" aria-hidden="true" />
                      {draft.attachments.length}
                    </span>
                  ) : null}
                  <span className="shrink-0 text-muted-foreground/70">{shortRelativeTime(draft.updatedAt, now)}</span>
                </button>
                <button
                  type="button"
                  disabled={disabled || open || pending}
                  onClick={() => {
                    setDeleteFiles(false);
                    setDiscarding(draft);
                  }}
                  className="mr-1 inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground/70 transition-colors hover:bg-destructive/15 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-60"
                  aria-label={`Discard draft: ${title}`}
                  title={open ? "Cancel the open draft before you discard it." : "Discard this draft"}
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </span>
            );
          })}
        </ChipStrip>
      </div>
      {error ? (
        <p role="alert" className="px-1 pb-0.5 text-xs text-destructive [overflow-wrap:anywhere]">
          {error}
        </p>
      ) : null}
      <AlertDialog open={discarding !== null} onOpenChange={(open) => !open && !pending && setDiscarding(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this draft?</AlertDialogTitle>
            <AlertDialogDescription className="[overflow-wrap:anywhere]">
              {discarding ? `“${titleOf(asRead(discarding))}”` : "The draft"} is removed on every device
              {discarding && agentAuthor(discarding) ? `, and ${draftAgentName(agentAuthor(discarding)!)} no longer finds it` : ""}. No agent reads it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {discarding && discarding.attachments.length > 0 ? (
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <Checkbox checked={deleteFiles} onCheckedChange={(checked) => setDeleteFiles(checked === true)} className="mt-0.5" />
              <span>
                Also delete its {discarding.attachments.length === 1 ? "uploaded file" : `${discarding.attachments.length} uploaded files`} from {fileWorkers.join(", ")}
                <span className="block text-xs text-muted-foreground">Otherwise they stay in the conversation's artifacts folder.</span>
              </span>
            </label>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Keep draft</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                if (discarding) void discard(discarding);
              }}
              disabled={pending}
            >
              {pending ? <Loader2 className="size-3.5 animate-spin" /> : null}
              Discard draft
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/**
 * A draft open in the composer's place: the composer's box (`MessageEditor`) with the draft's text, files, model and
 * worker, and no line of its own above it (its chip in the banner shows which draft is open, and whose). Save keeps
 * the changes, naming the revision it started from, so a change made meanwhile on another device
 * (or by the agent that wrote it) is refused rather than overwritten; Send saves what changed, then sends that
 * revision, with the composer's Queue or Steer while the agent works; Cancel leaves the draft as it was.
 */
export function OpenDraft({
  draft,
  current,
  sessionId,
  target,
  sessionWorkerLabel,
  workerFixed,
  agentBusy,
  artifacts,
  cliBinding,
  actions,
  onClose,
}: {
  /** The draft as it was opened. */
  draft: SessionDraft;
  /** The draft as the chat has it now; null once it was sent or discarded elsewhere. */
  current: SessionDraft | null;
  sessionId: string;
  target?: SessionTarget;
  sessionWorkerLabel: string | null;
  workerFixed: boolean;
  /** The agent runs or its turn is unfinished: sending delivers with the composer's Queue or Steer. */
  agentBusy: boolean;
  artifacts?: readonly AvailableArtifact[];
  cliBinding?: CliBinding;
  actions: DraftActions;
  onClose: () => void;
}) {
  // The revision this editor started from or saved last: a save names it.
  const [base, setBase] = useState(draft);
  const changedElsewhere = !current || current.revision !== base.revision;
  const rememberedDelivery = useRememberedDelivery();
  const delivery = agentBusy ? rememberedDelivery : undefined;
  const deliveryInfo = delivery ? getMessageDeliveryInfo(delivery) : null;

  const contentOf = (edit: MessageEditorResult): DraftContent => ({
    message: edit.message,
    attachments: edit.attachments,
    context: messageModelFields(edit.selection),
    workerLabel: edit.workerLabel,
  });
  const save = async (edit: MessageEditorResult): Promise<SessionDraft | null> => {
    const saved = await actions.save(base, contentOf(edit));
    if (saved) setBase(saved);
    return saved;
  };

  return (
    <section aria-label="Open draft" className="space-y-1" data-open-draft-id={draft.id}>
      {changedElsewhere ? (
        <p role="status" className="px-1 text-xs text-amber-700 dark:text-amber-400">
          {current
            ? `This draft changed elsewhere since you opened it (${base.author ? "on another device, or by the agent that wrote it" : "on another device"}). Saving refuses to overwrite it: copy your text, then cancel to see its latest version.`
            : "This draft was sent or discarded elsewhere since you opened it. Copy your text before you cancel."}
        </p>
      ) : null}
      <MessageEditor
        key={draft.id}
        sessionId={sessionId}
        target={target}
        mode="draft"
        initialMessage={draft.message}
        initialAttachments={draft.attachments}
        initialContext={draft.context}
        initialWorkerLabel={draft.workerLabel}
        sessionWorkerLabel={sessionWorkerLabel}
        workerFixed={workerFixed}
        // Only a remediation chat's messages can't choose their worker here, and it has no skills.
        offersSkills={!workerFixed}
        artifacts={artifacts}
        cliBinding={cliBinding}
        onCancel={onClose}
        onSave={async (edit) => {
          await save(edit);
          onClose();
          return true;
        }}
        onSend={async (edit) => {
          // What wasn't changed is sent as it is, so an agent's draft sent unchanged stays a draft it wrote until then.
          const sending = sameDraftContent(base, contentOf(edit)) ? base : await save(edit);
          if (!sending) return false;
          await actions.send({ id: sending.id, revision: sending.revision }, delivery);
          onClose();
          return true;
        }}
        sendLabel={deliveryInfo ? deliveryInfo.label : "Send"}
        sendTitle={deliveryInfo ? `${deliveryInfo.label}: ${deliveryInfo.description}` : "Send the draft: the agent starts on it (Ctrl/⌘+Enter)"}
      />
    </section>
  );
}
