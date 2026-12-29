import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { markdownPlainText } from "../../../shared/markdown-text";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  ArrowDown,
  ArrowUp,
  Bot,
  ChevronDown,
  CircleHelp,
  CirclePause,
  Clock,
  FilePen,
  GripVertical,
  Hourglass,
  Loader2,
  MessageSquareReply,
  MoreHorizontal,
  PenLine,
  Sparkles,
  Terminal,
  Trash2,
  User,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Fragment, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { api } from "@/api/client";
import type { QueuedMessages as QueuedMessageEntries } from "../../../shared/chat-queue";
import { messageContinues, type ChatSession } from "../../../shared/chat-session";
import type { QueuedMessageUpdate, SaveSessionDraft } from "../../../shared/session-draft";
import { QUEUED_EDIT_IDLE_MS, type QueuedMessageHold } from "../../../shared/queued-message-hold";
import type { SessionTarget } from "../../../shared/session-target";
import { describeMessageOriginParts, formatMessageAttribution, messageSentBy, sentByName, type MessageOriginParts } from "../../../shared/message-origin";
import { getMessageDeliveryInfo, MESSAGE_DELIVERY_OPTIONS } from "./delivery-selector";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import type { ModelMaker } from "../../../shared/model-maker";
import { messageModelFields, recordedSelectionLabel, type ModelProviders } from "./model-selection";
import { contextSelectionOf, shownSelectionOf } from "../../../shared/model-selection";
import { cliBindingRefusal, type CliBinding } from "../../../shared/cli-binding";
import { contextAgent } from "./cli-availability";
import { ChatBanner } from "./chat-banner";
import { MessageEditor, type MessageEditorResult, type TeammateEditing } from "./message-editor";
import { useQueuedEditHold } from "./queued-edit-hold";
import { useListReorder, type ListReorderHandleProps } from "@/app/components/use-list-reorder";
import type { AvailableArtifact } from "./composer";
import { splitSkillReferences } from "../../../shared/skill-references";
import { withReferenceNames } from "./artifact-reference";
import { SkillChip } from "./skill-reference-node";
import { TypedText } from "./user-message-content";
import { isPublicReadTeam } from "../../../shared/public-sessions";

type QueuedMessageEntry = QueuedMessageEntries[number];
/** The two deliveries a queued item can wait with; Force is an action, never a stored state. */
type PendingDelivery = "queue" | "steer";

/** What editing a queued message in the embedded composer needs. `teammate`: it is edited by a teammate with prompt
 * access, whose words run on the model and worker the owner chose for them. */
export type QueuedMessageEditing = {
  sessionId: string;
  target: SessionTarget | null;
  sessionWorkerLabel: string | null;
  /** A workspace remediation chat's messages can't choose a worker. */
  workerFixed: boolean;
  /** The conversation's artifacts folder, for the editor. */
  artifacts?: readonly AvailableArtifact[];
  teammate?: TeammateEditing;
  /** Saves a new draft of the chat: what was written for a message that left the queue meanwhile. */
  saveDraft: (draft: SaveSessionDraft) => Promise<unknown>;
};

/** What the owner, and a teammate with prompt access, does to a queued message: change how it waits, deliver it now, take it out of the queue, hold it
 * while editing it, or move it in the queue. */
export type QueuedMessageActions = {
  /** Rejects when the edit was refused (the session's error banner says why too). */
  editQueuedMessage: (id: string, update: QueuedMessageUpdate) => Promise<void>;
  dequeueMessage: (id: string) => void;
  /** Force delivery: the queued message replaces the agent's current tool round, resuming a stopped session. */
  sendNowMessage: (id: string) => void;
  /**
   * Hold the message while its editor is open, or renew the hold (shared/queued-message-hold.ts): the agent receives
   * neither it nor the Queue and Steer messages after it meanwhile. Rejects when refused; `report: false` (a
   * renewal) keeps the failure out of the error banner.
   */
  holdQueuedMessage: (id: string, options?: { report?: boolean }) => Promise<QueuedMessageHold>;
  /** Release that hold: the editor closed without saving. `keepalive`: the page is going away. */
  releaseQueuedMessage: (id: string, options?: { keepalive?: boolean }) => Promise<void>;
  /** Move the message right before queued message `before`, or last (null). Rejects when refused (the error banner says why too). */
  moveQueuedMessage: (id: string, before: string | null) => Promise<void>;
};

/** A teammate reading a shared session's queue through its team: read-only,
 * with the models as the owner's catalog names them. `ownerName` names the owner's messages; null when the owner reads
 * their own session through the team, whose messages need no name, as in their chat. `changes`: with the owner's prompt
 * access, they do to its messages what the owner does. */
export type QueuedMessagesReader = {
  team: string;
  sessionId: string;
  ownerName: string | null;
  viewerId?: string | null;
  changes?: QueuedMessageActions & { editing: QueuedMessageEditing; movingQueuedMessage: boolean };
};

type QueuedMessagesProps = { state: Pick<ChatSession, "queuedMessages" | "status" | "agentRunning" | "resumeState" | "cliBinding"> } & (
  | (QueuedMessageActions & {
      /** Every model the account offers here, which name each message's model; the editor offers those the conversation may run on (`cliBinding`). */
      providers: ModelProviders;
      /** Absent: messages are not editable here. */
      editing?: QueuedMessageEditing;
      /** A move is in flight: the drag handles and Move up / Move down wait for it. */
      movingQueuedMessage?: boolean;
      /** In a team's own chat, the member at the page: they change every message, whoever wrote it. */
      viewerId?: string | null;
      reader?: undefined;
    })
  | { reader: QueuedMessagesReader }
);

/** What holds queued delivery. Until the user acts: interrupted tool calls
 * whose replay waits for the user's confirmation, or an explicit Stop or
 * infrastructure stop, each lifted by resuming the session. By itself
 * (`held`): the chat waits for something outside it, such as its worker or
 * maintenance, and every queued message waits with it, a forced one too. */
export type QueueGate = "replay" | "stopped" | "held" | null;
export function queueGate(state: Pick<ChatSession, "status" | "agentRunning" | "resumeState">): QueueGate {
  const resume = state.resumeState;
  if (!state.agentRunning && resume.resumable && resume.reason === "pending_tool_calls" && resume.requiresConfirmation) return "replay";
  if (state.status.status === "stopped") return "stopped";
  return !state.agentRunning && state.status.status === "synchronizing" ? "held" : null;
}

export function getPendingDelivery(entry: QueuedMessageEntry): PendingDelivery | "force" {
  const delivery = entry.value.delivery ?? (entry.value.subagentFinished ? "steer" : "queue");
  return delivery;
}

/**
 * How holds show on each queued message (shared/queued-message-hold.ts): `editing`, the one this tab's editor holds;
 * `held`, one held elsewhere (another tab or device, or, for a teammate, its owner's editor); `waits`, a Queue or
 * Steer message after either, which the agent doesn't get until the edit is saved or cancelled. A retained Force
 * doesn't wait.
 */
export type QueuedHoldState = "editing" | "held" | "waits" | null;
export function queuedHoldStates(entries: readonly QueuedMessageEntry[], editingKey: string | null): QueuedHoldState[] {
  let heldAbove = false;
  return entries.map((entry) => {
    const hold: QueuedHoldState =
      entry.key === editingKey ? "editing" : entry.heldUntil ? "held" : heldAbove && getPendingDelivery(entry) !== "force" ? "waits" : null;
    if (hold === "editing" || hold === "held") heldAbove = true;
    return hold;
  });
}

/** The editor this tab has open: its queued message as it was when it opened, and whether its save is in flight. */
type OpenEditor = { entry: QueuedMessageEntry; saving: boolean };
/** A card of the list: its message's place in the queue, null for an editor whose message is gone from it. The editor
 * keeps its `key` whatever the message's becomes. */
type QueueCard = { key: string; entry: QueuedMessageEntry; index: number | null; edited: boolean };

const queuedFiles = (entry: QueuedMessageEntry) => JSON.stringify(entry.value.attachments ?? []);

/**
 * Where the queue has the message an editor opened on. `waits`: itself, or what replaced it with the same text and files
 * (somebody chose Queue or Steer for it), which the editor goes on editing. `changed`: what replaced it with other words.
 * -1 where there is none: it was sent (Force now included) or taken out. What replaces a message keeps its `queuedAt`.
 */
export function editedMessage(entries: readonly QueuedMessageEntry[], opened: QueuedMessageEntry): { waits: number; changed: number } {
  const own = entries.findIndex((entry) => entry.key === opened.key);
  if (own >= 0) return { waits: own, changed: -1 };
  const next = entries.findIndex((entry) => entry.queuedAt === opened.queuedAt && getPendingDelivery(entry) !== "force");
  const same = next >= 0 && entries[next]!.value.message === opened.value.message && queuedFiles(entries[next]!) === queuedFiles(opened);
  return same ? { waits: next, changed: -1 } : { waits: -1, changed: next };
}

/** What happens to a queued item next, in the words the delivery selector uses. */
export function describeQueuedDelivery(delivery: PendingDelivery | "force", gate: QueueGate): string {
  switch (delivery) {
    case "queue":
      return gate === "held"
        ? "Waits until the chat goes on and the agent finishes its current turn."
        : gate
        ? "Waits until the chat is resumed and its current turn finishes."
        : "Waits until the agent finishes its current turn.";
    case "steer":
      return gate === "held"
        ? "Joins the agent's next model request once the chat goes on."
        : gate === "replay"
        ? "Joins the next model request after Review and resume has run the interrupted action. Force now continues at once without it."
        : gate
        ? "Chat stopped: Resume is required before it can join the next model request. Force now resumes the chat at once."
        : "Joins the agent's next model request, after the next tool results.";
    case "force":
      return gate === "held"
        ? "Force retained: joins the agent's first model request once the chat goes on."
        : gate
        ? "Resume delivers urgent messages in order and abandons the interrupted action instead of retrying it."
        : "Force retained across a stop: joins the agent's next model request.";
  }
}

/**
 * What "Force now" does to this item. It is an action, distinct from how the
 * item waits: it never merely joins the next model request like a Steer. A
 * chat that is `held` offers none: nothing reaches its agent now.
 */
export function describeForceNow(gate: QueueGate, target: "message" | "response"): string {
  if (gate === "held") return "Not while the chat waits: nothing reaches the agent before the chat goes on.";
  if (target === "response") {
    return gate === "stopped"
      ? "Resumes the stopped chat and applies this response to the pending request at once."
      : "Applies this response to the pending request at once.";
  }
  return gate === "replay"
    ? "Continues from this message at once: the agent receives the interrupted action as not run, instead of running it again."
    : gate
    ? "Resumes the stopped chat and continues from this message, abandoning its interrupted action instead of retrying it."
    : "Aborts the agent's current tool round and continues from this message.";
}

/**
 * The user's reply to one of the agent's requests: answers to its
 * questions, the environment variables it asked for, or a dismissal. It
 * steers: the agent reads it at its next step, or when it continues. It has
 * no Queue/Steer choice. A quiet dismissal (`quiet`) reaches no one: it waits
 * only for the working agent's next step, which records it without telling
 * the agent, so it has nothing to edit and no Force now (which would deliver
 * it); removing it opens the request again.
 */
export type QueuedInteractiveResponse =
  | { kind: "answers"; summary: string; question: string }
  | { kind: "environment"; summary: string; question: string }
  | { kind: "dismissal"; summary: string; question: string; quiet?: true };

export function getQueuedInteractiveResponse(entry: QueuedMessageEntry): QueuedInteractiveResponse | null {
  const { answers, envResponse, reply } = entry.value;
  if (reply?.dismissed && reply.quiet) {
    return { kind: "dismissal", summary: "Dismissed without telling the agent", question: "Closes the request at the agent's next step; the agent isn't told", quiet: true };
  }
  if (reply?.dismissed) {
    return { kind: "dismissal", summary: "Dismissed without answering", question: "The agent learns that you dismissed its request" };
  }
  if (answers?.length) {
    // The agent's questions and option labels are Markdown; the one-line
    // summary reads them as plain text. The user's own answer stays as typed.
    // A question the reply left open, its notes standing in, has none.
    const summary = answers
      .map((answer) => answer.selectedLabels.map(markdownPlainText).join(", ") || answer.customAnswer || answer.selectedOptionIds.join(", ") || "No answer")
      .join("; ");
    return { kind: "answers", summary, question: answers.map((answer) => markdownPlainText(answer.question)).join(" · ") };
  }
  if (envResponse !== undefined) {
    return { kind: "environment", summary: "Environment variables provided", question: "Applied to the agent's environment request" };
  }
  return null;
}

const SENDER_ICONS: Record<MessageOriginParts["kind"], LucideIcon> = {
  user: User,
  agent: Bot,
  worker: Terminal,
  platform: Sparkles,
  unverified: User,
  unattributed: User,
};

/**
 * The compact sender line: the kind is an icon (never the word "Agent" ahead
 * of a session whose name already starts with it) and the subject is the
 * server-verified session, worker or platform. A plain message from the
 * signed-in user carries no line, as in the transcript. A teammate's read
 * (`reader`) names the owner over the owner's messages and no worker, as the
 * shared transcript does (`ownerMessageLabel`, `useNamesWorkers`).
 */
export function getQueuedSender(entry: QueuedMessageEntry, reader?: { ownerName: string | null; viewerId?: string | null }, viewer = reader?.viewerId): { kind: MessageOriginParts["kind"]; label: string; title: string } | null {
  const { sender, origin } = entry.value;
  const naming = reader ? { workers: false } : {};
  const ownerName = reader?.ownerName ?? null;
  // A teammate's message with the owner's prompt access, or a member's in the team's own chat, names them, "You" for
  // themselves.
  const sentBy = messageSentBy({ origin });
  if (sentBy) {
    const who = viewer && viewer === sentBy.userId ? "You" : sentByName(sentBy);
    const parts = describeMessageOriginParts({ origin, sender }, naming);
    return { kind: "user", label: parts.subject ? `${who} · ${parts.subject}` : who, title: formatMessageAttribution({ origin, sender }, naming) };
  }
  if (!sender && (!origin || origin.kind === "user")) return ownerName ? { kind: "user", label: ownerName, title: `From ${ownerName}` } : null;
  const parts = describeMessageOriginParts({ origin, sender }, naming);
  const you = ownerName ?? "You";
  const label =
    parts.kind === "user" ? `${you} · ${parts.subject}` : parts.kind === "unverified" ? `${parts.subject} (unverified sender)` : parts.subject;
  return { kind: parts.kind, label, title: formatMessageAttribution({ origin, sender }, naming) };
}

/** Per-item callbacks; kept separate from the list so the wiring can be tested without a renderer. `viewerId`: the viewer
 * of a chat that isn't theirs, or that is their team's, for whom another person's message stays as a draft. */
export function queuedItemHandlers(entry: QueuedMessageEntry, actions: QueuedMessageActions, viewerId?: string | null): QueuedMessageItemActions {
  const { origin, reply } = entry.value;
  return {
    keepsAsDraft: viewerId !== undefined && origin?.kind === "user" && !reply && messageSentBy({ origin })?.userId !== viewerId,
    onSetDelivery: (delivery) => {
      if (getPendingDelivery(entry) === delivery) return;
      // Do not resend text from this render: another client may have edited it.
      void actions.editQueuedMessage(entry.key, { delivery }).catch(() => undefined);
    },
    onForceNow: () => actions.sendNowMessage(entry.key),
    onRemove: () => actions.dequeueMessage(entry.key),
  };
}

/** What the owner, a teammate with prompt access, and every member in a team's own chat, can do to one queued item. */
export type QueuedMessageItemActions = {
  onSetDelivery: (delivery: PendingDelivery) => void;
  onForceNow: () => void;
  onRemove: () => void;
  /** Taken out of the queue, it stays as one of the chat's drafts: a person's message that somebody else takes out, whose
   * writer thinks it is on its way. */
  keepsAsDraft?: boolean;
};

/** Moving one queued item in a queue of two or more (use-list-reorder.ts). */
export type QueuedMessageItemReorder = {
  /** The drag handle's pointer drag (mouse, pen, touch) and arrow keys. */
  handle: ListReorderHandleProps;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  /** A move is in flight: the handle and Move up / Move down wait for it. */
  disabled: boolean;
  /** This item is being dragged: it is lifted above the others, which slide aside where it would land. */
  dragging: boolean;
};

export interface QueuedMessageItemProps {
  entry: QueuedMessageEntry;
  /** The model it runs on (with its maker's mark), with its effort and worker, as one line; its title names the provider too. */
  executionLabel: ReactNode;
  /** Why it can't run as it is, such as a refusal of the conversation's agent binding: a line under the card's two rows. */
  executionNote?: ReactNode;
  gate: QueueGate;
  /** The embedded composer editing this item, shown in the card's place. */
  editor: ReactNode | null;
  /** Absent: the item can't be edited here. */
  onStartEdit?: () => void;
  /** Another editor holds text for a message that left the queue: it is saved or cancelled first. */
  editWaits?: boolean;
  /** Absent: read-only, a teammate's read without prompt access (`reader`): how it waits shows, nothing changes it. */
  actions?: QueuedMessageItemActions;
  /** A teammate reads it through the team: the owner's name over the owner's messages, no worker in its sender line. */
  reader?: { ownerName: string | null; viewerId?: string | null };
  /** In a team's own chat, the member at the page: their messages read "You". */
  viewer?: string | null;
  /** How a hold shows on it (`queuedHoldStates`): held by an editor elsewhere, or waiting for one above it. */
  hold?: QueuedHoldState;
  /** Absent: it doesn't move (a read-only queue, a queue of one). */
  reorder?: QueuedMessageItemReorder;
}

const PENDING_DELIVERIES: readonly PendingDelivery[] = ["queue", "steer"];

let queuedTimeToday: Intl.DateTimeFormat | undefined;
let queuedTimeEarlier: Intl.DateTimeFormat | undefined;
/** When a message was queued, as its card shows it: the time when it was today, else the day (its title has both). */
function formatQueuedTime(timestamp: string): string | null {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  if (date.toDateString() === new Date().toDateString()) {
    queuedTimeToday ??= new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
    return queuedTimeToday.format(date);
  }
  queuedTimeEarlier ??= new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
  return queuedTimeEarlier.format(date);
}

/**
 * One queued item in two rows, compact enough for a phone (the owner's choice of 16 Dec 2026). The first row holds
 * its text, up to two lines and after its sender when the owner didn't type it, which opens the whole message; when
 * it was queued; a chip while it is edited elsewhere; and the owner's drag handle and actions menu (edit, move,
 * remove). The second holds how it waits (Queue or Steer, or what kind of reply it is), the model, effort and worker
 * it runs on (the provider in its title), and the separate, deliberate Force now, its icon alone in a narrow card.
 * Behind a message being edited, an hourglass before its time says that it waits. Below the rows, only when it
 * applies: why it can't run as it is. The delivery semantics live once in the list's legend and in each control's title rather than in a sentence under
 * every card. Read-only (no `actions`), it shows how the item waits and nothing that changes it.
 */
export function QueuedMessageItem({
  entry,
  executionLabel,
  executionNote,
  gate,
  editor,
  onStartEdit,
  editWaits = false,
  actions,
  reader,
  viewer,
  hold = null,
  reorder,
}: QueuedMessageItemProps) {
  const sender = getQueuedSender(entry, reader, viewer);
  const SenderIcon = sender ? SENDER_ICONS[sender.kind] : null;
  const response = getQueuedInteractiveResponse(entry);
  const whose = !(reader || viewer) || sender?.label === "You" ? "Your" : sender ? `${sender.label}'s` : "Its owner's";
  // A quiet dismissal runs nowhere and must never be forced: it would be delivered.
  const quiet = response?.kind === "dismissal" && response.quiet === true;
  const delivery = getPendingDelivery(entry);
  const forceTitle = `Force now: ${describeForceNow(gate, response ? "response" : "message")}`;
  const preview = entry.value.message.trim();
  // What a person wrote: its references read as they do in the composer. A skill's reference in an agent's message is a link.
  const written = !entry.value.origin || entry.value.origin.kind === "user";
  const text = written ? <WrittenPreview text={preview} /> : preview;
  const queuedTime = formatQueuedTime(entry.queuedAt);
  const fullQueuedTime = queuedTime ? new Date(entry.queuedAt).toLocaleString(undefined, { timeZoneName: "short" }) : null;
  const held = hold === "held" && !editor;
  const time = queuedTime ? (
    <time dateTime={entry.queuedAt} title={`Queued ${fullQueuedTime}`} className="shrink-0 tabular-nums">
      <span className="sr-only">Queued </span>
      {queuedTime}
    </time>
  ) : null;

  return (
    <li
      className={cn(
        "min-w-0 rounded-md border border-border bg-background px-2 py-1 text-xs",
        // Its rows follow the card's own width (Force now's label); not around an editor, which brings its own layout.
        !editor && "@container/queued",
        // Lifted while dragged: it follows the pointer (use-list-reorder.ts) above the others, opaque, so that the
        // cards it passes don't show through it.
        reorder?.dragging && "relative z-10 border-primary/40 shadow-xl ring-2 ring-primary/20",
      )}
      data-reorder-key={entry.key}
    >
      {editor ? (
        <>
          {queuedTime ? (
            <p className="mt-0.5 mb-1 text-[11px] tabular-nums text-muted-foreground">
              Queued{" "}
              <time dateTime={entry.queuedAt} title={`Queued ${fullQueuedTime}`}>
                {queuedTime}
              </time>
            </p>
          ) : null}
          {editor}
        </>
      ) : (
        <>
          <div className="flex min-w-0 items-start gap-2">
            <Dialog>
              <DialogTrigger asChild>
                <button
                  type="button"
                  className="min-w-0 flex-1 cursor-pointer rounded-sm py-1.5 text-left text-foreground [overflow-wrap:anywhere] hover:text-foreground/75 focus-visible:outline-2 focus-visible:outline-ring"
                  title="Show the whole message"
                >
                  <span className="line-clamp-2">
                    {sender && SenderIcon ? (
                      <span className="text-muted-foreground" title={sender.title}>
                        <SenderIcon className="mr-1 inline size-3 align-[-2px]" aria-hidden="true" />
                        {sender.label}
                        <span aria-hidden="true"> · </span>
                      </span>
                    ) : null}
                    {response ? (
                      <>
                        <MessageSquareReply className="mr-1 inline h-3 w-3 align-[-2px] text-primary" aria-hidden="true" />
                        <span className="font-medium">{response.summary}</span>
                        {preview || response.question ? (
                          <span className="text-muted-foreground">
                            <span aria-hidden="true"> · </span>
                            {preview ? text : response.question}
                          </span>
                        ) : null}
                      </>
                    ) : (
                      text
                    )}
                  </span>
                </button>
              </DialogTrigger>
              <DialogContent className="max-h-[85svh] sm:max-w-2xl flex flex-col">
                <DialogHeader className="pr-6">
                  <DialogTitle>Queued message</DialogTitle>
                  <DialogDescription>
                    {sender?.label ?? "Your queued message"} · Read-only preview
                    {fullQueuedTime && <time dateTime={entry.queuedAt} className="mt-1 block">Queued {fullQueuedTime}</time>}
                  </DialogDescription>
                </DialogHeader>
                <div className="min-h-0 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere] text-sm">
                  {response && (
                    <p className="mb-3">
                      {response.summary}
                      {"\n"}
                      {response.question}
                    </p>
                  )}
                  {written ? <TypedText text={entry.value.message} attachments={entry.value.attachments} /> : entry.value.message}
                </div>
              </DialogContent>
            </Dialog>
            <div className="flex min-h-7 shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
              {hold === "waits" ? (
                // Behind a message being edited: an hourglass, so the card keeps its two rows; the queue's header says why.
                <span className="inline-flex shrink-0" title="Waits for the message being edited above">
                  <Hourglass className="size-3" aria-hidden="true" />
                  <span className="sr-only">Waits for the message being edited above.</span>
                </span>
              ) : null}
              {time}
              {held ? <EditingChip reader={!!reader} /> : null}
              {actions && reorder ? (
                <button
                  type="button"
                  {...reorder.handle}
                  data-reorder-handle=""
                  aria-label="Move queued message"
                  aria-disabled={reorder.disabled || undefined}
                  title="Drag to move this message in the queue (or focus it and press ↑ or ↓)"
                  // No panning or long-press callout from the handle: a touch on it drags the card.
                  className="inline-flex h-7 w-7 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-md text-muted-foreground [-webkit-touch-callout:none] hover:bg-muted/60 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing aria-disabled:cursor-default aria-disabled:opacity-50"
                >
                  <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
              {actions ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="h-7 w-7 shrink-0 touch-manipulation cursor-pointer text-muted-foreground"
                      aria-label="More actions for this queued message"
                      title={reorder ? "Edit, move or remove this queued message" : "Edit or remove this queued message"}
                    >
                      <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    {onStartEdit ? (
                      <DropdownMenuItem disabled={editWaits} onSelect={onStartEdit} aria-label="Edit message">
                        <PenLine aria-hidden="true" />
                        Edit
                      </DropdownMenuItem>
                    ) : null}
                    {reorder ? (
                      <>
                        <DropdownMenuItem disabled={reorder.disabled || !reorder.canMoveUp} onSelect={reorder.onMoveUp}>
                          <ArrowUp aria-hidden="true" />
                          Move up
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={reorder.disabled || !reorder.canMoveDown} onSelect={reorder.onMoveDown}>
                          <ArrowDown aria-hidden="true" />
                          Move down
                        </DropdownMenuItem>
                      </>
                    ) : null}
                    {onStartEdit || reorder ? <DropdownMenuSeparator /> : null}
                    {actions.keepsAsDraft ? (
                      <DropdownMenuItem onSelect={actions.onRemove}>
                        <FilePen aria-hidden="true" />
                        Move to drafts
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem variant="destructive" onSelect={actions.onRemove} aria-label="Remove from queue">
                        <Trash2 aria-hidden="true" />
                        Remove from queue
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
          </div>
          <div className="mt-0.5 mb-0.5 flex min-w-0 items-center gap-1.5">
            {response ? (
              <span
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 font-medium text-primary"
                title={
                  quiet
                    ? `${whose} dismissal: it closes the request at the agent's next step without telling the agent`
                    : `${whose} reply to the agent's request: the agent reads it at its next step`
                }
              >
                <MessageSquareReply className="h-3 w-3" aria-hidden="true" />
                {response.kind === "answers" ? "Answer" : response.kind === "environment" ? "Env response" : "Dismissal"}
              </span>
            ) : !actions ? (
              // Read-only: how it waits.
              <DeliveryChip delivery={delivery} gate={gate} />
            ) : (
              <div
                role="radiogroup"
                aria-label="Pending delivery"
                className="inline-flex shrink-0 overflow-hidden rounded-md border border-border"
                title="How this message waits: Queue until the turn ends, or Steer into the next model request"
              >
                {PENDING_DELIVERIES.map((option) => {
                  const info = getMessageDeliveryInfo(option);
                  const Icon = info.icon;
                  const checked = delivery === option;
                  return (
                    <label
                      key={option}
                      title={describeQueuedDelivery(option, gate)}
                      className={cn(
                        "inline-flex h-7 min-w-[3.5rem] items-center justify-center gap-1 px-2 touch-manipulation transition-colors cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2",
                        checked ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                      )}
                    >
                      <input
                        type="radio"
                        name={`queued-delivery-${entry.key}`}
                        value={option}
                        checked={checked}
                        onChange={() => actions.onSetDelivery(option)}
                        aria-label={`${info.label}: ${info.description}`}
                        className="sr-only"
                      />
                      <Icon className="h-3 w-3" aria-hidden="true" />
                      {info.label}
                    </label>
                  );
                })}
              </div>
            )}
            {delivery === "force" && !response && (
              <span
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 font-medium text-primary"
                title={describeQueuedDelivery("force", gate)}
              >
                <Zap className="h-3 w-3" aria-hidden="true" />
                Force retained
              </span>
            )}
            <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">{quiet ? null : executionLabel}</span>
            {quiet || !actions || gate === "held" ? null : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 shrink-0 gap-1 px-2 has-[>svg]:px-2 text-xs touch-manipulation cursor-pointer"
                onClick={actions.onForceNow}
                aria-label="Force now"
                title={forceTitle}
              >
                <Zap className="size-3" aria-hidden="true" />
                {/* Its icon alone where the card is narrow, as on a phone. */}
                <span className="hidden @min-[24rem]/queued:inline">Force now</span>
              </Button>
            )}
          </div>
          {executionNote ? (
            <p role="note" className="mb-0.5 text-[11px] text-amber-700 dark:text-amber-400 [overflow-wrap:anywhere]">
              {executionNote}
            </p>
          ) : null}
        </>
      )}
    </li>
  );
}

/** A person's message on its card, which is a button: the skills it names as chips, its files by their names. */
function WrittenPreview({ text }: { text: string }) {
  return splitSkillReferences(text).map((segment, index) =>
    segment.kind === "skill" ? <SkillChip key={index} name={segment.reference.name} /> : <Fragment key={index}>{withReferenceNames(segment.text)}</Fragment>,
  );
}

/** A queued message held by an editor elsewhere: another tab or device of its owner, or, for a teammate, the owner's. */
function EditingChip({ reader }: { reader: boolean }) {
  return (
    <span
      className="inline-flex h-5 shrink-0 items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 font-medium text-amber-700 dark:text-amber-400"
      title={
        reader
          ? "Being edited. The agent gets neither it nor the messages queued after it until the edit is saved or cancelled."
          : "Being edited in another tab or on another device. The agent gets neither it nor the messages queued after it until the edit is saved or cancelled."
      }
    >
      <PenLine className="size-3" aria-hidden="true" />
      {reader ? "Being edited" : "Editing"}
    </span>
  );
}

/** How a read-only queued message waits (a teammate's queue): Queue or Steer, as the owner's choice shows it. A retained
 * Force has its own chip. */
function DeliveryChip({ delivery, gate }: { delivery: PendingDelivery | "force"; gate: QueueGate }) {
  if (delivery === "force") return null;
  const info = getMessageDeliveryInfo(delivery);
  const Icon = info.icon;
  return (
    <span className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 font-medium text-foreground" title={describeQueuedDelivery(delivery, gate)}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {info.label}
    </span>
  );
}

/**
 * The delivery semantics, shown once for the whole list instead of under
 * every card: how Queue and Steer wait, what the Force now action does, how a
 * queued answer is applied, and what editing a message does to the queue. A
 * retained Force is described on its own chip.
 */
export function QueuedDeliveryLegend({ id, gate }: { id: string; gate: QueueGate }) {
  const idleMinutes = Math.round(QUEUED_EDIT_IDLE_MS / 60_000);
  return (
    <dl id={id} className="mb-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 rounded-md bg-muted/40 p-2 text-xs text-muted-foreground">
      {MESSAGE_DELIVERY_OPTIONS.map((option) => {
        const Icon = option.icon;
        return [
          <dt key={`${option.id}-term`} className="flex items-center gap-1 font-medium text-foreground">
            <Icon className="h-3 w-3" aria-hidden="true" />
            {option.id === "force" ? "Force now" : option.label}
          </dt>,
          <dd key={`${option.id}-detail`} className="[overflow-wrap:anywhere]">
            {option.id === "force" ? describeForceNow(gate, "message") : describeQueuedDelivery(option.id, gate)}
          </dd>,
        ];
      })}
      <dt className="flex items-center gap-1 font-medium text-foreground">
        <MessageSquareReply className="h-3 w-3" aria-hidden="true" />
        Answer
      </dt>
      <dd className="[overflow-wrap:anywhere]">
        Applied to the agent's pending question when the chat continues; Force now applies it at once.
      </dd>
      <dt className="flex items-center gap-1 font-medium text-foreground">
        <PenLine className="h-3 w-3" aria-hidden="true" />
        Editing
      </dt>
      <dd className="[overflow-wrap:anywhere]">
        While a message is edited, the agent gets neither it nor the Queue and Steer messages after it. After {idleMinutes}{" "}
        minutes without activity in the editor, the edit is cancelled and the message is sent as it was.
      </dd>
    </dl>
  );
}

/**
 * The queued and steered messages above the composer: each with how it waits and what it runs on. The owner, and a
 * teammate with prompt access, edits, removes, re-chooses, forces and rearranges them (a drag handle and Move up / Move
 * down, use-list-reorder.ts); a message being edited holds itself and the Queue and Steer messages after it
 * (queued-edit-hold.tsx), which the list shows. A message can leave the queue while it is edited here (the agent got it,
 * or somebody else, or its writer on another device, changed or removed it): its editor then stays in its place with what
 * was written, which Save keeps as a draft. A teammate reading the shared session (`reader`) without prompt access
 * follows them above the driver bar, read-only.
 */
export function QueuedMessages(props: QueuedMessagesProps) {
  const { state } = props;
  const isMobile = useIsMobile();
  const queueRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const isExpanded = expanded ?? !isMobile;
  const contentId = useId();
  const [opened, setOpened] = useState<OpenEditor | null>(null);
  const [legendOpen, setLegendOpen] = useState(false);
  const legendId = useId();
  const keys = state.queuedMessages.map((entry) => entry.key);
  // Who may change the queue: its owner, and a reader with prompt access.
  const changes = props.reader ? props.reader.changes : props;
  // Where the message this tab edits is: in the queue, or gone from it, with the editor left in the place it had.
  const edited = opened && changes ? editedMessage(state.queuedMessages, opened.entry) : null;
  const gone = !!edited && edited.waits < 0;
  const place = useRef(0);
  if (edited && edited.waits >= 0) place.current = edited.waits;
  const moving = !!changes?.movingQueuedMessage || gone;
  const reorder = useListReorder({
    keys,
    listRef,
    scrollRef,
    disabled: !changes || moving,
    onMove: (key, before) => (changes ? changes.moveQueuedMessage(key, before) : Promise.resolve()),
  });

  useEffect(() => {
    if (!isMobile) return;
    const collapseForInput = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || queueRef.current?.contains(target)) return;
      if (target.matches("input, textarea") || target.isContentEditable) {
        setExpanded(false);
        setLegendOpen(false);
      }
    };
    document.addEventListener("focusin", collapseForInput);
    return () => document.removeEventListener("focusin", collapseForInput);
  }, [isMobile]);

  if (state.queuedMessages.length === 0 && !gone) return null;
  const gate = queueGate(state);
  // A held chat's own status says what it waits for.
  const paused = gate !== null && gate !== "held";
  const StateIcon = paused ? CirclePause : state.agentRunning ? Loader2 : Clock;
  // The queue's cards, with the editor in its message's place. For a message that is gone it is a card of its own, after
  // what replaced it; while its own save is in flight it still stands for that.
  const cards = state.queuedMessages.map((entry, index): QueueCard => {
    const here = !!opened && index === edited?.waits;
    return { key: here ? opened.entry.key : entry.key, entry, index, edited: here };
  });
  if (gone && opened && edited) {
    const card: QueueCard = { key: opened.entry.key, entry: opened.entry, index: null, edited: true };
    if (edited.changed >= 0) cards.splice(edited.changed + (opened.saving ? 0 : 1), opened.saving ? 1 : 0, card);
    else cards.splice(Math.min(place.current, cards.length), 0, card);
  }
  const startEditing = (entry: QueuedMessageEntry) => setOpened({ entry, saving: false });
  const editorOf = (entry: QueuedMessageEntry, editing: QueuedMessageEditing, actions: QueuedMessageActions, cliBinding?: CliBinding) =>
    opened ? (
      <QueuedMessageEditor
        entry={entry}
        editing={editing}
        cliBinding={cliBinding}
        actions={actions}
        gone={gone}
        replacedBy={gone ? (state.queuedMessages[edited!.changed]?.value.message ?? null) : null}
        saving={opened.saving}
        onSaving={(saving) => setOpened((current) => current && { ...current, saving })}
        // What was written shows, also where the queue is collapsed, as on a phone after a tap in the chat input.
        onKept={() => setExpanded(true)}
        onClose={() => setOpened(null)}
      />
    ) : null;
  const holds = queuedHoldStates(state.queuedMessages, edited && edited.waits >= 0 ? keys[edited.waits]! : null);
  const holding = holds.some((hold) => hold === "editing" || hold === "held");
  // A queue of two or more rearranges; the card this tab edits has its editor in its place, no handle.
  const reorderOf = (key: string, index: number): QueuedMessageItemReorder | undefined =>
    changes && keys.length > 1
      ? {
          handle: reorder.handleProps(key),
          canMoveUp: index > 0,
          canMoveDown: index < keys.length - 1,
          onMoveUp: () => reorder.moveBy(key, -1),
          onMoveDown: () => reorder.moveBy(key, 1),
          disabled: moving,
          dragging: reorder.dragging === key,
        }
      : undefined;
  return (
    <div ref={queueRef} className="min-w-0 rounded-lg border border-border bg-background px-3 mb-2">
      <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        <button
          type="button"
          className="flex min-h-9 min-w-0 flex-1 items-center gap-1.5 rounded-md text-left touch-manipulation cursor-pointer hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          onClick={() => setExpanded(!isExpanded)}
          aria-label={`${isExpanded ? "Collapse" : "Expand"} queued messages (${state.queuedMessages.length})`}
          aria-expanded={isExpanded}
          aria-controls={contentId}
        >
          <StateIcon className={cn("h-3 w-3 shrink-0", !gate && state.agentRunning && "animate-spin")} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium">Queued ({state.queuedMessages.length})</span>
            {paused && (
              <>
                <span aria-hidden="true"> · </span>
                {gate === "replay"
                  ? "Waiting for Review and resume, which runs the interrupted action first."
                  : messageContinues(state.resumeState)
                    ? "Chat stopped. A message or Resume continues it."
                    : state.resumeState.resumable && state.resumeState.reason === "queued_messages"
                      ? "Chat stopped. Resume delivers them."
                      : "Chat stopped. Resume delivers Steer and Force."}
              </>
            )}
            {holding && (
              <>
                <span aria-hidden="true"> · </span>
                Held while a message is edited
              </>
            )}
          </span>
          <ChevronDown className={cn("h-4 w-4 shrink-0", isExpanded && "rotate-180")} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md touch-manipulation cursor-pointer hover:bg-muted/60 hover:text-foreground"
          onClick={() => {
            setExpanded(true);
            setLegendOpen((open) => !open || !isExpanded);
          }}
          aria-label="Explain Queue, Steer and Force now"
          aria-expanded={isExpanded && legendOpen}
          aria-controls={legendId}
          title="What Queue, Steer and Force now do"
        >
          <CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      <div
        id={contentId}
        ref={scrollRef}
        hidden={!isExpanded}
        // The embedded composer gets what the window leaves beside the rest of the dock, whose top is cut off where it is
        // taller than the page.
        className={cn("mt-2 mb-2.5 overflow-y-auto overscroll-contain", cards.some((card) => card.edited) ? "max-h-[clamp(15rem,calc(100svh-25rem),36rem)]" : "max-h-[min(15rem,30svh)] md:max-h-60")}
      >
        {legendOpen && <QueuedDeliveryLegend id={legendId} gate={gate} />}
        {/* Positioned: the drag reads its cards' offsets in it (use-list-reorder.ts). */}
        <ul ref={listRef} className="relative space-y-1.5">
          {cards.map(({ key, entry, index, edited }) => {
            const hold = index === null ? null : (holds[index] ?? null);
            const cardReorder = index === null ? undefined : reorderOf(entry.key, index);
            // A quiet dismissal has no text to edit (the server refuses it).
            const quietDismissal = entry.value.reply?.dismissed === true && entry.value.reply.quiet === true;
            if (props.reader) {
              const reader = props.reader;
              const { changes } = reader;
              return (
                <QueuedMessageItem
                  key={key}
                  entry={entry}
                  executionLabel={<ReaderExecutionLabel entry={entry} reader={reader} />}
                  gate={gate}
                  editor={changes && edited ? editorOf(entry, changes.editing, changes) : null}
                  onStartEdit={changes && !quietDismissal ? () => startEditing(entry) : undefined}
                  editWaits={gone}
                  actions={changes ? queuedItemHandlers(entry, changes, reader.viewerId ?? null) : undefined}
                  reader={{ ownerName: reader.ownerName, viewerId: reader.viewerId ?? null }}
                  hold={hold}
                  reorder={cardReorder}
                />
              );
            }
            const { providers, editing } = props;
            // The provider, model and effort the message runs on, with the model's maker's mark, then its worker.
            const model = recordedSelectionLabel(providers, entry.value.context);
            // A message naming an agent of Your agents the conversation can't run on is refused when it is delivered:
            // why, and what can run it (shared/cli-binding.ts).
            const agent = contextAgent(providers, contextSelectionOf(entry.value.context));
            const refusal = agent ? cliBindingRefusal(state.cliBinding, agent) : null;
            const editable = !!editing && !quietDismissal;
            return (
              <QueuedMessageItem
                key={key}
                entry={entry}
                executionLabel={<ExecutionLabel provider={model.provider} model={model.model} maker={model.maker} worker={entry.value.workerLabel} />}
                executionNote={refusal ? `${refusal}${editable ? " Edit it to choose one." : ""}` : null}
                gate={gate}
                editor={editing && edited ? editorOf(entry, editing, props, state.cliBinding) : null}
                onStartEdit={editable ? () => startEditing(entry) : undefined}
                editWaits={gone}
                actions={queuedItemHandlers(entry, props, props.viewerId)}
                viewer={props.viewerId}
                hold={hold}
                reorder={cardReorder}
              />
            );
          })}
        </ul>
      </div>
      {/* Where a move put a card, for screen readers. */}
      <p className="sr-only" aria-live="polite">
        {reorder.announcement}
      </p>
    </div>
  );
}

/**
 * The editor of a queued message, in its card's place, and the hold it keeps while it is open
 * (queued-edit-hold.tsx): opening it holds the message, activity in the box renews the hold, and closing it without
 * a successful save (Cancel, Escape, the idle deadline, the chat left) releases it. A save replaces the message,
 * which keeps its place in the queue, and its hold with it.
 *
 * Once the message is `gone`, the editor closes when nothing was written. Else a banner says what became of the
 * message, and Save keeps what was written as one of the chat's drafts: nobody's words are lost for somebody else's
 * change, and nobody's change is overwritten.
 */
function QueuedMessageEditor({
  entry,
  editing,
  cliBinding,
  actions,
  gone,
  replacedBy,
  saving,
  onSaving,
  onKept,
  onClose,
}: {
  entry: QueuedMessageEntry;
  editing: QueuedMessageEditing;
  cliBinding: CliBinding | undefined;
  actions: QueuedMessageActions;
  /** The message can't be saved any more: it was changed, or it left the queue. */
  gone: boolean;
  /** The text of what replaced it; null once it left the queue (sent or removed). */
  replacedBy: string | null;
  /** This editor's save is in flight: what the queue shows of the message may be its own doing. */
  saving: boolean;
  onSaving: (saving: boolean) => void;
  /** The message is gone, and what was written stays. */
  onKept: () => void;
  onClose: () => void;
}) {
  const key = entry.key;
  // The editor names no worker for a message that can't choose one: a remediation chat's (no chip), one sent with otti,
  // which keeps the worker it was accepted on and shows it locked, and anything else an agent, a worker or the platform
  // sent.
  const keptWorker = editing.workerFixed ? undefined : entry.fixedWorker;
  const workerFixed = editing.workerFixed || !!entry.fixedWorker || (!!entry.value.origin && entry.value.origin.kind !== "user");
  // Whether something was written: the text or the files differ from what the editor opened with.
  const changed = useRef(false);
  const onChanged = useCallback((now: boolean) => {
    changed.current = now;
  }, []);
  // Held already, by somebody else's editor or one on another device: it stays held for that one when this one closes,
  // unless that one closed first.
  const heldByOther = useRef(!!entry.heldUntil);
  const hold = useQueuedEditHold({
    hold: ({ report }) => actions.holdQueuedMessage(key, { report }),
    release: async ({ keepalive }) => {
      if (!heldByOther.current) await actions.releaseQueuedMessage(key, { keepalive });
    },
    refused: () => {
      if (!changed.current) onClose();
    },
    cancel: onClose,
  });
  const held = !!entry.heldUntil;
  const shown = useRef({ key, held });
  useEffect(() => {
    if (gone || saving) return;
    const { current } = shown;
    shown.current = { key, held };
    if (current.key === key && (held || !current.held)) return;
    heldByOther.current = false;
    hold.again();
  }, [gone, held, hold, key, saving]);
  /** The text of this editor's last save. */
  const saved = useRef<string | null>(null);
  const [kept, setKept] = useState(false);
  useEffect(() => {
    if (!gone || saving || kept) return;
    hold.over();
    // Nothing to keep: nothing was written, or this editor's own save replaced the message and only its answer was lost.
    if (!changed.current || (replacedBy !== null && replacedBy === saved.current)) return onClose();
    setKept(true);
    onKept();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone, saving, kept]);
  const asDraft = gone && kept;
  // In a long queue the notice comes above the part that shows.
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asDraft) notice.current?.scrollIntoView({ block: "nearest" });
  }, [asDraft]);
  // Saved again after a failure, unchanged, it is the same draft.
  const draftAttempt = useRef<{ content: string; id: string } | null>(null);
  const saveDraft = async (edit: MessageEditorResult) => {
    const content = {
      message: edit.message,
      attachments: edit.attachments,
      // A teammate's draft gets the model and worker of their grant, whatever this names.
      ...(editing.teammate ? { context: {}, workerLabel: null } : { context: messageModelFields(edit.selection), workerLabel: edit.workerLabel ?? keptWorker ?? null }),
    };
    const same = JSON.stringify(content);
    if (draftAttempt.current?.content !== same) draftAttempt.current = { content: same, id: crypto.randomUUID() };
    await editing.saveDraft({ id: draftAttempt.current.id, expectedRevision: null, ...content });
  };
  return (
    <div className="space-y-2">
      {asDraft ? (
        <div ref={notice} className="scroll-mt-8">
          <ChatBanner type="warning" role="status" message={replacedBy !== null ? "This message was changed since you opened it." : "This message was sent or removed since you opened it."} />
        </div>
      ) : null}
      <MessageEditor
        sessionId={editing.sessionId}
        target={editing.target ?? undefined}
        mode="queued"
        initialMessage={entry.value.message}
        initialAttachments={entry.value.attachments ?? []}
        initialContext={entry.value.context}
        initialWorkerLabel={entry.value.workerLabel ?? null}
        sessionWorkerLabel={editing.sessionWorkerLabel}
        workerFixed={workerFixed}
        fixedWorker={keptWorker ? { label: keptWorker, note: fixedWorkerNote(keptWorker) } : undefined}
        offersSkills={!editing.workerFixed && entry.value.origin?.kind === "user"}
        artifacts={editing.artifacts}
        cliBinding={cliBinding}
        teammate={editing.teammate}
        hold={gone ? undefined : hold}
        onCancel={onClose}
        onChanged={onChanged}
        saveLabel={asDraft ? "Save as draft" : undefined}
        saveTitle={asDraft ? "Keep this message as one of this chat's drafts, without sending it (Ctrl/⌘+Enter)" : undefined}
        onSave={async (edit) => {
          if (asDraft) {
            await saveDraft(edit);
          } else {
            saved.current = edit.message;
            onSaving(true);
            try {
              await actions.editQueuedMessage(key, {
                message: edit.message,
                attachments: edit.attachments,
                ...(edit.selection ? { context: messageModelFields(edit.selection) } : {}),
                ...(!workerFixed && !editing.teammate ? { workerLabel: edit.workerLabel } : {}),
              });
            } finally {
              onSaving(false);
            }
            // The server replaced the message, and its hold with it.
            hold.over();
          }
          onClose();
          return true;
        }}
      />
    </div>
  );
}

/** Why the editor of a queued message sent from the command line shows its worker locked, and what runs it elsewhere. */
function fixedWorkerNote(worker: string): ReactNode {
  return (
    <>
      <span className="font-medium text-foreground">{worker}</span>: a message sent from the command line keeps the worker it was accepted on. To run it on
      another worker, remove it and send it again from the chat input.
    </>
  );
}

/** What a teammate's queued message runs on: the model as the owner's catalog names it, the provider's kind
 * (the owner's connections are not the reader's), and its worker. */
function ReaderExecutionLabel({ entry, reader }: { entry: QueuedMessageEntry; reader: QueuedMessagesReader }) {
  const modelId = shownSelectionOf(entry.value.context).model;
  // The transcript's dividers ask the same (`useSharedSessionModel`): one request per model and session. Anyone reading
  // a published conversation (`PUBLIC_READ_TEAM`) asks its public route.
  const publicRead = isPublicReadTeam(reader.team);
  const query = api.getTeamSessionModel.useQuery({
    queryKey: ["getTeamSessionModel", reader.team, reader.sessionId, modelId ?? null],
    queryData: { params: { team: reader.team, sessionId: reader.sessionId }, query: { id: modelId ?? "" } },
    enabled: !!modelId && !publicRead,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const publicQuery = api.getPublicSessionModel.useQuery({
    queryKey: ["getPublicSessionModel", reader.sessionId, modelId ?? null],
    queryData: { params: { sessionId: reader.sessionId }, query: { id: modelId ?? "" } },
    enabled: !!modelId && publicRead,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const answer = publicRead ? publicQuery.data : query.data;
  const shared = answer?.status === 200 ? (answer.payload.model ?? null) : null;
  const model = recordedSelectionLabel(null, entry.value.context, shared);
  return <ExecutionLabel provider={model.provider} model={model.model} maker={model.maker} worker={entry.value.workerLabel} />;
}

/** What a queued message runs on, in its card's second row: the model with its maker's mark and its effort, then the
 * worker; the provider, which the mark and the model's name rarely leave in doubt, is in its title. */
function ExecutionLabel({ provider, model, maker, worker }: { provider: string | null; model: string; maker: ModelMaker | null; worker?: string }) {
  const workerName = worker ?? "Current worker";
  return (
    <span title={`Runs on ${provider ? `${provider} · ` : ""}${model} · ${workerName}`}>
      <ModelMakerMark maker={maker} className="mr-1 inline-block size-3 align-[-2px]" />
      {model} · {workerName}
    </span>
  );
}
