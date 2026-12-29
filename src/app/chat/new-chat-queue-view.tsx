/**
 * New Chat's first-message queue, under its composer: each message
 * submitted there with its destination (a project's branch, or no project: a
 * workspace chat) and its progress (creating the
 * project, for the setup checklist's first task, creating the branch, creating
 * the chat, waiting for the worker, transferring files, sending), its failure
 * with Retry, and Remove. Once a message is sent (or saved as the chat's
 * draft), its slot becomes a link to the chat, until the chat is deleted: then
 * it says so instead. An empty chat (Create empty chat) has no message: its
 * slot becomes the link once the chat is created. The setup checklist's Ready
 * step shows the entries it started (`ids`).
 *
 * A long message shows all of itself on demand. A failed one says that it is
 * kept in this browser, copies its text, and, in New Chat, goes back to the
 * drafts before its chat exists (Move to drafts): × on such a message
 * offers that too, before it deletes it.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  FilePen,
  FolderOpen,
  GitBranch,
  HardDriveDownload,
  Loader2,
  MessageSquareDashed,
  Monitor,
  Paperclip,
  RotateCcw,
  Send,
  Trash2,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { useCreationStep } from "@/app/branch/creation-progress";
import { useImportProgressText } from "@/app/components/use-import-progress";
import { continuing } from "@/app/components/ssh-remote-helpers";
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
import { NoProjectTile, ProjectTile } from "@/app/sidebar/ProjectTile";
import { modelMakerOf } from "../../../shared/model-maker";
import { runOptionLabels } from "@ricsam/r5d-api/model-options";
import { APP_ROUTE_PATHS } from "../route-paths";
import { PlanLinkText, useStorageRefusalRefresh } from "../billing/ComposerStorageNotice";
import { withReferenceNames } from "./artifact-reference";
import {
  canMoveNewChatEntryToDrafts,
  markNewChatsDeleted,
  moveNewChatEntryToDrafts,
  newChatQueueSnapshot,
  removeNewChatEntry,
  retryNewChatEntry,
  subscribeNewChatQueue,
  type NewChatQueueEntry,
  type NewChatQueueLive,
  type NewChatQueueStep,
} from "./new-chat-queue";

const STEP_ORDER: readonly NewChatQueueStep[] = ["project", "branch", "session", "worker", "files", "send"];

function stepLabel(step: NewChatQueueStep, entry: NewChatQueueEntry): string {
  if (step === "project") return entry.newProject?.source === "repository" ? "Importing repository" : "Creating project";
  if (step === "branch") return "Creating branch";
  if (step === "session") return "Creating chat";
  if (step === "worker") return entry.workerLabel ? `Waiting for ${entry.workerLabel}` : "Waiting for your worker";
  if (step === "files") return entry.files.length === 1 ? "Transferring file" : `Transferring ${entry.files.length} files`;
  return entry.kind === "draft" ? "Saving draft" : "Sending message";
}

/** The steps that bring a message to its chat: an empty chat's entry has none of them. */
const SENDING_STEPS: ReadonlySet<NewChatQueueStep> = new Set<NewChatQueueStep>(["worker", "files", "send"]);

/** The steps an entry goes through: no project step for an existing project, no branch step for an existing branch,
 * no file step without files, and for an empty chat none after creating it. */
function stepsOf(entry: NewChatQueueEntry): NewChatQueueStep[] {
  return STEP_ORDER.filter(
    (step) =>
      (step !== "project" || entry.newProject) &&
      (step !== "branch" || entry.newBranch) &&
      (step !== "files" || entry.files.length > 0) &&
      (entry.kind !== "empty" || !SENDING_STEPS.has(step)),
  );
}

/** Whether the entry's chat exists: its steps after creating the project, the branch and the chat. */
const chatCreated = (entry: NewChatQueueEntry) => entry.step !== "project" && entry.step !== "branch" && entry.step !== "session";

/** The message's first line, with its references as the names of their files and skills. */
function firstLine(message: string, sessionId: string): string {
  return withReferenceNames(message.split("\n").find((candidate) => candidate.trim())?.trim() ?? "", sessionId);
}

function percent(live: NewChatQueueLive | undefined): string | null {
  const progress = live?.progress;
  if (!progress || !progress.totalBytes) return null;
  return `${Math.floor((progress.uploadedBytes / progress.totalBytes) * 100)}%`;
}

/** The chats one check names at most: the server's limit (`getDeletedChats`). The queue keeps 8 sent entries. */
const DELETED_CHECK_MAX_IDS = 50;

/**
 * Whether the chats of the sent entries shown were deleted anywhere: on another device, by an agent, or with
 * their branch or project. This browser's own deletions mark their entries as they delete (`markNewChatsDeleted`);
 * the server answers for the rest (`getDeletedChats`) when the list shows them, and again whenever the change feed
 * says the user's chats changed (its `sessions` family refreshes the query). The entries it names say from then on,
 * in every tab of this browser, that their chat was deleted. It names only deleted chats of the signed-in user, so a
 * failed check, or another account's entries in a browser it shares, change nothing.
 */
function useDeletedChatsCheck(entries: readonly NewChatQueueEntry[]) {
  const asked = entries
    .filter((entry) => entry.status === "done" && !entry.chatDeleted)
    .map((entry) => entry.id)
    .sort()
    .slice(0, DELETED_CHECK_MAX_IDS)
    .join(",");
  const check = api.getDeletedChats.useQuery({ queryKey: ["getDeletedChats", asked], queryData: { query: { ids: asked } }, enabled: asked !== "", staleTime: 0 });
  const deleted = check.data?.payload.sessionIds;
  useEffect(() => {
    if (deleted?.length) markNewChatsDeleted({ sessionIds: deleted });
  }, [deleted]);
}

/** The queue's entries, newest first: every one, or only those `ids` names (the ones the setup checklist started).
 * With `onMoveToDrafts` (New Chat), a failed message that has no chat yet can go back to the drafts: the page then
 * opens the draft it became. */
export function NewChatQueueList({
  ids,
  onMoveToDrafts,
}: { ids?: readonly string[]; onMoveToDrafts?: (entry: NewChatQueueEntry, draftId: string) => void } = {}) {
  const { entries: all, live } = useSyncExternalStore(subscribeNewChatQueue, newChatQueueSnapshot, newChatQueueSnapshot);
  const [removing, setRemoving] = useState<NewChatQueueEntry | null>(null);
  // Moves under way, and why one failed (the entry then stays), by entry id.
  const [moving, setMoving] = useState<ReadonlySet<string>>(() => new Set());
  const [moveErrors, setMoveErrors] = useState<ReadonlyMap<string, string>>(() => new Map());
  const entries = ids ? all.filter((entry) => ids.includes(entry.id)) : all;
  useDeletedChatsCheck(entries);
  if (!entries.length) return null;
  const ordered = [...entries].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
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
  // A message that was never sent and can still go back to the drafts: × offers that before it deletes it.
  const removingMovable = removing !== null && movable(removing);
  const removingFiles = removing?.files.length ?? 0;
  return (
    <section aria-label="Chats you started" className="space-y-2">
      <ul className="space-y-2">
        {ordered.map((entry) =>
          entry.status === "done" ? (
            <SentEntry key={entry.id} entry={entry} />
          ) : (
            <QueuedEntry
              key={entry.id}
              entry={entry}
              live={live.get(entry.id)}
              // An empty chat has nothing to lose: it goes at once.
              onRemove={() => (entry.kind === "empty" ? void removeNewChatEntry(entry.id) : setRemoving(entry))}
              onMoveToDrafts={movable(entry) ? () => void moveToDrafts(entry) : undefined}
              moving={moving.has(entry.id)}
              moveError={moveErrors.get(entry.id) ?? null}
            />
          ),
        )}
      </ul>
      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{removingMovable ? "Delete this message?" : "Remove this message from the queue?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {removingMovable ? (
                <>
                  It was never sent: its text{removingFiles ? ` and ${removingFiles === 1 ? "its file" : `its ${removingFiles} files`} are` : " is"} deleted
                  from this browser, and this can&apos;t be undone. Move it to your drafts to keep it.
                </>
              ) : (
                <>
                  Its text and files are deleted from this browser.
                  {removing?.draftRevision !== undefined
                    ? " Its chat keeps the message as its draft: send or discard it there."
                    : removing && chatCreated(removing)
                      ? " The chat it created stays, without this message."
                      : removing?.newBranch && removing.step !== "branch"
                        ? " The branch it created stays."
                        : removing?.newProject && (removing.step !== "project" || removing.newProject.projectId)
                          ? " The project it created stays."
                          : null}
                </>
              )}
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
                  setRemoving(null);
                }}
              >
                <Undo2 />
                Move to drafts
              </Button>
            ) : null}
            <AlertDialogAction
              className={removingMovable ? buttonVariants({ variant: "destructive" }) : undefined}
              onClick={() => {
                if (removing) void removeNewChatEntry(removing.id);
                setRemoving(null);
              }}
            >
              {removingMovable ? (
                <>
                  <Trash2 />
                  Delete
                </>
              ) : (
                "Remove"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/** Where the entry's chat is, as its line names it: its project and branch, or a workspace chat. */
const placeText = (entry: NewChatQueueEntry) => (entry.project ? `${entry.project.slug} / ${entry.branchName}` : "No project");

/** A link to the entry's chat, which exists: on its project's branch, or a workspace chat. */
function ChatLink({ entry, className, title, children }: { entry: NewChatQueueEntry; className?: string; title?: string; children: ReactNode }) {
  return entry.project ? (
    <Link to={APP_ROUTE_PATHS.branchChat} params={{ projectId: entry.project.id, branchName: entry.branchName, sessionId: entry.id }} className={className} title={title}>
      {children}
    </Link>
  ) : (
    <Link to={APP_ROUTE_PATHS.workspaceChat} params={{ sessionId: entry.id }} className={className} title={title}>
      {children}
    </Link>
  );
}

/** What became of a done entry: its slot's mark and first word. */
const DONE: Record<NewChatQueueEntry["kind"], { icon: LucideIcon; label: string }> = {
  send: { icon: Check, label: "Sent" },
  draft: { icon: FilePen, label: "Draft saved" },
  empty: { icon: MessageSquareDashed, label: "Created" },
};

/** A sent (or saved) message, or an empty chat that was created: its slot is a link to its chat, or, once the chat was
 * deleted, its first line without a link, saying that the chat was deleted, until it is dismissed. */
function SentEntry({ entry }: { entry: NewChatQueueEntry }) {
  const { icon: Icon, label } = DONE[entry.kind];
  const preview = entry.kind === "empty" ? "Empty chat" : firstLine(entry.message, entry.id) || "Attached files";
  const where = placeText(entry);
  const deleted = !!entry.chatDeleted;
  // Where it went, as its line names it: "Sent in web-app / main", "Sent in Chats".
  const done = `${label} in ${where}`;
  const line = (
    <>
      <span className="text-muted-foreground">{label}:</span> {preview}
      <span className="text-muted-foreground"> · {where}</span>
    </>
  );
  return (
    <li
      className="flex items-center gap-2 rounded-xl border border-border/70 bg-background px-3 py-2 text-sm"
      data-queue-entry={entry.id}
      data-queue-status="done"
      data-queue-chat={deleted ? "deleted" : undefined}
    >
      <Icon className={cn("size-4 shrink-0", deleted ? "text-muted-foreground" : "text-emerald-600 dark:text-emerald-400")} aria-hidden="true" />
      {deleted ? (
        <>
          <span className="min-w-0 flex-1 truncate text-muted-foreground" title={`${done}. Its chat has been deleted.`}>
            {line}
          </span>
          <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">Chat deleted</span>
        </>
      ) : (
        <ChatLink entry={entry} className="min-w-0 flex-1 truncate hover:underline" title={`${done}: open the chat`}>
          {line}
        </ChatLink>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-7 shrink-0 cursor-pointer text-muted-foreground"
        aria-label="Dismiss"
        title="Dismiss"
        onClick={() => void removeNewChatEntry(entry.id)}
      >
        <X className="size-3.5" />
      </Button>
    </li>
  );
}

function QueuedEntry({
  entry,
  live,
  onRemove,
  onMoveToDrafts,
  moving,
  moveError,
}: {
  entry: NewChatQueueEntry;
  live: NewChatQueueLive | undefined;
  onRemove: () => void;
  /** Present while the failed message can go back to New Chat's drafts. */
  onMoveToDrafts?: () => void;
  moving: boolean;
  moveError: string | null;
}) {
  const steps = stepsOf(entry);
  const current = entry.step === "done" ? steps.length : Math.max(0, steps.indexOf(entry.step));
  const failed = entry.status === "failed";
  // The run gate's refusal: its plan page is a link, and the account's billing is read again.
  useStorageRefusalRefresh(failed ? entry.error : null);
  const uploaded = entry.step === "files" ? percent(live) : null;
  // While its branch is created, what the creation does.
  const creationStep = useCreationStep(entry.project?.id, !failed && entry.step === "branch" ? entry.newBranch?.requestId : null);
  // While its new project's repository is imported, where the import is.
  const importStep = useImportProgressText({
    projectId: entry.newProject?.projectId,
    slug: entry.project?.slug,
    repositoryId: entry.newProject?.source === "repository" ? entry.newProject.repositoryId : null,
    enabled: !failed && entry.step === "project" && entry.newProject?.source === "repository",
  });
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
  const status = failed
    ? null
    : live?.waiting ??
      (live?.running
        ? uploaded
          ? `${stepLabel("files", entry)}: ${uploaded}`
          : creationStep
            ? `${stepLabel("branch", entry)}: ${creationStep.charAt(0).toLowerCase()}${creationStep.slice(1)}`
            : importStep
              ? `${stepLabel("project", entry)}: ${continuing(importStep)}`
              : null
        : "Continues in another tab of this browser, or when you open New Chat again.");
  return (
    <li
      className={cn("rounded-xl border bg-background px-3 py-2.5 text-sm", failed ? "border-destructive/50" : "border-border")}
      data-queue-entry={entry.id}
      data-queue-status={entry.status}
      aria-busy={!failed}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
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
                {entry.newProject ? <span className="rounded bg-muted px-1 text-[10px] font-medium uppercase">new</span> : null}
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
          {entry.files.length ? (
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
              <Paperclip className="size-3 shrink-0" aria-hidden="true" />
              {entry.files.map((file) => file.filename).join(", ")}
            </p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7 shrink-0 cursor-pointer text-muted-foreground"
          aria-label="Remove from the queue"
          title="Remove from the queue"
          onClick={onRemove}
        >
          <X className="size-3.5" />
        </Button>
      </div>
      <ol className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs" aria-label="Progress">
        {steps.map((step, index) => {
          const state = index < current ? "done" : index > current ? "pending" : failed ? "failed" : "active";
          return (
            <li
              key={step}
              className={cn(
                "flex items-center gap-1",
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
              {stepLabel(step, entry)}
            </li>
          );
        })}
      </ol>
      {failed ? (
        <>
          <p role="alert" className="mt-2 text-xs text-destructive [overflow-wrap:anywhere]">
            {entry.error ? <PlanLinkText text={entry.error} /> : "This step failed."}
            {entry.draftRevision !== undefined ? " The message waits as the chat's draft too." : null}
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
              <p className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground">
                <HardDriveDownload className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                {entry.filesInMemory ? (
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
              {chatCreated(entry) ? (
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
              <Button type="button" variant="outline" size="sm" className="h-7 cursor-pointer px-2 text-xs" disabled={moving} onClick={() => retryNewChatEntry(entry.id)}>
                <RotateCcw className="size-3.5" />
                Retry
              </Button>
            </div>
          </div>
        </>
      ) : status ? (
        <p role="status" className="mt-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {status}
        </p>
      ) : null}
      {entry.filesInMemory && !failed && entry.step !== "send" ? (
        <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">This browser could not store the files: keep this page open until they are transferred.</p>
      ) : null}
    </li>
  );
}
