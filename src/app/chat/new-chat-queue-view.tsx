/**
 * New Chat's first-message queue: each message on its way with its destination (a project's branch, or no project: a
 * workspace chat) and its progress (creating the branch, creating the chat, waiting for the worker, uploading files,
 * sending), its failure with Retry, and ×. Once it is sent (or saved as the chat's draft, or its empty chat is
 * created), its row becomes that of the chat it started (started-chat-row.tsx).
 *
 * New Chat shows the queue on top of the chats the user started on any device (started-chats-view.tsx, `StartedRows`).
 * The launch dialog shows the entry it started (`NewChatQueueList`), and so does the chat that an entry is for
 * (`FirstMessageOnItsWay`), in the browser that brings it.
 *
 * A long message shows all of itself on demand. A failed one says where it
 * is kept, copies its text, and, in New Chat, goes back to the
 * drafts before its chat exists (Move to drafts): × on such a message
 * offers that too, before it deletes it. × on a message whose chat exists
 * deletes that chat, which holds nothing else.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link } from "@richie-router/react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  FolderOpen,
  GitBranch,
  HardDriveDownload,
  Loader2,
  MessageSquareDashed,
  Monitor,
  Paperclip,
  PenLine,
  RotateCcw,
  Send,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { apiErrorMessage } from "@/api/api-error";
import { useCreationStep } from "@/app/branch/creation-progress";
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
import { cn } from "@/lib/utils";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { WorkItemLinks } from "@/app/components/WorkItemLinks";
import { useProjectIcons } from "@/app/project/use-project-icons";
import { namesInWords } from "@/app/sidebar/list-data";
import { NoProjectTile, ProjectTile } from "@/app/sidebar/ProjectTile";
import { useMinuteClock } from "@/app/sidebar/row-age";
import { titleLine } from "../../../shared/message-words";
import { modelMakerOf } from "../../../shared/model-maker";
import { STARTED_CHATS_SHOWN } from "../../../shared/started-chats";
import { runOptionLabels } from "@ricsam/r5d-api/model-options";
import { APP_ROUTE_PATHS } from "../route-paths";
import { PlanLinkText, useStorageRefusalRefresh } from "../billing/ComposerStorageNotice";
import { withReferenceNames } from "./artifact-reference";
import { StartedChatRow, type StartedChatView } from "./started-chat-row";
import { dismissStartedChat, useStartedChats } from "./started-chats";
import {
  cancelNewChatEntry,
  canMoveNewChatEntryToDrafts,
  moveNewChatEntryToDrafts,
  newChatEntryHasChat,
  newChatQueueSnapshot,
  removeNewChatEntry,
  retryNewChatEntry,
  settleNewChat,
  subscribeNewChatQueue,
  uploadPercent,
  type NewChatQueueEntry,
  type NewChatQueueLive,
  type NewChatQueueStep,
} from "./new-chat-queue";

const STEP_ORDER: readonly NewChatQueueStep[] = ["branch", "session", "worker", "files", "send"];

/** How many files it uploads: of a message that somebody saved as a draft, those that the draft lacks. */
const filesOf = (entry: NewChatQueueEntry) => entry.lacking?.length ?? entry.files.length;

function stepLabel(step: NewChatQueueStep, entry: NewChatQueueEntry): string {
  if (step === "branch") return "Creating branch";
  if (step === "session") return "Creating chat";
  if (step === "worker") return entry.workerLabel ? `Waiting for ${entry.workerLabel}` : "Waiting for your worker";
  if (step === "files") return filesOf(entry) === 1 ? "Uploading file" : `Uploading ${filesOf(entry)} files`;
  return entry.kind === "draft" ? "Saving draft" : "Sending message";
}

/** The steps that bring a message to its chat: an empty chat's entry has none of them. */
const SENDING_STEPS: ReadonlySet<NewChatQueueStep> = new Set<NewChatQueueStep>(["worker", "files", "send"]);

/** The steps an entry goes through: no branch step for an existing branch, no file step without files, and for an empty
 * chat none after creating it. */
function stepsOf(entry: NewChatQueueEntry): NewChatQueueStep[] {
  return STEP_ORDER.filter(
    (step) =>
      (step !== "branch" || entry.newBranch) &&
      (step !== "files" || entry.files.length > 0) &&
      (step !== "send" || !entry.lacking) &&
      (entry.kind !== "empty" || !SENDING_STEPS.has(step)),
  );
}

const KIND = { send: "sent", draft: "draft", empty: "empty" } as const;

/** The chat a done entry started, as the server's list has it (`getStartedChats`). */
export const startedChatOf = (entry: NewChatQueueEntry): StartedChatView => ({
  id: entry.id,
  kind: KIND[entry.kind],
  title: titleLine(entry.message) || entry.files.map((file) => file.filename).join(", "),
  project: entry.project && { id: entry.project.id, slug: entry.project.slug },
  branchName: entry.branchName || null,
  createdAt: entry.createdAt,
});


/** What the entries `ids` names came to: the one the launch dialog started. With `onMoveToDrafts`, a failed message that has
 * no chat yet can go back to New Chat's drafts: the caller then opens the draft it became. */
export function NewChatQueueList({ ids, onMoveToDrafts }: { ids: readonly string[]; onMoveToDrafts?: MoveToDrafts }) {
  const { entries } = useSyncExternalStore(subscribeNewChatQueue, newChatQueueSnapshot, newChatQueueSnapshot);
  const shown = entries.filter((entry) => ids.includes(entry.id));
  // The server's list says which of the chats they started are gone since: their entries then go too.
  useStartedChats(STARTED_CHATS_SHOWN, shown.some((entry) => entry.status === "done"));
  if (!shown.length) return null;
  return (
    <section aria-label="Chats you started" className="@container/chats">
      <StartedRows entries={shown.filter((entry) => entry.status !== "done")} chats={shown.filter((entry) => entry.status === "done").map(startedChatOf)} onDismiss={dismissChat} onMoveToDrafts={onMoveToDrafts} />
    </section>
  );
}

/** The chat's own view of a first message that this browser brings, over its message box. `over`: the chat says that the
 * message isn't on its way any more. `onEdit` opens the message in the box, which it can be while nothing goes on with it:
 * it failed, or its worker is away. */
export function FirstMessageOnItsWay({ entry, over, onEdit }: { entry: NewChatQueueEntry; over: boolean; onEdit?: () => void }) {
  // Once the server was asked: something is left of it, as files for a draft that somebody saved.
  const [left, setLeft] = useState(false);
  useEffect(() => {
    if (!over) return setLeft(false);
    let shown = true;
    void settleNewChat(entry.id).then((ended) => shown && setLeft(!ended));
    return () => {
      shown = false;
    };
  }, [entry.id, over]);
  if (over && !left) return null;
  return (
    <section aria-label="First message">
      <StartedRows entries={[entry]} chats={[]} inChat onEdit={onEdit} />
    </section>
  );
}

const newestFirst = (a: { createdAt: string }, b: { createdAt: string }) => b.createdAt.localeCompare(a.createdAt);

export type MoveToDrafts = (entry: NewChatQueueEntry, draftId: string) => void;

/** Dismisses a started chat's row: here, where the queue still holds its entry, and on every device. */
export function dismissChat(id: string) {
  void removeNewChatEntry(id);
  void dismissStartedChat(id);
}

/** The rows of started chats, newest first: the entries of the queue that aren't done (`entries`), which may need the
 * user, before the chats (`chats`). */
export function StartedRows({
  entries,
  chats,
  onDismiss,
  onMoveToDrafts,
  inChat = false,
  onEdit,
}: {
  entries: readonly NewChatQueueEntry[];
  chats: readonly StartedChatView[];
  onDismiss?: (id: string) => void;
  onMoveToDrafts?: MoveToDrafts;
  /** The chat that the entry is for shows it: its row leaves out where that is. */
  inChat?: boolean;
  onEdit?: () => void;
}) {
  const { live } = useSyncExternalStore(subscribeNewChatQueue, newChatQueueSnapshot, newChatQueueSnapshot);
  const now = useMinuteClock(chats.length > 0);
  const icons = useProjectIcons();
  const [removingId, setRemovingId] = useState<string | null>(null);
  // As it is now: a message that is sent while the question is open can't be taken back, and the question goes.
  const removing = entries.find((entry) => entry.id === removingId) ?? null;
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(() => new Set());
  // Moves under way, and why one failed (the entry then stays), by entry id.
  const [moving, setMoving] = useState<ReadonlySet<string>>(() => new Set());
  const [moveErrors, setMoveErrors] = useState<ReadonlyMap<string, string>>(() => new Map());
  const movable = (entry: NewChatQueueEntry) => !!onMoveToDrafts && canMoveNewChatEntryToDrafts(entry);
  const moveToDrafts = async (entry: NewChatQueueEntry) => {
    if (!onMoveToDrafts || moving.has(entry.id)) return;
    setMoving((current) => new Set(current).add(entry.id));
    setMoveErrors((current) => {
      const next = new Map(current);
      next.delete(entry.id);
      return next;
    });
    try {
      onMoveToDrafts(entry, await moveNewChatEntryToDrafts(entry.id));
    } catch (error) {
      setMoveErrors((current) => new Map(current).set(entry.id, apiErrorMessage(error, "The message could not go back to your drafts.")));
    } finally {
      setMoving((current) => {
        const next = new Set(current);
        next.delete(entry.id);
        return next;
      });
    }
  };
  const remove = async (id: string) => {
    setRemovingId(null);
    setDeleting((current) => new Set(current).add(id));
    // An entry that can't be taken back says why.
    await cancelNewChatEntry(id).catch(() => undefined);
    setDeleting((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  };
  // A message that was never sent and can still go back to the drafts: × offers that before it deletes it.
  const removingMovable = removing !== null && movable(removing);
  const removingFiles = removing?.lacking?.length ?? 0;
  const removingChat = removing !== null && !removingFiles && newChatEntryHasChat(removing);
  return (
    <>
      <ul className="space-y-2">
        {entries.toSorted(newestFirst).map((entry) => (
          <QueuedEntry
            key={entry.id}
            entry={entry}
            live={live.get(entry.id)}
            // An empty chat has nothing to lose: it goes at once.
            onRemove={() => (entry.kind === "empty" ? void removeNewChatEntry(entry.id) : setRemovingId(entry.id))}
            deleting={deleting.has(entry.id)}
            inChat={inChat}
            onEdit={onEdit}
            onMoveToDrafts={movable(entry) ? () => void moveToDrafts(entry) : undefined}
            moving={moving.has(entry.id)}
            moveError={moveErrors.get(entry.id) ?? null}
          />
        ))}
        {chats.toSorted(newestFirst).map((chat) => (
          <StartedChatRow key={chat.id} chat={chat} icon={chat.project ? icons.get(chat.project.id) : undefined} now={now} onDismiss={onDismiss && (() => onDismiss(chat.id))} />
        ))}
      </ul>
      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemovingId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{removingFiles ? (removingFiles === 1 ? "Delete this file?" : "Delete these files?") : removingChat ? "Delete this chat?" : "Delete this message?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {removingFiles
                ? `${namesInWords(removing!.lacking!)} ${removingFiles === 1 ? "isn't uploaded yet, and is" : "aren't uploaded yet, and are"} only in this browser. The message stays in its chat as a draft.`
                : removingChat
                  ? "Its message isn't sent yet, and is deleted with the chat."
                  : "It isn't sent yet."}{" "}
              This can&apos;t be undone.
              {!removingFiles && removing?.newBranch && removing.step !== "branch" ? ` The branch ${removing.branchName} stays.` : null}
              {removingMovable ? " Move it to your drafts to keep it." : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            {removingMovable ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (removing) void moveToDrafts(removing);
                  setRemovingId(null);
                }}
              >
                <Undo2 />
                Move to drafts
              </Button>
            ) : null}
            <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={() => removing && void remove(removing.id)}>
              <Trash2 />
              {removingFiles ? (removingFiles === 1 ? "Delete file" : "Delete files") : removingChat ? "Delete chat" : "Delete message"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function QueuedEntry({
  entry,
  live,
  onRemove,
  deleting,
  onMoveToDrafts,
  moving,
  moveError,
  inChat,
  onEdit,
}: {
  entry: NewChatQueueEntry;
  live: NewChatQueueLive | undefined;
  onRemove: () => void;
  deleting: boolean;
  /** Present while the failed message can go back to New Chat's drafts. */
  onMoveToDrafts?: () => void;
  moving: boolean;
  moveError: string | null;
  inChat: boolean;
  /** Opens the failed message in its chat's message box. */
  onEdit?: () => void;
}) {
  const steps = stepsOf(entry);
  const removes = entry.lacking ? (entry.lacking.length === 1 ? "Delete this file" : "Delete these files") : newChatEntryHasChat(entry) ? "Delete this chat" : "Delete this message";
  const current = entry.step === "done" ? steps.length : Math.max(0, steps.indexOf(entry.step));
  const failed = entry.status === "failed";
  // The run gate's refusal: its plan page is a link, and the account's billing is read again.
  useStorageRefusalRefresh(failed ? entry.error : null);
  const uploaded = entry.step === "files" ? uploadPercent(live) : null;
  // While its branch is created, what the creation does.
  const creationStep = useCreationStep(entry.project?.id, !failed && entry.step === "branch" ? entry.newBranch?.requestId : null);
  const icon = useProjectIcons().get(entry.project?.id ?? "");
  const text = withReferenceNames(entry.message, entry.id);
  // Two lines of the message, and all of it on demand once it has more.
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  const textRef = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const element = textRef.current;
    if (!element || expanded) return;
    const measure = () => setClipped(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded, text]);
  const editButton = onEdit ? (
    <Button type="button" variant="outline" size="sm" className="h-7 cursor-pointer px-2 text-xs" onClick={onEdit}>
      <PenLine className="size-3.5" />
      Edit message
    </Button>
  ) : null;
  // What it does now, and what holds it up, if anything does.
  const doing = entry.step === "done" ? "" : `${stepLabel(entry.step, entry)}${uploaded ? ` ${uploaded}` : ""}`;
  const held = live?.waiting ?? (live?.running ? null : "Another tab of this browser goes on with it.");
  const status = deleting ? "Deleting…" : failed ? null : (held ?? (creationStep ? `${stepLabel("branch", entry)}: ${creationStep.charAt(0).toLowerCase()}${creationStep.slice(1)}` : null));
  return (
    <li
      className={cn("rounded-xl border bg-background px-3 py-2.5 text-sm", failed ? "border-destructive/50" : "border-border")}
      data-queue-entry={entry.id}
      data-queue-status={entry.status}
      aria-busy={!failed}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {inChat ? (
            // The chat's page says where it is: here how far the message is, in one line.
            <p role="status" className={cn("flex items-start gap-1.5 text-xs font-medium tabular-nums [overflow-wrap:anywhere]", failed && !deleting ? "text-destructive" : "text-muted-foreground")}>
              {failed && !deleting ? <AlertCircle className="mt-px size-3.5 shrink-0" aria-hidden="true" /> : <Loader2 className="mt-px size-3.5 shrink-0 animate-spin" aria-hidden="true" />}
              {/* What is wrong with its worker the chat says itself. */}
              {deleting ? "Deleting…" : failed ? "Not sent" : entry.step === "worker" ? doing : (held ?? doing)}
            </p>
          ) : (
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
              {entry.kind === "draft" ? (
                <span className="rounded border border-primary/40 bg-primary/10 px-1 py-px text-[10px] font-semibold uppercase tracking-wide text-primary">Draft</span>
              ) : entry.kind === "empty" ? (
                <MessageSquareDashed className="size-3.5" aria-hidden="true" />
              ) : (
                <Send className="size-3.5" aria-hidden="true" />
              )}
              {entry.project ? (
                <>
                  {icon ? <ProjectTile icon={icon} size={14} /> : <FolderOpen className="size-3.5" aria-hidden="true" />}
                  <span>{entry.project.slug}</span>
                </>
              ) : (
                // No project: a workspace chat.
                <>
                  <NoProjectTile />
                  <span>No project</span>
                </>
              )}
              {entry.branchName ? (
                <>
                  <GitBranch className="size-3.5" aria-hidden="true" />
                  <span className="[overflow-wrap:anywhere]">{entry.branchName}</span>
                  {entry.newBranch ? <span className="rounded bg-muted px-1 text-[10px] font-medium uppercase">new</span> : null}
                </>
              ) : null}
              {/* A launch link's message: the tracker items its chat works on. */}
              {entry.launch?.workItems.length ? <WorkItemLinks items={entry.launch.workItems} compact /> : null}
              {/* An empty chat may have none. */}
              {entry.workerLabel ? (
                <>
                  <span aria-hidden="true">·</span>
                  <Monitor className="size-3.5" aria-hidden="true" />
                  <span>{entry.workerLabel}</span>
                </>
              ) : null}
              {entry.model ? (
                <>
                  <span aria-hidden="true">·</span>
                  <ModelMakerMark maker={modelMakerOf({ modelId: entry.model, connectionKind: entry.connection?.provider })} />
                  <span className="[overflow-wrap:anywhere]">{[entry.model, entry.effort, ...runOptionLabels(entry)].filter(Boolean).join(" ")}</span>
                </>
              ) : null}
            </p>
          )}
          {/* A draft that somebody made of the message shows beside it, as they wrote it. */}
          {inChat && entry.lacking ? null : (
            <>
              <p
                ref={textRef}
                id={`queue-entry-text-${entry.id}`}
                className={cn("mt-1 whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]", expanded ? "max-h-80 overflow-y-auto" : "line-clamp-2")}
              >
                {text.trim() ? text : <span className="italic text-muted-foreground">{entry.kind === "empty" ? "Empty chat" : "Attached files only"}</span>}
              </p>
              {expanded || clipped ? (
                <button
                  type="button"
                  className="mt-0.5 inline-flex cursor-pointer items-center gap-0.5 rounded text-xs font-medium text-muted-foreground hover:text-foreground"
                  aria-expanded={expanded}
                  aria-controls={`queue-entry-text-${entry.id}`}
                  onClick={() => setExpanded((open) => !open)}
                >
                  {expanded ? "Show less" : "Show all"}
                  {expanded ? <ChevronUp className="size-3.5" aria-hidden="true" /> : <ChevronDown className="size-3.5" aria-hidden="true" />}
                </button>
              ) : null}
            </>
          )}
          {entry.files.length ? (
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
              <Paperclip className="size-3 shrink-0" aria-hidden="true" />
              {(entry.lacking ?? entry.files.map((file) => file.filename)).join(", ")}
            </p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7 shrink-0 cursor-pointer text-muted-foreground"
          aria-label={removes}
          title={removes}
          disabled={deleting}
          onClick={onRemove}
        >
          <X className="size-3.5" />
        </Button>
      </div>
      {inChat ? null : (
        <ol className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs" aria-label="Progress">
          {steps.map((step, index) => {
            const state = index < current ? "done" : index > current ? "pending" : failed ? "failed" : "active";
            return (
              <li
                key={step}
                className={cn(
                  "flex items-center gap-1 tabular-nums",
                  state === "done" && "text-muted-foreground",
                  state === "active" && "font-medium text-foreground",
                  state === "failed" && "font-medium text-destructive",
                  state === "pending" && "text-muted-foreground/70",
                )}
                aria-current={state === "active" || state === "failed" ? "step" : undefined}
              >
                {state === "done" ? (
                  <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-label="Done" />
                ) : state === "active" ? (
                  <Loader2 className="size-3.5 animate-spin" aria-label="In progress" />
                ) : state === "failed" ? (
                  <AlertCircle className="size-3.5" aria-label="Failed" />
                ) : (
                  <CircleDashed className="size-3.5" aria-label="Not started" />
                )}
                {state === "active" ? doing : stepLabel(step, entry)}
              </li>
            );
          })}
        </ol>
      )}
      {failed && !deleting ? (
        <>
          <p role="alert" className="mt-2 text-xs text-destructive [overflow-wrap:anywhere]">
            {entry.error ? <PlanLinkText text={entry.error} /> : "This step failed."}
          </p>
          {moveError ? (
            <p role="alert" className="mt-1 text-xs text-destructive [overflow-wrap:anywhere]">
              {moveError}
            </p>
          ) : null}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-border/70 pt-2.5">
            {/* It is kept with the queue in this browser (new-chat-queue.ts), across reloads, until it is sent, moved or removed.
                An empty chat has nothing to keep. */}
            {entry.kind === "empty" ? null : (
              // On a line of its own where the buttons leave it less than a few words' width.
              <p className="flex min-w-0 flex-[1_1_14rem] items-center gap-1.5 text-xs text-muted-foreground">
                <HardDriveDownload className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                {newChatEntryHasChat(entry) ? (
                  <span>
                    <span className="font-medium text-foreground/80">Saved in the chat</span>
                    {entry.files.length && (!entry.complete || entry.lacking) && !entry.filesLost ? `; its ${filesOf(entry) === 1 ? "file is" : "files are"} only in this ${entry.filesInMemory ? "page" : "browser"}` : null}
                  </span>
                ) : entry.filesInMemory ? (
                  <span>
                    <span className="font-medium text-foreground/80">Its text is saved in this browser</span>; its files are only in this page
                  </span>
                ) : (
                  <span>
                    <span className="font-medium text-foreground/80">Saved in this browser</span> until you send or delete it
                  </span>
                )}
              </p>
            )}
            <div className={cn("flex shrink-0 flex-wrap items-center gap-1.5", entry.kind === "empty" && "ml-auto")}>
              {text.trim() ? (
                <CopyButton
                  text={text}
                  variant="ghost"
                  size="sm"
                  className="h-7 cursor-pointer px-2 text-xs"
                  iconClassName="size-3.5"
                  copiedIconClassName="size-3.5"
                  label="Copy message"
                  copiedLabel="Copied"
                  title="Copy the whole message"
                  copiedTitle="Copied the message"
                />
              ) : null}
              {onMoveToDrafts ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 cursor-pointer px-2 text-xs"
                  disabled={moving}
                  onClick={onMoveToDrafts}
                  title={
                    entry.project
                      ? "Put it back in the composer as a draft, with its project, branch, model and files (and a launch link's work items and share), to change and send again"
                      : "Put it back in the composer as a draft for a chat in Chats, with its model and files, to change and send again"
                  }
                >
                  {moving ? <Loader2 className="size-3.5 animate-spin" /> : <Undo2 className="size-3.5" />}
                  Move to drafts
                </Button>
              ) : null}
              {editButton}
              {newChatEntryHasChat(entry) && !inChat ? (
                <Button asChild type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs">
                  {entry.project ? (
                    <Link to={APP_ROUTE_PATHS.branchChat} params={{ projectId: entry.project.id, branchName: entry.branchName, sessionId: entry.id }}>
                      Open chat
                    </Link>
                  ) : (
                    <Link to={APP_ROUTE_PATHS.workspaceChat} params={{ sessionId: entry.id }}>
                      Open chat
                    </Link>
                  )}
                </Button>
              ) : null}
              {entry.filesLost ? null : (
                <Button type="button" variant="outline" size="sm" className="h-7 cursor-pointer px-2 text-xs" disabled={moving || deleting} onClick={() => retryNewChatEntry(entry.id)}>
                  <RotateCcw className="size-3.5" />
                  Retry
                </Button>
              )}
            </div>
          </div>
        </>
      ) : inChat ? (
        editButton && entry.step === "worker" && live?.waiting && !deleting ? <div className="mt-2 flex justify-end">{editButton}</div> : null
      ) : status ? (
        <p role="status" className="mt-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {status}
        </p>
      ) : null}
      {entry.filesInMemory && !failed && entry.step !== "send" ? (
        <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">This browser could not store the files: keep this page open until they are uploaded.</p>
      ) : null}
    </li>
  );
}
