/**
 * The chat's drafts: messages saved instead of sent, by its owner on any device, by a teammate with prompt access or by
 * an agent with otti. They wait as chips in a banner above the composer, newest first, in a row that scrolls sideways
 * like the composer's attachments, with the same fading edges (`ChipStrip`), and nothing else: the chips say what they
 * are, so the banner has no title. Nothing about them shows in the transcript.
 *
 * A chip opens its draft in the composer's place (`OpenDraft`): the composer's box with the draft's text, files,
 * model and worker, where Send sends it, Save keeps the changes and Cancel leaves it as it was. What the composer
 * held is saved as a draft of its own first, a chip (prompt.tsx). × discards a draft after asking. An agent's draft
 * shows the agent, and a teammate's the teammate, until the chat's owner saves it; sent, it is the message of whoever
 * sent it, as if they had written it. A message that a teammate took out of the queue is one of them too, and a line over
 * the chips says who did, until the owner saves, sends or discards it.
 *
 * Everyone the chat is shared with sees its drafts (`reader`). Without prompt access they only read them: a chip shows
 * the whole draft in a dialog.
 */
import { useEffect, useState } from "react";
import { Bot, FilePen, Loader2, Paperclip, UserPen, X } from "lucide-react";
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { apiErrorMessage } from "@/api/api-error";
import { deleteArtifactFile } from "@/lib/worker-file";
import { shortRelativeTime } from "@/app/teams/team-ui";
import { isDraftChanged } from "../../../shared/chat-session-client";
import type { CliBinding } from "../../../shared/cli-binding";
import type { MessageAttachment } from "../../../shared/message-attachments";
import { sentByName, type MessageSentBy } from "../../../shared/message-origin";
import type { ContextSelection } from "../../../shared/model-selection";
import { sameDraftContent, sessionDraftChange, sessionDraftTitle, sessionDraftWriter, type SessionDraft, type SessionDraftAuthor } from "../../../shared/session-draft";
import type { SessionTarget } from "../../../shared/session-target";
import type { MessageDelivery } from "../../../shared/user-message";
import { referencedArtifacts, withReferenceNames } from "./artifact-reference";
import { ChatBanner } from "./chat-banner";
import { ChipStrip, type AvailableArtifact } from "./composer";
import { attachmentReferenceText } from "./composer-handle";
import { MessageEditor, type MessageEditorResult, type TeammateEditing } from "./message-editor";
import { messageModelFields } from "./model-selection";
import { getMessageDeliveryInfo } from "./delivery-selector";
import { useRememberedDelivery } from "./delivery-preference";
import { TypedText } from "./user-message-content";
import { formatConversationTimestamp } from "./utils";

/** Why a draft doesn't open while the box holds a message that can't be saved as one, such as a text that is too long. */
export const DRAFT_NOT_OPENED = "Your message can't be saved as a draft right now, so the draft didn't open: send your message, or open the draft once it can be saved.";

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

/** Somebody who sees the drafts of a chat that isn't theirs: the name of its owner (null when they are the owner, reading
 * it through a team), and their own account, whose drafts read "You". */
export type DraftsReader = { ownerName: string | null; viewerId: string | null };

/** Whose name a chip shows: the agent's, or the teammate's or other member's whose draft it is, "You" for a reader's own.
 * Null for the drafts of the chat's owner. */
function draftName(draft: SessionDraft, reader: DraftsReader | undefined): { kind: "agent" | "teammate" | "you"; name: string } | null {
  const writer = sessionDraftWriter(draft);
  if (writer.kind === "agent") return { kind: "agent", name: draftAgentName(writer.agent) };
  if (writer.kind === "owner") return null;
  return reader && reader.viewerId === writer.teammate.userId ? { kind: "you", name: "You" } : { kind: "teammate", name: sentByName(writer.teammate) };
}

/** Who saved a draft and when, in words: "Saved by Priya Shah on Dec 28, 14:05". */
function draftSaved(draft: SessionDraft, reader: DraftsReader | undefined): string {
  const name = draftName(draft, reader);
  const who = name?.kind === "you" ? "you" : (name?.name ?? reader?.ownerName ?? null);
  const at = formatConversationTimestamp(draft.updatedAt);
  return `Saved${who ? ` by ${who}${at ? " on" : ""}` : ""}${at ? ` ${at}` : ""}`;
}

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

/** The drafts that waited in the queue until a teammate with prompt access took them out, by who did. */
function movedFromQueue(drafts: readonly SessionDraft[]): Array<{ by: MessageSentBy; moved: SessionDraft[] }> {
  const groups = new Map<string, { by: MessageSentBy; moved: SessionDraft[] }>();
  for (const draft of drafts) {
    if (!draft.takenOutBy) continue;
    const group = groups.get(draft.takenOutBy.userId) ?? { by: draft.takenOutBy, moved: [] };
    group.moved.push(draft);
    groups.set(draft.takenOutBy.userId, group);
  }
  return [...groups.values()];
}

export function DraftsBanner({
  drafts,
  openId = null,
  disabled = false,
  onOpen,
  sessionId,
  sessionWorkerLabel = null,
  actions,
  reader: teammate,
  member,
}: {
  drafts: readonly SessionDraft[];
  /** The draft open in the composer's place. */
  openId?: string | null;
  /** While the composer saves or sends. */
  disabled?: boolean;
  /** Opens a draft in the composer's place. Absent: a chip shows the whole draft in a dialog. */
  onOpen?: (draft: SessionDraft) => void;
  sessionId: string;
  sessionWorkerLabel?: string | null;
  /** Absent: the drafts are only read. */
  actions?: DraftActions;
  /** The chat isn't the viewer's own. */
  reader?: DraftsReader;
  /** It is their team's own, and they are this member (null until known): every member has all of its drafts. */
  member?: string | null;
}) {
  const reader = teammate ?? (member === undefined ? undefined : { ownerName: null, viewerId: member });
  const now = useMinuteClock();
  const [reading, setReading] = useState<SessionDraft | null>(null);
  const [discarding, setDiscarding] = useState<SessionDraft | null>(null);
  const [deleteFiles, setDeleteFiles] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The draft being read follows its changes, and stays as it was last once it is sent or discarded.
  const current = reading ? drafts.find((draft) => draft.id === reading.id) : undefined;
  useEffect(() => {
    if (current) setReading(current);
  }, [current]);
  if (!drafts.length && !reading) return null;
  // The chips read as a person reads the text: its references as the names of their files and skills.
  const asRead = (draft: SessionDraft): SessionDraft => ({ ...draft, message: withReferenceNames(draft.message, sessionId) });

  const discard = async (draft: SessionDraft) => {
    if (!actions) return;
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
  const discardingName = discarding ? draftName(discarding, reader) : null;

  const banner = drafts.length ? (
    <section aria-label="Drafts" className="min-w-0 rounded-lg border border-border bg-background px-2 py-1" data-drafts-banner="">
      {movedFromQueue(drafts).map(({ by, moved }) => (
        <p key={by.userId} className="px-1 py-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          <span className="font-medium text-foreground">{reader?.viewerId === by.userId ? "You" : sentByName(by)}</span> moved{" "}
          {moved.length === 1 ? `“${titleOf(asRead(moved[0]!))}”` : `${moved.length} messages`} from the queue to the drafts.
        </p>
      ))}
      <div className="flex min-w-0 items-center">
        <ChipStrip>
          {drafts.map((draft) => {
            const open = draft.id === openId;
            // What somebody else took out of the queue only the chat's owner discards, or whoever wrote it in a team's own
            // chat: they are to see it.
            const discards = !!actions && !(reader && draft.takenOutBy && !(member && draft.savedBy?.userId === member));
            const name = draftName(draft, reader);
            const read = asRead(draft);
            const title = titleOf(read);
            const excerpt = read.message.trim().slice(0, 400);
            const Icon = name?.kind === "agent" ? Bot : name?.kind === "teammate" ? UserPen : FilePen;
            return (
              <span
                key={draft.id}
                className={cn(
                  "group inline-flex h-7 max-w-full shrink-0 items-center rounded-full border text-xs transition-colors",
                  open
                    ? "border-primary bg-primary/15 text-foreground"
                    : name?.kind === "agent"
                      ? "border-violet-500/40 bg-violet-500/10 text-foreground hover:border-violet-500/70"
                      : name?.kind === "teammate"
                        ? "border-sky-500/40 bg-sky-500/10 text-foreground hover:border-sky-500/70"
                        : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                )}
                data-draft-id={draft.id}
              >
                <button
                  type="button"
                  disabled={disabled || (!!openId && !open)}
                  aria-pressed={onOpen ? open : undefined}
                  aria-haspopup={onOpen ? undefined : "dialog"}
                  onClick={() => (onOpen ? onOpen(draft) : setReading(draft))}
                  className={cn("inline-flex h-full min-w-0 cursor-pointer items-center gap-1.5 rounded-l-full pl-2.5 disabled:cursor-not-allowed disabled:opacity-60", discards ? "pr-1" : "rounded-r-full pr-2.5")}
                  aria-label={`${open ? "Draft open in the composer" : onOpen ? "Open draft" : "Show draft"}: ${title}${name ? `, by ${name.kind === "you" ? "you" : name.name}` : ""}`}
                  title={
                    openId && !open
                      ? "Save or cancel the open draft before you open another."
                      : `${excerpt || title}\n\n${draftSaved(draft, reader)}.${open ? " It is open in the composer." : onOpen ? " Open it in the composer to read, edit or send it." : ""}`
                  }
                >
                  <Icon className={cn("size-3.5 shrink-0", name?.kind === "agent" && "text-violet-600 dark:text-violet-400", name?.kind === "teammate" && "text-sky-600 dark:text-sky-400")} aria-hidden="true" />
                  <span className={cn("min-w-0 max-w-[14rem] truncate", !sessionDraftTitle(read) && "italic")}>{title}</span>
                  {/* A person's name stays whole on a phone, where the first line gives way: an agent's is longer. */}
                  {name ? <span className={cn("min-w-0 max-w-[8rem] truncate text-muted-foreground", name.kind !== "agent" && "shrink-0")}>{name.name}</span> : null}
                  {draft.attachments.length && sessionDraftTitle(read) ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5 text-muted-foreground" aria-label={draft.attachments.length === 1 ? "1 file" : `${draft.attachments.length} files`}>
                      <Paperclip className="size-3" aria-hidden="true" />
                      {draft.attachments.length}
                    </span>
                  ) : null}
                  <span className="shrink-0 text-muted-foreground/70">{shortRelativeTime(draft.updatedAt, now)}</span>
                </button>
                {discards ? (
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
                ) : null}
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
              {discarding ? `“${titleOf(asRead(discarding))}”` : "The draft"} is removed {reader ? "for everyone who sees this chat" : "on every device"}
              {discardingName && discardingName.kind !== "you" ? `, and ${discardingName.name} no longer finds it` : ""}. No agent reads it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {/* The files are the owner's to delete: a teammate's discarded draft leaves them in the chat's folder. */}
          {discarding && discarding.attachments.length > 0 && !teammate ? (
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <Checkbox checked={deleteFiles} onCheckedChange={(checked) => setDeleteFiles(checked === true)} className="mt-0.5" />
              <span>
                Also delete its {discarding.attachments.length === 1 ? "uploaded file" : `${discarding.attachments.length} uploaded files`} from {fileWorkers.join(", ")}
                <span className="block text-xs text-muted-foreground">Otherwise {discarding.attachments.length === 1 ? "it stays" : "they stay"} in the chat's artifacts folder.</span>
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
  ) : null;
  return (
    <>
      {banner}
      {reading ? <DraftDialog draft={current ?? reading} gone={!current} sessionId={sessionId} reader={reader} onClose={() => setReading(null)} /> : null}
    </>
  );
}

/** A whole draft, to read: its text with its files as chips, those its text doesn't name after it. `gone`: it was sent or
 * discarded since it was opened. */
function DraftDialog({ draft, gone, sessionId, reader, onClose }: { draft: SessionDraft; gone: boolean; sessionId: string; reader?: DraftsReader; onClose: () => void }) {
  const named = referencedArtifacts(draft.message, sessionId);
  const text = [draft.message.trim(), attachmentReferenceText(draft.attachments.filter((attachment) => !named.includes(attachment.filename)))].filter(Boolean).join("\n\n");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85svh] flex-col sm:max-w-2xl">
        <DialogHeader className="pr-6">
          <DialogTitle>Draft</DialogTitle>
          <DialogDescription>{draftSaved(draft, reader)}</DialogDescription>
          {gone ? (
            <p role="status" className="text-sm text-amber-700 dark:text-amber-400">
              This draft was sent or discarded since you opened it.
            </p>
          ) : null}
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">
          <TypedText text={text} attachments={draft.attachments} sessionId={sessionId} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A draft open in the composer's place: the composer's box (`MessageEditor`) with the draft's text, files, model and
 * worker, and no line of its own above it (its chip in the banner shows which draft is open, and whose). Save keeps
 * the changes, naming the revision it started from, so a change made meanwhile on another device, by somebody else or
 * by the agent that wrote it is refused rather than overwritten; Send saves what changed, then sends that
 * revision, with the composer's Queue or Steer while the agent works; Cancel leaves the draft as it was.
 *
 * A teammate with prompt access edits it as its owner does, but for its model and worker, which stay the draft's; what
 * they send runs on those the owner chose for them, whose chips show (`teammate`).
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
  teammate,
  member,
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
  /** The teammate with prompt access who edits it, and how their own composer sends while the agent works. */
  teammate?: { editing: TeammateEditing; viewerId: string | null; ownerName: string; delivery: MessageDelivery };
  /** In a team's own chat, the member who edits it, on a model of theirs. */
  member?: string | null;
  onClose: () => void;
}) {
  // The revision this editor started from or saved last: a save names it.
  const [base, setBase] = useState(draft);
  const changedElsewhere = !current || current.revision !== base.revision;
  const rememberedDelivery = useRememberedDelivery();
  const delivery = agentBusy ? (teammate ? teammate.delivery : rememberedDelivery) : undefined;
  const deliveryInfo = delivery ? getMessageDeliveryInfo(delivery) : null;

  const contentOf = (edit: MessageEditorResult): DraftContent => ({
    message: edit.message,
    attachments: edit.attachments,
    ...(teammate ? { context: base.context, workerLabel: base.workerLabel } : { context: messageModelFields(edit.selection), workerLabel: edit.workerLabel }),
  });
  const save = async (edit: MessageEditorResult): Promise<SessionDraft | null> => {
    const saved = await actions.save(base, contentOf(edit));
    if (saved) setBase(saved);
    return saved;
  };
  // Why the draft can't be saved or sent as it was opened: one banner above the box, red once a save or send was refused
  // for it. The server's own words stand in until the chat has the draft as it is now.
  const [refusal, setRefusal] = useState<string | null>(null);
  const applied = async (work: Promise<unknown>): Promise<boolean> => {
    try {
      await work;
      return true;
    } catch (error) {
      if (!isDraftChanged(error)) throw error;
      setRefusal(apiErrorMessage(error, "This draft changed since you opened it."));
      return false;
    }
  };
  const conflict = !changedElsewhere
    ? refusal
    : current
      ? `${sessionDraftChange(current, teammate ? { userId: teammate.viewerId ?? "", ownerName: teammate.ownerName } : member === undefined ? null : { userId: member ?? "", ownerName: "Somebody" })} Saving won't overwrite it: copy your text, then cancel to see its latest version.`
      : "This draft was sent or discarded since you opened it. Copy your text before you cancel.";

  return (
    <section aria-label="Open draft" className="space-y-2" data-open-draft-id={draft.id}>
      {conflict ? <ChatBanner type={refusal ? "error" : "warning"} role={refusal ? "alert" : "status"} message={conflict} /> : null}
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
        teammate={teammate?.editing}
        onCancel={onClose}
        onSave={async (edit) => {
          if (!(await applied(save(edit)))) return false;
          onClose();
          return true;
        }}
        onSend={async (edit) => {
          // What wasn't changed is sent as it is, so an agent's draft sent unchanged stays a draft it wrote until then.
          let sending: SessionDraft | null = base;
          if (!sameDraftContent(base, contentOf(edit))) {
            const saving = save(edit);
            if (!(await applied(saving))) return false;
            sending = await saving;
          }
          if (!sending || !(await applied(actions.send({ id: sending.id, revision: sending.revision }, delivery)))) return false;
          onClose();
          return true;
        }}
        sendLabel={deliveryInfo ? deliveryInfo.label : "Send"}
        sendTitle={deliveryInfo ? `${deliveryInfo.label}: ${deliveryInfo.description}` : "Send the draft: the agent starts on it (Ctrl/⌘+Enter)"}
      />
    </section>
  );
}
