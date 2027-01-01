/**
 * The transcript's rows: folded segments, tool rows with their call
 * and result parts, thinking and notice rows, visible items with their menus,
 * and turn dividers. `transcript-model.ts` lays the rows out; this module
 * draws them.
 */
import { createContext, memo, useContext, useEffect, useId, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import {
  Brain,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  CirclePause,
  Copy,
  CornerUpLeft,
  EllipsisVertical,
  GitBranch,
  Info,
  Loader2,
  Monitor,
  Pencil,
  Pin,
  PinOff,
  Trash2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Streamdown } from "@/components/ui/streamdown";
import { WorkerFileOriginContext } from "@/components/ui/worker-file-link-context";
import { api } from "@/api/client";
import { cn } from "@/lib/utils";
import type { ResponseNode, ToolCall } from "../../../shared/conversation";
import type { ToolResultNode } from "../../../shared/agent-tool-results";
import type { ChatOutlineItem, ChatOutlineWork } from "../../../shared/chat-outline";
import { outlineStepCallRoles, toolCallLineStats } from "../../../shared/chat-outline";
import { toolEntries, isQuestionReplyResult, isToolRecord } from "../../../shared/tool-display-data";
import { sentByName, withoutWorkerNames, type MessageSentBy } from "../../../shared/message-origin";
import { shownSelectionOf } from "../../../shared/model-selection";
import { runOptionLabels, runOptionsOf } from "@ricsam/r5d-api/model-options";
import { useChatAccess, useNamesWorkers } from "./chat-access";
import { useChatPins } from "./chat-pins";
import { ChatExpansionLoader, ChatExpansionScope, useTranscriptOpen } from "./chat-expansion-state";
import { answerDeletions, callDeletion, itemDeletion, workDeletion, type DeletedItemKind, type TranscriptDeletion } from "./delete-from-chat";
import { ToolRenderBoundary } from "./invalid-tool";
import { isMcpCallName } from "./mcp-apps/tool-names";
import { McpAppSlot } from "./mcp-apps/slot";
import { McpRunningCallElicitation } from "./mcp-apps/elicitation";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { modelWithEffort, recordedModel, recordedModelChip, type ModelProviders, type RecordedModel, type SharedSessionModel } from "./model-selection";
import { ModelChipLabel } from "./model-selector";
import { segmentLabel, toolCallCountLabel, useToolRowSummary, type ToolRowOutcome, type ToolRowState, type ToolRowSummary } from "./tool-row";
import { ToolCallBody, ToolResultBody } from "./tool-parts";
import { useTransferNoticeSummary } from "./transfer-progress";
import { finishedTransferFiles, isTransferToolName } from "./transfer-display";
import { TransferFileAction, TransferFilesView, useTransferCallOf } from "./saved-file-preview";
import { PartDisclosure } from "./tool-code-box";
import type { StreamingToolCall } from "./use-chat";
import type { LiveHeaderStatus } from "./agent-start-status";
import type { TranscriptItems, TranscriptPartRow, TranscriptRow } from "./transcript-model";
import { hasStepText, itemRanModel, itemWorkerLabel, stepThinking, workRowContent } from "./transcript-model";
import { clockRange, clockTime, elapsedLabel, plainLine } from "./transcript-words";
import { formatConversationTimestamp } from "./utils";
import { isPublicReadTeam } from "../../../shared/public-sessions";
import { transcriptItemHref } from "./transcript-link";

/** A call's recorded result on the path. */
export type TranscriptResult = { depth: number; itemId: string; entry: ToolResultNode; node: ResponseNode };

const workerLabelsByItems = new WeakMap<TranscriptItems, string[]>();
/**
 * The workers the loaded items' records name: each step's worker (`fileOrigin`),
 * a sending agent's or shell's, a message's move. A teammate's read leaves them
 * out of the platform's notices where a template quotes one without the word
 * "worker" (`withoutWorkerNames`); the transcript provides them to its
 * other rows (`RecordedWorkersContext`). Computed once for the same items.
 */
export function recordedWorkerLabels(items: TranscriptItems): string[] {
  const known = workerLabelsByItems.get(items);
  if (known) return known;
  const labels = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value === "string" && value) labels.add(value);
  };
  for (const item of items.loaded) {
    if (item.meta?.worker) add(item.meta.worker);
    const node = item.node as unknown as Record<string, unknown>;
    const origin = node.fileOrigin;
    if (isToolRecord(origin) && isToolRecord(origin.worker)) add(origin.worker.label);
    if (isToolRecord(node.origin)) add(node.origin.workerLabel);
    if (isToolRecord(node.workerMove)) {
      add(node.workerMove.from);
      add(node.workerMove.to);
    }
  }
  const result = [...labels];
  workerLabelsByItems.set(items, result);
  return result;
}

export type TranscriptContextValue = {
  items: TranscriptItems;
  /** Results on the displayed path by tool call id, in depth order. */
  results: Map<string, TranscriptResult[]>;
  /** Leading path items on the head's branch. */
  active: number;
  /** The head is the path item at `active - 1` (no branch alternative is selected below it). */
  headOnPath: boolean;
  headId: string | null;
  /** The teammate who took the chat back to its head; absent when its owner did, or nobody. */
  headMovedBy?: MessageSentBy | null;
  /** Depth of the current turn's first item: calls below it without a result run while the agent works. */
  turnDepth: number;
  agentRunning: boolean;
  branchActionPending: boolean;
  /** Point the conversation at another item (Continue from here). Absent: nobody goes back in it here (`mayRewind`). */
  onMoveHead?: (itemId: string) => void;
  /** Copy the branch ending at an item into a new chat. */
  onFork?: (itemId: string) => void;
  /** Ask whether to delete something of the chat for good. Absent: nobody deletes anything in it here. */
  onDelete?: (target: TranscriptDeletion) => void;
  /**
   * Why the conversation can't move its head (`cliHeadMoveRefusal`): a CLI agent runs it in its own session, which
   * can't go back. Continue from here and Edit message are disabled and say so; Fork stays. Null or absent when it can.
   */
  headMoveRefusal?: string | null;
  /** Show the branch through another alternative. */
  onSelectBranch?: (itemId: string) => void;
  /** Load the complete bodies of summarized items. */
  onLoadBodies?: (ids: string[]) => void;
  /** Renders a visible item: messages, cards, forms. */
  renderItem: (row: Extract<TranscriptRow, { type: "item" }>) => ReactNode;
  projectId?: string;
  branchName?: string;
  sessionId?: string;
};

export const TranscriptContext = createContext<TranscriptContextValue | null>(null);

/**
 * What the live segment's header names: the model request, while the
 * agent works through tool calls and waits for its model, until the model
 * streams something the transcript shows; or that the chat is paused. Its
 * own context, so a change renders the header only, not every row.
 */
export const LiveModelStatusContext = createContext<LiveHeaderStatus>(null);

/**
 * The providers this project and branch offer, by which a turn's divider
 * names its model as the composer does and a Started sub-agent row names
 * its model. Null for a reader without them (a team member), whose rows name
 * models as the session's owner's catalog does (`useSharedSessionModel`).
 * Its own context, so their arrival renders the dividers only.
 */
export const TranscriptModelProvidersContext = createContext<ModelProviders | null>(null);

/**
 * The reader's model providers for this project and branch, from the query
 * the composer reads them with, so a chat page asks once. A team member's
 * providers are not the owner's: none.
 */
export function useTranscriptModelProviders(projectId: string | undefined, branchName: string | undefined): ModelProviders | null {
  const access = useChatAccess();
  const query = api.getModelProviders.useQuery({
    queryKey: ["getModelProviders", projectId ?? null, branchName ?? null],
    queryData: { query: { projectId, branchName } },
    enabled: !access.readOnly,
  });
  return !access.readOnly && query.data?.status === 200 ? query.data.payload : null;
}

/**
 * The model an ID names in a shared session, as the session's owner's catalog
 * names it: its display name, the efforts it takes and who makes it. For
 * a reader of the session through its team, a teammate or the owner, who has
 * none of the owner's providers (`TranscriptModelProvidersContext`): the server
 * finds it among the owner's connections, once per model and session
 * (`getTeamSessionModel`), or, for anyone reading a published one, among its
 * owner's (`getPublicSessionModel`). Undefined in an owner's own chat, until the
 * server answers, and for a model the owner's catalogs don't list: the
 * transcript names it by its ID then.
 */
export function useSharedSessionModel(modelId: string | undefined): SharedSessionModel | undefined {
  const access = useChatAccess();
  const sessionId = useContext(TranscriptContext)?.sessionId;
  const team = access.readOnly ? access.team : undefined;
  const published = isPublicReadTeam(team);
  const enabled = !!team && !published && !!sessionId && !!modelId;
  const query = api.getTeamSessionModel.useQuery({
    queryKey: ["getTeamSessionModel", team ?? null, sessionId ?? null, modelId ?? null],
    queryData: { params: { team: team ?? "", sessionId: sessionId ?? "" }, query: { id: modelId ?? "" } },
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const publicEnabled = published && !!sessionId && !!modelId;
  const publicQuery = api.getPublicSessionModel.useQuery({
    queryKey: ["getPublicSessionModel", sessionId ?? null, modelId ?? null],
    queryData: { params: { sessionId: sessionId ?? "" }, query: { id: modelId ?? "" } },
    enabled: publicEnabled,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (publicEnabled) return publicQuery.data?.status === 200 ? (publicQuery.data.payload.model ?? undefined) : undefined;
  return enabled && query.data?.status === 200 ? (query.data.payload.model ?? undefined) : undefined;
}

/** How this transcript names a recorded model: as the reader's providers offer it, else as the shared session's owner's catalog does, else by its ID (`recordedModel`). */
function useRecordedModel(recorded: Parameters<typeof recordedModel>[2]): RecordedModel {
  const providers = useContext(TranscriptModelProvidersContext);
  const shared = useSharedSessionModel(recorded.model);
  return recordedModel(providers, shared, recorded);
}

export function useTranscript(): TranscriptContextValue {
  const value = useContext(TranscriptContext);
  if (!value) throw new Error("Transcript rows render inside a TranscriptContext");
  return value;
}

// ---------------------------------------------------------------------------
// Lines

/** A 28 px line; on hover a muted background reaching 6 px left of its icon. */
const LINE = "flex h-7 min-w-0 items-center gap-2 whitespace-nowrap text-[13px] leading-7";
const LINE_HOVER = "-ml-1.5 rounded-md pl-1.5 pr-2 transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
/** Rows inside an open segment: indented 22 px with a 1 px guide line. */
const NESTED = "ml-1.5 border-l border-border pl-[15px]";
/** Old branch below a rewind: faded, at full strength while hovered or focused. */
const DETACHED = "opacity-60 transition-opacity hover:opacity-100 focus-within:opacity-100";

function Separator() {
  return (
    <span aria-hidden className="shrink-0 text-slate-400 dark:text-slate-600">
      ·
    </span>
  );
}

const TONE: Record<ToolRowOutcome["tone"], string> = {
  muted: "text-muted-foreground",
  addition: "text-emerald-700 dark:text-emerald-400",
  deletion: "text-red-600 dark:text-red-400",
};

/**
 * An outcome piece that names a model (a subagent's) names it as the
 * composer's chip does: its display name as the reader's providers or
 * the shared session's owner's catalog have it, then its options' labels, with
 * its maker's mark before it; its title names the connection, the model's ID
 * and the options as recorded.
 */
function ModelOutcomePiece({ piece, recorded }: { piece: ToolRowOutcome; recorded: NonNullable<ToolRowOutcome["model"]> }) {
  const model = useRecordedModel({ model: recorded.id, ...(recorded.connection ? { connectionName: recorded.connection } : {}) });
  const options = runOptionsOf(recorded);
  const title = [recorded.connection, recorded.id, ...(recorded.effort ? [`effort ${recorded.effort}`] : []), ...runOptionLabels(options)].filter(Boolean).join(" · ");
  return (
    <span className="contents">
      <ModelMakerMark maker={model.maker} className={TONE[piece.tone]} />
      <span title={title} className={cn("min-w-0 truncate", TONE[piece.tone], piece.code && "font-mono text-xs")}>
        {modelWithEffort(model.name, recorded.effort, options)}
      </span>
    </span>
  );
}

function OutcomePiece({ piece }: { piece: ToolRowOutcome }) {
  if (piece.model) return <ModelOutcomePiece piece={piece} recorded={piece.model} />;
  return (
    <span title={piece.text} className={cn("min-w-0 truncate", TONE[piece.tone], piece.code && "font-mono text-xs")}>
      {piece.text}
    </span>
  );
}

/** Outcome pieces after a separator: "exit 1 · 17s". A joined piece reads with the one before it ("+12 −3"); one that names a model has its maker's mark. */
function Outcome({ pieces }: { pieces: ToolRowOutcome[] }) {
  const groups: ToolRowOutcome[][] = [];
  for (const piece of pieces) {
    const previous = groups.at(-1);
    if (previous && piece.joined) previous.push(piece);
    else groups.push([piece]);
  }
  return (
    <>
      {groups.map((group, index) => (
        <span key={index} className={cn("flex min-w-0 items-center gap-2", group[0]!.roomy && "max-sm:hidden")}>
          <Separator />
          <span className="flex min-w-0 items-center gap-1 tabular-nums">
            {group.map((piece, pieceIndex) => (
              <OutcomePiece key={pieceIndex} piece={piece} />
            ))}
          </span>
        </span>
      ))}
    </>
  );
}

/** On the divider above the later messages the chat leaves behind (Continue from here): who took it back, when a teammate
 * with prompt access did, or somebody in a team's own chat. */
function HeadMarker() {
  const { headMovedBy } = useTranscript();
  const access = useChatAccess();
  const mover = headMovedBy ? (access.viewerId && access.viewerId === headMovedBy.userId ? "You" : sentByName(headMovedBy)) : null;
  return (
    <span className="flex shrink-0 items-center gap-[5px] whitespace-nowrap text-xs font-medium text-slate-600 dark:text-slate-300" title="The next message continues from here">
      <span aria-hidden className="size-1.5 rounded-full bg-primary/60" />
      {mover ? `${mover} went back to here` : "Continues from here"}
    </span>
  );
}

/** ‹ 1/2 › on the row or part where a branch happens. */
function BranchArrows({ siblings, current }: { siblings: string[]; current: string }) {
  const { onSelectBranch, agentRunning } = useTranscript();
  const index = siblings.indexOf(current);
  if (siblings.length < 2 || index < 0) return null;
  const go = (offset: number) => onSelectBranch?.(siblings[(index + offset + siblings.length) % siblings.length]!);
  const button = "flex size-[18px] cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <span className="flex shrink-0 items-center gap-px text-xs tabular-nums text-slate-600 dark:text-slate-300" title={`Branch ${index + 1} of ${siblings.length} from this point`}>
      <button type="button" className={button} disabled={agentRunning || !onSelectBranch} onClick={() => go(-1)} aria-label="Previous branch">
        <ChevronLeft className="size-3" />
      </button>
      {index + 1}/{siblings.length}
      <button type="button" className={button} disabled={agentRunning || !onSelectBranch} onClick={() => go(1)} aria-label="Next branch">
        <ChevronRight className="size-3" />
      </button>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Menus

/**
 * Metadata header of an item's ⋯ menu: timestamp, model and effort (as the
 * turn divider and composer chip name them), and worker. Mounted only while
 * the menu is open, so closed menus add no queries or lookups. A teammate's
 * read of a shared session shows the timestamp, model and effort only, no
 * worker (`useNamesWorkers`).
 */
function ItemMenuHeader({ itemId, time }: { itemId: string; time?: string }) {
  const { items } = useTranscript();
  const modelProviders = useContext(TranscriptModelProvidersContext);
  const namesWorkers = useNamesWorkers();
  const item = items.find(itemId);
  const selection = item ? shownSelectionOf(item.node.context) : undefined;
  const shared = useSharedSessionModel(selection?.model);
  const stamp = time ? formatConversationTimestamp(time) : null;
  const model = selection ? recordedModelChip(modelProviders, selection, shared, item && itemRanModel(items, item.depth)) : null;
  const worker = namesWorkers && item ? itemWorkerLabel(items, item.depth) : undefined;
  if (!stamp && !model && !worker) return null;
  return (
    <>
      <DropdownMenuLabel className="flex flex-col gap-1 text-xs font-normal text-muted-foreground">
        {stamp ? <span className="tabular-nums">{stamp}</span> : null}
        {model ? (
          <span className="flex min-w-0 max-w-full whitespace-nowrap" title={model.title}>
            <ModelChipLabel maker={model.maker} name={model.name} efforts={model.efforts} effort={model.effort} speed={model.speed} daybreak={model.daybreak} className="flex-wrap" />
          </span>
        ) : null}
        {worker ? (
          <span className="flex min-w-0 max-w-full items-center gap-1 whitespace-nowrap" title={`Worker ${worker}`}>
            <Monitor aria-hidden className="size-3.5 shrink-0" />
            <span className="min-w-0 truncate">{worker}</span>
          </span>
        ) : null}
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
    </>
  );
}

/** What an item's menu is on: a tool call, its result, a result whose call is not on the path (`orphan`), or the item as
 * the transcript shows it. */
export type ItemMenuKind = "call" | "result" | "orphan" | Exclude<DeletedItemKind, "result">;

/** The ⋯ button of a menu, named for what the menu is on ("Message actions"). */
function MenuButton({ on, className, ...props }: { on: string } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted data-[state=open]:text-foreground",
        className,
      )}
      aria-label={`${on} actions`}
    >
      <EllipsisVertical className="size-3.5" />
    </button>
  );
}

const MENU_ON: Partial<Record<ItemMenuKind, string>> = { call: "Tool call", result: "Result", orphan: "Result", question: "Question", request: "Request", answer: "Answer" };

/** Delete… at the end of a menu, which opens the dialog that asks first. */
function DeleteMenuItem({ target }: { target: TranscriptDeletion }) {
  const { onDelete, agentRunning, branchActionPending } = useTranscript();
  return (
    <DropdownMenuItem variant="destructive" disabled={agentRunning || branchActionPending} onSelect={() => onDelete?.(target)}>
      <Trash2 />
      Delete {target.what}…
    </DropdownMenuItem>
  );
}

/** Delete… of an item's menu, looked up only while the menu is open. A result goes with its call. */
function DeleteItem({ itemId, kind, toolCallId }: { itemId: string; kind: ItemMenuKind; toolCallId?: string }) {
  const { items, results } = useTranscript();
  const item = items.find(itemId);
  if (!item || kind === "result" || (kind === "call" && !toolCallId)) return null;
  const { node, depth } = item;
  const answered =
    node.type === "assistant_message" &&
    toolEntries(node.toolCalls).some((call) => isToolRecord(call) && (results.get(String(call.id)) ?? []).some((result) => isQuestionReplyResult(result.entry.result)));
  const targets =
    kind === "call"
      ? [callDeletion(itemId, toolCallId!, depth)]
      : kind === "answer"
        ? answerTargets(node, depth, items)
        : [itemDeletion(kind === "orphan" ? "result" : kind, node, depth, answered)];
  return (
    <>
      <DropdownMenuSeparator />
      {targets.map((target) => (
        <DeleteMenuItem key={target.what} target={target} />
      ))}
    </>
  );
}

/** What the card of the reply `node` to a question deletes. The step that asked is above it, loaded with its row. */
function answerTargets(node: ResponseNode, depth: number, items: TranscriptItems): TranscriptDeletion[] {
  const replies = node.type === "tool_result" ? toolEntries(node.toolResults).flatMap((entry) => (isToolRecord(entry) && isQuestionReplyResult(entry.result) ? [{ id: String(entry.toolCallId), reply: entry.result }] : [])) : [];
  const asked = items.loaded.findLast(
    ({ depth: above, node: step }) => above < depth && step.type === "assistant_message" && toolEntries(step.toolCalls).some((call) => isToolRecord(call) && replies.some((reply) => reply.id === call.id)),
  )?.node;
  return answerDeletions(
    node,
    depth,
    asked && !hasStepText(asked) ? asked : undefined,
    replies.reduce((sum, { reply }) => sum + (reply.dismissed ? 0 : reply.answers.length), 0),
    replies.some(({ reply }) => Array.isArray(reply.attachments) && reply.attachments.length > 0),
  );
}

/** The ⋯ menu of a part or a visible message: each is its own conversation item. */
export function ItemMenu({
  itemId,
  kind,
  toolCallId,
  time,
  text,
  onEdit,
  className,
}: {
  itemId: string;
  kind: ItemMenuKind;
  /** The call the menu is on, once it has ended: it can be deleted. */
  toolCallId?: string;
  time?: string;
  /** A message's text, for Copy message. */
  text?: string;
  onEdit?: () => void;
  className?: string;
}) {
  const { onMoveHead, onFork, onDelete, headId, agentRunning, branchActionPending, headMoveRefusal, projectId, branchName, sessionId } = useTranscript();
  const access = useChatAccess();
  const { pinned, setPinned } = useChatPins();
  const isPinned = pinned.has(itemId);
  const isHead = headId === itemId;
  const reasonId = useId();
  const showsEdit = !!onEdit;
  const showsMoveHead = !!onMoveHead;
  // Why Edit message and Continue from here are off, said once under them (and in their titles).
  const refusal = headMoveRefusal && (showsEdit || showsMoveHead) ? headMoveRefusal : null;
  // The item's link, which opens the chat at it and which otti reads alone; its ID where the chat has no address.
  const reference = () => (sessionId ? transcriptItemHref(window.location.origin, access, { sessionId, projectId, branchName }, itemId) : null) ?? itemId;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <MenuButton on={MENU_ON[kind] ?? "Message"} className={className} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-60 max-w-[min(20rem,calc(100vw-2rem))]">
        <ItemMenuHeader itemId={itemId} time={time} />
        {showsEdit ? (
          <DropdownMenuItem
            disabled={agentRunning || branchActionPending || !!refusal}
            onSelect={onEdit}
            title={refusal ?? undefined}
            aria-describedby={refusal ? reasonId : undefined}
          >
            <Pencil />
            Edit message
          </DropdownMenuItem>
        ) : null}
        {showsMoveHead ? (
          // A running turn appends to the head it started from, so it owns it.
          <DropdownMenuItem
            disabled={isHead || agentRunning || branchActionPending || !!refusal}
            onSelect={() => onMoveHead?.(itemId)}
            title={refusal ?? undefined}
            aria-describedby={refusal ? reasonId : undefined}
          >
            <CornerUpLeft />
            {kind === "result" || kind === "orphan" ? "Continue from this result" : "Continue from here"}
          </DropdownMenuItem>
        ) : null}
        {refusal ? (
          <DropdownMenuLabel id={reasonId} inset className="max-w-72 pt-0 text-[11px] font-normal leading-snug text-muted-foreground">
            {refusal}
          </DropdownMenuLabel>
        ) : null}
        {onFork ? (
          <DropdownMenuItem disabled={branchActionPending} onSelect={() => onFork(itemId)}>
            <GitBranch />
            Fork chat from here
          </DropdownMenuItem>
        ) : null}
        {/* A person's message, another agent's or the agent's own: not a call, a result or a notice of the platform's. */}
        {kind === "message" && setPinned ? (
          <DropdownMenuItem onSelect={() => setPinned(itemId, !isPinned)}>
            {isPinned ? <PinOff /> : <Pin />}
            {isPinned ? "Unpin message" : "Pin message"}
          </DropdownMenuItem>
        ) : null}
        {text ? (
          <DropdownMenuItem onSelect={() => void navigator.clipboard.writeText(text).catch(() => undefined)}>
            <Copy />
            Copy message
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={() => void navigator.clipboard.writeText(reference()).catch(() => undefined)}>
          <Copy />
          Copy reference
        </DropdownMenuItem>
        {onDelete ? <DeleteItem itemId={itemId} kind={kind} toolCallId={toolCallId} /> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ---------------------------------------------------------------------------
// Segment lines

/** A folded segment's line: "Worked for 39m 20s", and open, its clock range. Its ⋯ menu deletes all of it; a phone,
 * where menus don't wait for a pointer, shows it only on an open one. */
export function SegmentLine({ block, open, onToggle, detached }: { block: ChatOutlineWork; open: boolean; onToggle: () => void; detached: boolean }) {
  const { onDelete } = useTranscript();
  const label = segmentLabel(block.calls, block.orphans?.length ?? 0, block.notices ?? 0, elapsedLabel(block.start, block.end));
  const range = open ? clockRange(block.start, block.end) : null;
  return (
    <div className={cn("group/segment flex items-center", detached && DETACHED)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={cn(LINE, LINE_HOVER, "max-w-[calc(100%+6px)] cursor-pointer overflow-hidden text-left", open && "flex-1")}
      >
        {open ? <ChevronDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" /> : <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
        <span className="min-w-0 truncate tabular-nums text-slate-600 dark:text-slate-300">{label}</span>
        {range ? <time className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">{range}</time> : null}
      </button>
      {onDelete ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <MenuButton on="Work" className={cn("ml-auto md:opacity-0 md:group-hover/segment:opacity-100 md:focus-visible:opacity-100 md:data-[state=open]:opacity-100", !open && "max-md:hidden")} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DeleteMenuItem target={workDeletion(block)} />
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}

/**
 * The live segment's header: "Working · 6 tool calls · 1m 28s". While the
 * agent waits for its model, the header says so and for how long:
 * "Working · 6 tool calls · 1m 28s · Waiting for model response · 11s".
 * A paused chat's says "Paused", and the line below the transcript until when.
 */
export function LiveHeader({ calls, start, open, onToggle }: { calls: number; start: string; open: boolean; onToggle: () => void }) {
  const now = useTicker(1000);
  const status = useContext(LiveModelStatusContext);
  const model = status === "paused" ? null : status;
  const paused = status === "paused";
  const elapsed = elapsedLabel(start, now);
  const waited = model?.startedAt ? elapsedLabel(model.startedAt, now) : null;
  return (
    <button type="button" aria-expanded={open} onClick={onToggle} className={cn(LINE, LINE_HOVER, "w-fit max-w-[calc(100%+6px)] cursor-pointer text-left")}>
      {paused ? (
        <CirclePause aria-hidden className="size-3.5 shrink-0 text-slate-600 dark:text-slate-300" />
      ) : (
        <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin text-slate-600 motion-reduce:animate-none dark:text-slate-300" />
      )}
      <span className="font-medium text-slate-700 dark:text-slate-200">{paused ? "Paused" : "Working"}</span>
      <Separator />
      <span className="tabular-nums text-muted-foreground">
        {toolCallCountLabel(calls)}
        {elapsed ? ` · ${elapsed}` : ""}
      </span>
      {model ? (
        <>
          <Separator />
          {/* A narrow pane shortens the status, never how long the model has been waited for. */}
          <span className="flex min-w-0 items-center gap-1 text-muted-foreground" title={waited ? `${model.message} · ${waited}` : model.message}>
            <span className="truncate">{model.message}</span>
            {waited ? <span className="shrink-0 tabular-nums">· {waited}</span> : null}
          </span>
        </>
      ) : null}
    </button>
  );
}

export function EarlierLine({ count, onShow }: { count: number; onShow: () => void }) {
  return (
    <div className={NESTED}>
      <button type="button" aria-expanded={false} onClick={onShow} className={cn(LINE, LINE_HOVER, "w-fit cursor-pointer text-muted-foreground")}>
        <ChevronRight aria-hidden className="size-3 shrink-0" />
        <span className="tabular-nums">Show {count} earlier</span>
      </button>
    </div>
  );
}

/** A section of the chat that isn't loaded: a message's placeholder over and over, for as long as its rows are. */
function SectionPlaceholder({ height }: { height: number }) {
  const bar = (top: number) => `linear-gradient(transparent ${top}px, var(--muted) ${top}px ${top + 12}px, transparent ${top + 12}px)`;
  return <div aria-hidden data-loading className="bg-repeat-y" style={{ height, backgroundImage: `${bar(26)}, ${bar(46)}`, backgroundSize: "66% 84px, 50% 84px" }} />;
}

/** Depths not loaded yet inside an open segment. */
export function GapLine({ nested }: { nested: boolean }) {
  return (
    <div className={cn(nested && NESTED)} aria-hidden data-loading>
      <div className="flex h-7 items-center gap-2">
        <span className="h-2 w-40 rounded bg-muted" />
        <span className="h-2 w-24 rounded bg-muted" />
      </div>
    </div>
  );
}

function useTicker(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

// ---------------------------------------------------------------------------
// Tool rows

/** Tools whose row argument is a file path (a copy's ends with its destination). */
const PATH_TOOLS = new Set(["read", "edit", "write", "ls", "show_plan", "copy_file"]);

/**
 * The time from a call to its result, on the row's line once it is a second
 * or more (an edit or a read is instant: "0s" is noise). A call that is
 * still live, or that started a transfer, has no final duration: its result
 * came back while the work went on. Nor has a command that never ran.
 */
function rowDuration(view: CallView, summary: ToolRowSummary): string | null {
  if (!view.result || !view.callItem || summary.live || summary.neverRan || startsTransfer(view.call)) return null;
  const label = elapsedLabel(view.callItem.time, String(view.result.node.timestamp ?? ""));
  return label === "0s" ? null : label;
}

function startsTransfer(call: CallView["call"]): boolean {
  return isToolRecord(call) && isTransferToolName(call.name);
}

/** Everything one call's row shows, resolved from the items. */
export type CallView = {
  /** Disclosure key, scoped by the transcript. */
  openKey: string;
  call: ToolCall | StreamingToolCall;
  /** The item holding the call; absent while the model still writes it. */
  callItem?: { id: string; depth: number; time: string; siblings?: string[]; fileOrigin?: ResponseNode["fileOrigin"] };
  state: ToolRowState;
  /** The result the row shows: on the head's branch, or for a detached call the first below it. */
  result?: TranscriptResult & { siblings?: string[] };
  /** An active call's old result on the detached continuation after a rewind: shown faded below "No result". */
  detachedResult?: TranscriptResult & { siblings?: string[] };
  /** Calls start collapsed, including while streaming or running. */
  defaultOpen: boolean;
  lineStats?: { added: number; removed: number };
};

/** Resolve a part row's call, its result and its state from the loaded items. */
export function useCallView(row: TranscriptPartRow): CallView | null {
  const { items, results, active, headOnPath, turnDepth, agentRunning } = useTranscript();
  const item = items.at(row.depth);
  const node = item?.node;
  return useMemo(() => {
    if (node?.type !== "assistant_message") return null;
    const call = toolEntries(node.toolCalls)[row.index] as ToolCall | undefined;
    if (!call) return null;
    const callId = isToolRecord(call) && typeof call.id === "string" ? call.id : null;
    const below = callId ? (results.get(callId) ?? []).filter((candidate) => candidate.depth > row.depth) : [];
    const activeCall = row.depth < active;
    // A call on the head's branch shows its result there. Where the head's
    // branch visibly ends without one (Continue from here), the call has no
    // result and its old one shows faded below "No result". A selected branch
    // alternative hides the head's branch below its fork point: the result
    // shown there is the call's result on that branch, not a missing one.
    const onBranch = activeCall ? (below.find((candidate) => candidate.depth < active) ?? (headOnPath ? undefined : below[0])) : below[0];
    const detached = activeCall && !onBranch ? below.find((candidate) => candidate.depth >= active) : undefined;
    const withSiblings = (result: TranscriptResult | undefined) =>
      result ? { ...result, siblings: items.at(result.depth)?.meta?.siblings } : undefined;
    const running = agentRunning && !onBranch && row.depth >= turnDepth && !row.detached;
    // A step's branch arrows show on its first row.
    const first = outlineStepCallRoles(node.toolCalls, row.itemBlock).indexOf("work") === row.index;
    const lines = callId ? item?.meta?.lines?.[callId] : undefined;
    return {
      openKey: `row:${node.id}:${row.index}`,
      call,
      callItem: {
        id: node.id,
        depth: row.depth,
        time: String(node.timestamp ?? ""),
        siblings: first ? item?.meta?.siblings : undefined,
        fileOrigin: node.fileOrigin,
      },
      state: onBranch ? "done" : running ? "running" : "no-result",
      result: withSiblings(onBranch),
      detachedResult: withSiblings(detached),
      defaultOpen: false,
      ...(lines ? { lineStats: { added: lines[0], removed: lines[1] } } : {}),
    } satisfies CallView;
  }, [node, row.index, row.depth, row.detached, row.live, row.itemBlock, results, active, headOnPath, items, agentRunning, turnDepth, item?.meta]);
}

function RowLine({
  summary,
  open,
  onToggle,
  view,
  showOutcome,
}: {
  summary: ToolRowSummary;
  open: boolean;
  onToggle: () => void;
  view: CallView;
  showOutcome: boolean;
}) {
  const Icon = summary.icon;
  const duration = rowDuration(view, summary);
  const live = summary.live;
  const argument = summary.argument?.split("\n")[0];
  // A file path keeps its end in view (the file name); its start gives way: "…/scratch/notes.md".
  const pathLike = !!argument && !!summary.argumentCode && isToolRecord(view.call) && PATH_TOOLS.has(String(view.call.name)) && argument.includes("/");
  // A file the call saved into the conversation's artifacts: Preview (or Download) beside the folded row; its result part has it too.
  const saved = !open && summary.files?.length === 1 ? summary.files[0] : undefined;
  return (
    <div className="relative flex min-w-0 items-center gap-1">
      <button type="button" aria-expanded={open} onClick={onToggle} className={cn(LINE, LINE_HOVER, "w-fit max-w-[calc(100%+6px)] cursor-pointer text-left")}>
        <span className="flex w-3 shrink-0 text-muted-foreground" aria-hidden>
          {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
        </span>
        {live ? (
          <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" />
        ) : (
          <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        <span className="shrink-0 text-slate-600 dark:text-slate-300">{summary.verb}</span>
        {argument ? (
          // The argument gives way first: a short outcome ("exit 1", "351.3 KB") keeps its words. By this much, since an
          // outcome squeezed by a fraction of a pixel already ends with an ellipsis.
          <span
            title={argument}
            dir={pathLike ? "rtl" : undefined}
            className={cn("min-w-0 shrink-[100000] truncate", summary.argumentCode ? "font-mono text-xs text-slate-700 dark:text-slate-200" : "text-muted-foreground")}
          >
            {pathLike ? <bdi dir="ltr">{argument}</bdi> : argument}
          </span>
        ) : null}
        {showOutcome ? <Outcome pieces={[...summary.outcome, ...(duration ? [{ text: duration, tone: "muted" as const }] : [])]} /> : null}
        {!open && view.result?.siblings && view.result.siblings.length > 1 ? (
          <>
            <Separator />
            <BranchArrows siblings={view.result.siblings} current={view.result.itemId} />
          </>
        ) : null}
      </button>
      {saved ? <TransferFileAction file={saved} origin={view.callItem?.fileOrigin ?? view.result?.node.fileOrigin ?? null} /> : null}
      {summary.progress !== undefined ? (
        // A running transfer: a 2 px bar under the row's text.
        <span aria-hidden className="absolute bottom-0.5 left-[22px] right-2 h-0.5 overflow-hidden rounded-full bg-muted">
          <span className={cn("block h-full bg-primary", summary.progress === null && "w-1/3")} style={summary.progress === null ? undefined : { width: `${Math.round(summary.progress * 100)}%` }} />
        </span>
      ) : null}
    </div>
  );
}

function PartHeader({ title, tool, children, right }: { title: string; tool?: string; children?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex h-7 min-w-0 items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground">
      <span className="text-[12.5px] font-semibold text-foreground">{title}</span>
      {tool ? (
        <>
          <Separator />
          <span className="min-w-0 truncate font-mono text-[11.5px] text-slate-600 dark:text-slate-300">{tool}</span>
        </>
      ) : null}
      {children}
      <span className="ml-auto flex shrink-0 items-center gap-1.5">{right}</span>
    </div>
  );
}

function PartNote({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-7 items-center gap-1.5 text-[12.5px] text-muted-foreground">
      {icon}
      {children}
    </div>
  );
}

function RunningNote({ since }: { since?: string }) {
  const now = useTicker(1000);
  const elapsed = since ? elapsedLabel(since, now) : null;
  return (
    <PartNote icon={<Loader2 aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />}>
      <span className="tabular-nums">Running{elapsed ? ` · ${elapsed}` : ""}</span>
    </PartNote>
  );
}

/** A result part: its own outcome (a faded old result after a rewind is not the row's), status, time, menu and output. */
function ResultPart({ view, result, faded }: { view: CallView; result: NonNullable<CallView["result"]>; faded?: boolean }) {
  const { projectId, branchName, sessionId } = useTranscript();
  const summary = useToolRowSummary({ call: view.call, result: result.entry, state: "done", lineStats: view.lineStats });
  const time = String(result.node.timestamp ?? "");
  // A transfer's result came back as it started: the time to it is not the transfer's.
  const duration = view.callItem && !summary.neverRan && !startsTransfer(view.call) ? elapsedLabel(view.callItem.time, time) : null;
  return (
    <div className={cn(faded && DETACHED)}>
      <PartHeader
        title="Result"
        right={
          <>
            <time className="tabular-nums">{clockTime(time)}</time>
            <ItemMenu itemId={result.itemId} kind="result" time={time} />
          </>
        }
      >
        <Outcome pieces={[...summary.resultOutcome, ...(duration ? [{ text: duration, tone: "muted" as const }] : [])]} />
        {result.siblings && result.siblings.length > 1 ? (
          <>
            <Separator />
            <BranchArrows siblings={result.siblings} current={result.itemId} />
          </>
        ) : null}
      </PartHeader>
      <WorkerFileOriginContext.Provider value={result.node.fileOrigin ?? null}>
        <ChatExpansionScope scope={result.itemId}>
          <ToolRenderBoundary kind="result" value={result.entry}>
            <ToolResultBody call={view.call as ToolCall} result={result.entry} projectId={projectId} branchName={branchName} sessionId={sessionId} />
          </ToolRenderBoundary>
        </ChatExpansionScope>
      </WorkerFileOriginContext.Provider>
    </div>
  );
}

/** Opening a row shows complete bodies: the window may hold shortened ones. Says whether some are still to come: the row
 * will be taller then, and says so (`data-loading-bodies`) to who holds a place (`renderedRowsChanging`). */
function useCompleteBodies(open: boolean, ...itemIds: Array<string | undefined>): true | undefined {
  const { items, onLoadBodies } = useTranscript();
  const key = open && onLoadBodies ? itemIds.filter((id) => !!id).join("\u0000") : "";
  useEffect(() => {
    if (key) onLoadBodies?.(key.split("\u0000"));
  }, [key, onLoadBodies]);
  return (!!key && key.split("\u0000").some((id) => items.find(id)?.meta?.summary)) || undefined;
}

/** A tool call's row (level 2) and, open, its call and result parts (level 3). */
export function CallRowView({ view, nested, detached }: { view: CallView; nested: boolean; detached: boolean }) {
  const [open, setOpen] = useTranscriptOpen(view.openKey, view.defaultOpen);
  const { projectId, active } = useTranscript();
  const summary = useToolRowSummary({ call: view.call, result: view.result?.entry, state: view.state, lineStats: view.lineStats });
  const callId = isToolRecord(view.call) && typeof view.call.id === "string" ? view.call.id : undefined;
  const loadingBodies = useCompleteBodies(open, view.callItem?.id, view.result?.itemId, view.detachedResult?.itemId);
  const mcp = isToolRecord(view.call) && isMcpCallName(view.call.name);
  const callTime = view.callItem?.time;
  return (
    <div data-loading-bodies={loadingBodies} className={cn(nested && NESTED, detached && DETACHED)}>
      <ToolRenderBoundary kind="call" value={view.call} resetKey={view.result?.entry}>
        <RowLine summary={summary} open={open} onToggle={() => setOpen(!open)} view={view} showOutcome={!open} />
        {open ? (
          <div className="mb-2.5 ml-5 mt-0.5 flex flex-col gap-2.5">
            <div>
              <PartHeader
                title="Tool call"
                tool={typeof view.call.name === "string" ? view.call.name : undefined}
                right={
                  <>
                    {view.state === "streaming" ? (
                      <span className="flex items-center gap-1.5">
                        <Loader2 aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />
                        Streaming
                      </span>
                    ) : null}
                    {callTime ? <time className="tabular-nums">{clockTime(callTime)}</time> : null}
                    {view.callItem ? (
                      <ItemMenu itemId={view.callItem.id} kind="call" toolCallId={view.state === "done" || view.state === "no-result" ? callId : undefined} time={callTime} />
                    ) : null}
                  </>
                }
              >
                {view.callItem?.siblings && view.callItem.siblings.length > 1 ? (
                  <>
                    <Separator />
                    <BranchArrows siblings={view.callItem.siblings} current={view.callItem.id} />
                  </>
                ) : null}
              </PartHeader>
              {/* The call's step: an upload's paths are read on its worker, from its working directory. */}
              <WorkerFileOriginContext.Provider value={view.callItem?.fileOrigin ?? null}>
                <ChatExpansionScope scope={view.callItem?.id ?? `streaming:${callId ?? "call"}`}>
                  <ChatExpansionLoader onExpand={null}>
                    <ToolCallBody call={view.call} partial={view.state === "streaming"} result={view.result?.entry ?? view.detachedResult?.entry} projectId={projectId} />
                  </ChatExpansionLoader>
                </ChatExpansionScope>
              </WorkerFileOriginContext.Provider>
              {view.state === "running" ? <RunningNote since={callTime} /> : null}
              {view.state === "loading" ? (
                <PartNote icon={<Loader2 aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />}>Loading the result</PartNote>
              ) : null}
              {view.state === "no-result" ? (
                <PartNote icon={<CircleDashed aria-hidden className="size-3.5" />}>No result</PartNote>
              ) : null}
            </div>
            {/* A result on a selected branch alternative is off the head's branch: faded, like the rest of that branch. */}
            {view.result ? <ResultPart view={view} result={view.result} faded={!detached && view.result.depth >= active} /> : null}
            {!view.result && view.detachedResult ? <ResultPart view={view} result={view.detachedResult} faded /> : null}
          </div>
        ) : null}
        {mcp && callId && view.state !== "streaming" ? (
          <div className="flex min-w-0 flex-col gap-1 pb-1">
            <McpAppSlot toolCallId={callId} input={view.call.input} output={view.result?.entry.result} />
            {/* Only a call that runs can ask the user during the call: one with a recorded result never polls. */}
            {view.state === "running" ? <McpRunningCallElicitation toolCallId={callId} /> : null}
          </div>
        ) : null}
      </ToolRenderBoundary>
    </div>
  );
}

/** A part row: a call with its result, a platform notice, or a result without its call. */
export function PartRowView({ row }: { row: TranscriptPartRow }) {
  const { items } = useTranscript();
  const view = useCallView(row);
  if (row.kind === "notice") return <NoticeRowView row={row} />;
  if (row.kind === "orphan") {
    const node = items.at(row.depth)?.node;
    const entry = node?.type === "tool_result" ? toolEntries(node.toolResults)[row.index] : undefined;
    return <OrphanRowView row={row} entry={entry} node={node} />;
  }
  if (!view) return <GapLine nested={row.nested} />;
  return <CallRowView view={view} nested={row.nested} detached={row.detached} />;
}

/** A result whose call is not on the path: shown as its own row. */
function OrphanRowView({ row, entry, node }: { row: TranscriptPartRow; entry: ToolResultNode | undefined; node: ResponseNode | undefined }) {
  const [open, setOpen] = useTranscriptOpen(`row:${row.id}:${row.index}`);
  const { projectId, branchName, sessionId } = useTranscript();
  const loadingBodies = useCompleteBodies(open, entry && node ? node.id : undefined);
  if (!entry || !node) return <GapLine nested={row.nested} />;
  const time = String(node.timestamp ?? "");
  return (
    <div data-loading-bodies={loadingBodies} className={cn(row.nested && NESTED, row.detached && DETACHED)}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn(LINE, LINE_HOVER, "w-fit cursor-pointer text-left")}>
        <span className="flex w-3 shrink-0 text-muted-foreground" aria-hidden>
          {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
        </span>
        <Info aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="shrink-0 text-slate-600 dark:text-slate-300">Result</span>
        <span className="min-w-0 truncate text-muted-foreground">without its call on this branch</span>
      </button>
      {open ? (
        <div className="mb-2.5 ml-5 mt-0.5">
          <PartHeader title="Result" right={<><time className="tabular-nums">{clockTime(time)}</time><ItemMenu itemId={node.id} kind="orphan" time={time} /></>} />
          {/* Its step, as a result part has it: the files it names open on that step's worker. */}
          <WorkerFileOriginContext.Provider value={node.fileOrigin ?? null}>
            <ChatExpansionScope scope={node.id}>
              <ToolRenderBoundary kind="result" value={entry}>
                <ToolResultBody result={entry} projectId={projectId} branchName={branchName} sessionId={sessionId} />
              </ToolRenderBoundary>
            </ChatExpansionScope>
          </WorkerFileOriginContext.Provider>
        </div>
      ) : null}
    </div>
  );
}

/**
 * A platform notice's row: "Platform Paused while…", open to its full text.
 * A finished transfer's notice names its file and offers to preview (or
 * download) the files it saved or sent; open, it shows them, with the message
 * the agent read behind a disclosure.
 */
function NoticeRowView({ row }: { row: TranscriptPartRow }) {
  const { items } = useTranscript();
  const [open, setOpen] = useTranscriptOpen(`row:${row.id}:notice`);
  const namesWorkers = useNamesWorkers();
  const node = items.at(row.depth)?.node;
  // A finished transfer's notice names the file and the outcome; older notices show their text.
  const transfer = useTransferNoticeSummary(node?.type === "user_message" ? node.artifactTransferFinished : undefined);
  // The call that started it: an upload's files are in its input, read with its step.
  const { call } = useTransferCallOf(transfer?.operationId);
  if (!node || (node.type !== "user_message" && node.type !== "injected_context")) return <GapLine nested={row.nested} />;
  // The platform's own words: a teammate's read names no worker in them.
  const recorded = typeof node.content === "string" ? node.content : "";
  const text = namesWorkers ? recorded : withoutWorkerNames(recorded, recordedWorkerLabels(items));
  const verb = transfer?.verb ?? (node.type === "injected_context" ? "Added context" : "Platform");
  const detail = transfer ? transfer.text : plainLine(text);
  const time = String(node.timestamp ?? "");
  const files = transfer ? finishedTransferFiles(transfer.state, transfer.result, call) : [];
  const uploaded = transfer?.direction ? transfer.direction === "worker-to-browser" : call?.name === "browser_upload_files";
  // A branch can start with a notice: a stopped chat continued from an
  // earlier point delivers the notices its Stop held first. Its row then
  // carries the branch arrows, as a call's does.
  const siblings = items.at(row.depth)?.meta?.siblings;
  const branches = siblings && siblings.length > 1 ? (
    <>
      <Separator />
      <BranchArrows siblings={siblings} current={node.id} />
    </>
  ) : null;
  return (
    <div className={cn(row.nested && NESTED, row.detached && DETACHED)}>
      <div className="flex min-w-0 items-center gap-1">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn(LINE, LINE_HOVER, "w-fit max-w-[calc(100%+6px)] cursor-pointer text-left")}>
          <span className="flex w-3 shrink-0 text-muted-foreground" aria-hidden>
            {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
          </span>
          <Info aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="shrink-0 text-slate-600 dark:text-slate-300">{verb}</span>
          {/* "Transfer completed · big.bin": the outcome, then the file it names. */}
          {detail && !open && transfer ? <Separator /> : null}
          {detail && !open ? <span className={cn("min-w-0 truncate", transfer ? "font-mono text-xs text-slate-700 dark:text-slate-200" : "text-muted-foreground")}>{detail}</span> : null}
          {!open ? branches : null}
        </button>
        {files.length === 1 ? <TransferFileAction file={files[0]!} origin={null} /> : null}
      </div>
      {open ? (
        <div className="mb-2.5 ml-5 mt-0.5">
          <PartHeader
            title="Notice"
            right={
              <>
                <time className="tabular-nums">{clockTime(time)}</time>
                <ItemMenu itemId={node.id} kind="notice" time={time} text={text} />
              </>
            }
          >
            {branches}
          </PartHeader>
          {transfer ? (
            // The files, as a result part shows them; what the agent read (operation ids and instructions) on request.
            <ChatExpansionScope scope={node.id}>
              <div className="min-w-0 space-y-1">
                {files.length ? (
                  <TransferFilesView files={files} kind={uploaded ? "uploaded" : "saved"} />
                ) : transfer.text ? (
                  <div className="font-mono text-[11.5px] leading-5 text-slate-700 [overflow-wrap:anywhere] dark:text-slate-200">{transfer.text}</div>
                ) : null}
                <PartDisclosure label="Message to the agent" expansionKey="notice-text">
                  <div className="whitespace-pre-wrap break-words text-[13px] leading-5 text-muted-foreground [overflow-wrap:anywhere]">{text}</div>
                </PartDisclosure>
              </div>
            </ChatExpansionScope>
          ) : (
            <div className="whitespace-pre-wrap break-words text-[13px] leading-5 text-muted-foreground [overflow-wrap:anywhere]">{text}</div>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** A step's thinking: one line, open to the full text. */
export function ThinkingRowView({ id, thinking, nested, detached, streaming = false }: { id: string; thinking: string; nested: boolean; detached: boolean; streaming?: boolean }) {
  const [open, setOpen] = useTranscriptOpen(`thinking:${id}`);
  const loadingBodies = useCompleteBodies(open && !streaming, id);
  // Live thinking shows its latest line; recorded thinking its first.
  const lines = thinking.split("\n").filter((line) => line.trim());
  const first = plainLine((streaming ? lines.at(-1) : lines[0]) ?? "") ?? "";
  return (
    <div data-loading-bodies={loadingBodies} className={cn(nested && NESTED, detached && DETACHED)}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn(LINE, LINE_HOVER, "w-fit max-w-[calc(100%+6px)] cursor-pointer text-left")}>
        <span className="flex w-3 shrink-0 text-muted-foreground" aria-hidden>
          {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
        </span>
        {streaming ? <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" /> : <Brain aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
        <span className="shrink-0 text-slate-600 dark:text-slate-300">Thinking</span>
        {!open ? <span className="min-w-0 truncate text-muted-foreground">{first}</span> : null}
      </button>
      {open ? (
        <div className="mb-2.5 ml-5 mt-0.5 max-h-[60vh] overflow-y-auto pr-1 text-[13px] text-muted-foreground">
          <Streamdown mode={streaming ? undefined : "static"} className="prose prose-sm max-w-none text-muted-foreground dark:prose-invert [&_p]:mb-2 [&_p:last-child]:mb-0 [&_*]:text-muted-foreground">
            {thinking}
          </Streamdown>
        </div>
      ) : null}
    </div>
  );
}

/**
 * An item's row in an open work block: its thinking, when its first call is
 * here, then its parts. Nothing for an item whose results show with their
 * calls. A placeholder line until the item loads.
 */
export function WorkRowView({ row }: { row: Extract<TranscriptRow, { type: "work" }> }) {
  const { items } = useTranscript();
  const item = items.at(row.depth);
  const content = useMemo(() => (item ? workRowContent(item, row.block, row.itemBlock) : null), [item, row.block, row.itemBlock]);
  if (!item || !content) return <GapLine nested={row.nested} />;
  const id = item.id;
  const thinking = content.thinking ? stepThinking(item.node) : undefined;
  return (
    <>
      {thinking ? <ThinkingRowView id={id} thinking={thinking} nested={row.nested} detached={row.detached} /> : null}
      {content.parts.map((part) => (
        <PartRowView
          key={part.index}
          row={{
            type: "part",
            key: `r:${id}:${part.index}`,
            depth: row.depth,
            id,
            index: part.index,
            kind: part.kind,
            block: row.block,
            itemBlock: row.itemBlock,
            nested: row.nested,
            live: row.live,
            detached: row.detached,
          }}
        />
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Dividers and items

/**
 * One divider per turn: what it ran on, the model and effort as the
 * composer's chip shows them and the worker, then when the turn ended, how
 * long it took, and, above the later messages the chat leaves behind, that
 * it continues from here. A narrow pane wraps the time, and then the marker,
 * onto a line of its own rather than shortening the names; only a name wider
 * than the pane is shortened. A teammate's read of a shared session shows the
 * model and effort only, no worker.
 */
export function TurnDivider({ row }: { row: Extract<TranscriptRow, { type: "divider" }> }) {
  const modelProviders = useContext(TranscriptModelProvidersContext);
  const shared = useSharedSessionModel(row.run?.selection.model);
  const namesWorkers = useNamesWorkers();
  const stamp = formatConversationTimestamp(row.time);
  const duration = elapsedLabel(row.start, row.time);
  const model = row.run ? recordedModelChip(modelProviders, row.run.selection, shared, row.run.ranModel) : null;
  const worker = namesWorkers ? row.run?.worker : undefined;
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1 pb-7 pt-3 text-xs text-muted-foreground", row.detached && DETACHED)}>
      <span aria-hidden className="h-px min-w-4 flex-1 bg-border" />
      {model ? (
        <span className="flex min-w-0 max-w-full whitespace-nowrap" title={model.title}>
          <ModelChipLabel maker={model.maker} name={model.name} efforts={model.efforts} effort={model.effort} speed={model.speed} daybreak={model.daybreak} />
        </span>
      ) : null}
      {worker ? (
        <span className="flex min-w-0 max-w-full items-center gap-1 whitespace-nowrap" title={`Worker ${worker}`}>
          <Monitor aria-hidden className="size-3.5 shrink-0" />
          <span className="min-w-0 truncate">{worker}</span>
        </span>
      ) : null}
      <span className="ml-1 flex shrink-0 items-center gap-2 whitespace-nowrap">
        {stamp ? (
          <time dateTime={row.time} className="tabular-nums">
            {stamp}
          </time>
        ) : null}
        {duration ? (
          <span className="tabular-nums" title={`The turn took ${duration}`}>
            +{duration}
          </span>
        ) : null}
      </span>
      {row.head ? <HeadMarker /> : null}
    </div>
  );
}

/**
 * A row's content by type. Memoized: the virtualizer renders the list on
 * every scroll frame, and a row changes only with its row object, the
 * transcript context or the disclosures it reads.
 */
export const TranscriptRowView = memo(function TranscriptRowView({ row, onToggle }: { row: TranscriptRow; onToggle: (key: string, open: boolean) => void }) {
  const { renderItem } = useTranscript();
  switch (row.type) {
    case "item":
      return <>{renderItem(row)}</>;
    case "segment":
      return <SegmentLine block={row.block} open={row.open} detached={row.detached} onToggle={() => onToggle(row.openKey, !row.open)} />;
    case "live":
      return <LiveHeader calls={row.calls} start={row.start} open={row.open} onToggle={() => onToggle(row.openKey, !row.open)} />;
    case "earlier":
      return <EarlierLine count={row.count} onShow={() => onToggle(row.openKey, true)} />;
    case "work":
      return <WorkRowView row={row} />;
    case "part":
      return <PartRowView row={row} />;
    case "divider":
      return <TurnDivider row={row} />;
    case "gap":
      return <SectionPlaceholder height={row.height} />;
  }
});

/** Streaming tool calls stay collapsed until the reader opens them. */
export function StreamingCallRows({ calls, nested }: { calls: StreamingToolCall[]; nested: boolean }) {
  return (
    <>
      {calls.map((call, index) => {
        const callId = isToolRecord(call) && typeof call.id === "string" ? call.id : `streaming-${index}`;
        const view: CallView = { openKey: `stream:${callId}`, call, state: "streaming", defaultOpen: false };
        return <CallRowView key={callId} view={view} nested={nested} detached={false} />;
      })}
    </>
  );
}

/** The header the streaming calls show under when no recorded work is live yet. */
export function StreamingLiveHeader({ calls, start }: { calls: number; start: string }) {
  const [open, setOpen] = useState(true);
  return <LiveHeader calls={calls} start={start} open={open} onToggle={() => setOpen(!open)} />;
}

// ---------------------------------------------------------------------------
// Visible items

/** The ⋯ menu of a message, a card, a question or an answer, beside it (positioned by `className`): shown on hover and
 * focus, always on touch screens. */
export function MessageActions({ className, kind = "message", ...item }: { itemId: string; kind?: ItemMenuKind; time?: string; text?: string; onEdit?: () => void; className?: string }) {
  return (
    <div
      className={cn(
        "absolute opacity-100 transition-opacity md:opacity-0 md:group-hover/message:opacity-100 md:focus-within:opacity-100 md:has-[[data-state=open]]:opacity-100",
        className,
      )}
    >
      <ItemMenu {...item} kind={kind} />
    </div>
  );
}

/**
 * Thinking shown with its step: above its text, or alone when no tool call
 * row shows it. `item` is the step's item block, which says which of its
 * calls are tool work.
 */
export function StepThinking({ node, item, detached }: { node: ResponseNode | undefined; item: Pick<ChatOutlineItem, "results"> | undefined; detached: boolean }) {
  const workCall = node?.type === "assistant_message" && outlineStepCallRoles(node.toolCalls, item).includes("work");
  const thinking = hasStepText(node) || !workCall ? stepThinking(node) : undefined;
  if (!thinking || !node) return null;
  return <ThinkingRowView id={node.id} thinking={thinking} nested={false} detached={detached} />;
}
