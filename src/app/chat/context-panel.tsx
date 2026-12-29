/**
 * The composer's context meter and its panel.
 *
 * The meter shows how much of the model's context window the conversation's
 * latest measured request used, or until a response measures a request of the
 * current context, the runner's estimate (≈): of the request under way, or
 * after a context reset of the fresh context's first request as the reset
 * recorded it. A narrow composer (a phone's) shows the numbers without the bar
 * ("15k/1M"). Clicking it opens the panel:
 * the request's size over the window, and what it was made of, by group
 * (system prompt, instructions, MCP, tools, conversation), largest first, with
 * an estimate of each part's tokens. A group of several parts folds open; every
 * part can be opened to read its text or tool definitions, and an MCP server,
 * part of no request, shows its tools as the agent's lookup would list
 * them now. A text reads as Markdown (Preview) or as the agent receives it
 * (Source), one choice for every part, kept in the browser
 * (context-part-text.tsx). Every part is sent: the panel shows the context, it
 * doesn't edit it (see shared/context-sections.ts).
 *
 * Before a conversation exists (New Chat, the launch dialog), the panel shows
 * what its first request would hold in the selected project and branch (the
 * server's preview).
 *
 * The message editors of a draft and of a queued message show the same meter
 * as the composer: the chat provides what it reads
 * (`SessionContextMeterContext`). So does the chat sidebar's Usage tab on a
 * large desktop, which keeps the panel's summary open (`SessionContextSection`).
 */

import { api } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { apiErrorMessage } from "@/api/api-error";
import { CopyButton } from "@/components/ui/copy-button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { endlessWordClass } from "@/lib/endless-words";
import { cn } from "@/lib/utils";
import { FileViewModeSwitch, isMarkdownTooLargeForPreview } from "@/project/components/TextFilePreview";
import { keepPreviousData } from "@tanstack/react-query";
import { ChevronDown, Loader2, ScrollText } from "lucide-react";
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import type { TokenUsage } from "../../../shared/conversation";
import { DEFAULT_CONTEXT_WINDOW } from "../../../shared/model-catalog";
import { ContextTextPreview, setContextTextView, useContextTextView } from "./context-part-text";
import { isPublicReadTeam } from "../../../shared/public-sessions";

import {
  CONTEXT_SECTION_IDS,
  CONTEXT_SECTIONS,
  CORE_TOOLS_ID,
  COMPUTER_TOOLS_ID,
  REMEDIATION_TOOLS_ID,
  estimateContextTokens,
  estimateTokensOf,
  formatTokenCount,
  isContextSectionId,
  isMcpServerContextEntry,
  MCP_TOOLS_ID,
  MCP_TOOLS_INFO,
  PUBLISHED_SYSTEM_ID,
  type ContextComposition,
  type ContextPart,
  type ContextPreviewQuery,
  type ContextSectionId,
  type ContextTargetQuery,
  type ContextView,
} from "../../../shared/context-sections";

/** The groups the panel shows, each with its colour in the bar. */
type GroupId = "system" | "instructions" | "mcp" | "tools" | "messages";
const GROUPS: Record<GroupId, { label: string; color: string }> = {
  system: { label: "System prompt", color: "var(--chart-1)" },
  instructions: { label: "Instructions", color: "var(--chart-2)" },
  mcp: { label: "MCP", color: "var(--chart-3)" },
  tools: { label: "Tools", color: "var(--chart-4)" },
  messages: { label: "Conversation", color: "var(--chart-5)" },
};
const GROUP_ORDER = Object.keys(GROUPS) as GroupId[];
const INSTRUCTION_SECTIONS: ReadonlySet<string> = new Set<ContextSectionId>(["account-instructions", "project-instructions", "private-instructions", "skills"]);
/** What r5d's own tool groups hold. They are listed under Tools; the MCP tools under MCP. */
const TOOL_GROUP_DESCRIPTIONS: Readonly<Record<string, string>> = {
  [CORE_TOOLS_ID]: "File, shell, browser, web, plan and delegation tools.",
  [COMPUTER_TOOLS_ID]: "See and use the screens of your macOS VMs.",
  [REMEDIATION_TOOLS_ID]: "Recheck the workspace and confirm the remediation. Only in workspace remediation chats.",
};
/** Only the runner knows them: a new conversation's preview has no sizes for them. */
const PREVIEW_UNMEASURED: readonly ContextSectionId[] = ["base", "conversation"];

/** One part of the context: a section, a tool group, an MCP server or the messages. */
type Part = {
  /** The context entry (`account-instructions`, `mcp:<id>`, `tools`…); null for the messages. */
  id: string | null;
  group: GroupId;
  label: string;
  description?: string;
  detail?: string;
  /** Estimated tokens; null while no request measured it, and for an MCP server, which is part of no request. */
  tokens: number | null;
  /** The tools of a tool group. */
  tools?: number;
  /** Has a text or tools to read. */
  viewable: boolean;
};

/** A group as the panel lists it: its parts, their tokens and what its row says of them. */
type Group = { id: GroupId; detail: string; tokens: number | null; parts: Part[] };

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
/** Largest first; parts without a size after the rest, in their order. */
const bySize = <T extends { tokens: number | null }>(items: readonly T[]) =>
  items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => (b.item.tokens ?? -1) - (a.item.tokens ?? -1) || a.index - b.index)
    .map(({ item }) => item);

/** What a group's row says of its parts. */
function groupDetail(id: GroupId, parts: readonly Part[], composition: ContextComposition): string {
  switch (id) {
    case "messages":
      return plural(composition.messages.count, "message");
    case "tools":
      return plural(parts.reduce((sum, part) => sum + (part.tools ?? 0), 0), "tool");
    case "mcp": {
      const tools = parts.find((part) => part.id === MCP_TOOLS_ID)?.tools;
      const servers = parts.filter((part) => part.id !== MCP_TOOLS_ID).length;
      // A published chat's visitors aren't told of its owner's servers, so not that there are none either.
      const none = composition.sections.some((section) => section.id === PUBLISHED_SYSTEM_ID) ? null : "no servers";
      return [tools === undefined ? null : plural(tools, "tool"), servers ? plural(servers, "server") : none].filter(Boolean).join(" · ");
    }
    case "instructions":
      return parts.length === 1 ? parts[0]!.label : plural(parts.length, "part");
    case "system":
      // A published chat's system prompt is one part, which says that it isn't shown.
      return (parts.length === 1 && parts[0]!.detail) || plural(parts.length, "part");
  }
}

/** The panel's groups, largest first: the request's parts and the MCP servers its MCP tools reach. A new
 * conversation's preview also lists the parts it can't size and no messages. */
function contextGroups(composition: ContextComposition | null, inputTokens: number | null, { preview = false }: { preview?: boolean } = {}): { groups: Group[]; total: number | null } {
  if (!composition) return { groups: [], total: null };
  const estimates = estimateContextTokens(composition, inputTokens);
  const parts: Part[] = [];
  const known = new Set<string>();
  const sectionGroup = (id: string): GroupId => (id === MCP_TOOLS_ID || isMcpServerContextEntry(id) ? "mcp" : INSTRUCTION_SECTIONS.has(id) ? "instructions" : "system");
  for (const section of composition.sections) {
    known.add(section.id);
    const info = isContextSectionId(section.id) ? CONTEXT_SECTIONS[section.id] : undefined;
    parts.push({
      id: section.id,
      group: sectionGroup(section.id),
      label: section.label ?? info?.label ?? section.id,
      description: info?.description,
      detail: section.detail,
      tokens: estimates.sections.get(section.id)!,
      viewable: true,
    });
  }
  for (const id of preview ? PREVIEW_UNMEASURED : []) {
    if (known.has(id)) continue;
    known.add(id);
    parts.push({ id, group: "system", label: CONTEXT_SECTIONS[id].label, description: CONTEXT_SECTIONS[id].description, detail: "Sized after the first request", tokens: null, viewable: false });
  }
  for (const group of composition.tools) {
    if (known.has(group.id)) continue;
    known.add(group.id);
    const tokens = estimates.tools.get(group.id)!;
    if (group.id === MCP_TOOLS_ID)
      parts.push({ id: group.id, group: "mcp", label: "MCP tools", description: MCP_TOOLS_INFO.description, detail: "lookup_mcp, call_mcp", tokens, tools: group.count, viewable: true });
    // An MCP server recorded as a tool group, in an older request.
    else if (isMcpServerContextEntry(group.id)) parts.push({ id: group.id, group: "mcp", label: group.label ?? "MCP server", detail: plural(group.count, "tool"), tokens, viewable: true });
    // r5d's own tools: the core tools, and a remediation's.
    else
      parts.push({
        id: group.id,
        group: "tools",
        label: group.id === CORE_TOOLS_ID ? "Core tools" : (group.label ?? group.id),
        description: TOOL_GROUP_DESCRIPTIONS[group.id],
        detail: [plural(group.count, "tool"), group.detail].filter(Boolean).join(" · "),
        tokens,
        tools: group.count,
        viewable: true,
      });
  }
  // The servers the MCP tools reach: part of no request, so they have no size; the agent reads their tools in its
  // lookups' results.
  for (const server of composition.servers ?? []) {
    if (known.has(server.id)) continue;
    known.add(server.id);
    parts.push({ id: server.id, group: "mcp", label: server.label, detail: [plural(server.count, "tool"), server.detail].filter(Boolean).join(" · "), tokens: null, viewable: true });
  }
  if (!preview) parts.push({ id: null, group: "messages", label: "Messages", detail: `${plural(composition.messages.count, "message")} and tool results`, tokens: estimates.messages, viewable: false });
  const groups = GROUP_ORDER.flatMap((id): Group[] => {
    const members = parts.filter((part) => part.group === id);
    if (!members.length) return [];
    const tokens = members.some((part) => part.tokens !== null) ? members.reduce((sum, part) => sum + (part.tokens ?? 0), 0) : null;
    // Sections keep the runner's order among parts of the same size.
    const ordered = bySize(members.map((part) => ({ part, rank: part.id !== null && isContextSectionId(part.id) ? CONTEXT_SECTION_IDS.indexOf(part.id) : CONTEXT_SECTION_IDS.length })).sort((a, b) => a.rank - b.rank).map(({ part }) => part));
    return [{ id, detail: groupDetail(id, ordered, composition), tokens, parts: ordered }];
  });
  return { groups: bySize(groups), total: estimates.total };
}

const tokenText = (tokens: number | null) => (tokens === null ? "—" : formatTokenCount(tokens));
/** A part's share of the whole: whole percent from 10, else one decimal. */
function shareText(tokens: number | null, total: number | null): string {
  if (tokens === null || !total) return "";
  const share = (tokens / total) * 100;
  return share >= 10 ? `${Math.round(share)}%` : share >= 0.1 ? `${share.toFixed(1)}%` : share > 0 ? "<0.1%" : "";
}

/** A new conversation's context (New Chat, the launch dialog): where it would be created, which the preview reads. */
export type DraftContext = {
  /** A project's branch, or null for a workspace chat (no project). */
  place: { projectId: string; branchName: string } | null;
};

interface ContextMeterProps {
  sessionId?: string;
  /** A teammate's composer, with the owner's prompt access: the context reads through the team, as their sidebar's
   * Usage does. */
  team?: string | null;
  inputTokens: number;
  /** `inputTokens` is the runner's estimate of a request no response has measured yet: the meter says ≈. */
  estimated?: boolean;
  contextWindow: number;
  stepId?: string | null;
  /** While a fresh context has made no request yet: the reset that recorded its first request, which the panel shows. */
  resetId?: string | null;
  /** Before the conversation exists: where it would be created. */
  draft?: DraftContext;
}

/** What the composer's meter shows for a conversation: its latest measured request, else the estimate of the request
 * its context makes next or is making (`tokenUsage.estimated`). */
export type SessionContextMeterState = {
  sessionId: string;
  /** The latest measured request's tokens and context window, or an estimate (`estimated`); absent before the first
   * request, and after a reset recorded before resets kept their next request. */
  tokenUsage?: TokenUsage;
  /** The context window of the composer's selected model (a teammate's: the one their owner chose), which the meter shows
   * until a request measured one (also after a compaction): the composer's own fallback, so that the Usage tab and its
   * badge say what the meter says. */
  fallbackWindow?: number;
  stepId?: string | null;
  /** The reset whose fresh context's first request the panel shows while that context made no request yet. */
  resetId?: string | null;
};

/** Provided by the chat for the message editors, whose meter is the composer's. */
export const SessionContextMeterContext = createContext<SessionContextMeterState | null>(null);

/** The open chats' meters, for what the app's header opens outside the chat (Usage & cost… in its menu): the chat
 * publishes its own while it shows (`SessionContextMeterProvider`). */
const publishedMeters = new Map<string, SessionContextMeterState>();
const meterListeners = new Set<() => void>();
const subscribeMeters = (listener: () => void) => {
  meterListeners.add(listener);
  return () => {
    meterListeners.delete(listener);
  };
};
function setPublishedMeter(sessionId: string, state: SessionContextMeterState | null) {
  if (state) publishedMeters.set(sessionId, state);
  else publishedMeters.delete(sessionId);
  for (const listener of meterListeners) listener();
}

/** The chat's meter for what it renders (`SessionContextMeterContext`), and published for what the header opens. */
export function SessionContextMeterProvider({ value, children }: { value: SessionContextMeterState; children: ReactNode }) {
  useEffect(() => {
    setPublishedMeter(value.sessionId, value);
    return () => {
      if (publishedMeters.get(value.sessionId) === value) setPublishedMeter(value.sessionId, null);
    };
  }, [value]);
  return <SessionContextMeterContext.Provider value={value}>{children}</SessionContextMeterContext.Provider>;
}

/** A conversation's meter as its chat provides it, else as its open chat publishes it; null outside its chat. The
 * usage views that show their numbers live read its step (`useSessionUsageQuery`'s `live`). */
export function useSessionMeter(sessionId: string): SessionContextMeterState | null {
  const provided = useContext(SessionContextMeterContext);
  const published = useSyncExternalStore(subscribeMeters, () => publishedMeters.get(sessionId) ?? null, () => null);
  return provided && provided.sessionId === sessionId ? provided : published;
}

/**
 * The composer's meter in a message editor, from what the chat
 * provides; nothing outside that conversation's chat. `fallbackWindow` is the
 * context window of the model the message names, as the composer's is its
 * selected model's: the meter shows it until a request measured one.
 */
export function SessionContextMeter({ sessionId, fallbackWindow }: { sessionId: string; fallbackWindow: number }) {
  const state = useContext(SessionContextMeterContext);
  if (!state || state.sessionId !== sessionId) return null;
  return (
    <ContextMeter
      sessionId={sessionId}
      inputTokens={state.tokenUsage?.inputTokens ?? 0}
      estimated={state.tokenUsage?.estimated}
      contextWindow={state.tokenUsage?.contextWindow ?? fallbackWindow}
      stepId={state.stepId}
      resetId={state.resetId}
    />
  );
}

/**
 * The room the meter's bar takes in a composer: its `w-10` and the two `gap-1.5` around it. A narrow composer gives it
 * to its attachment chips when they need it, and says so with `data-attachments-crowded` on its box; the meter then shows
 * "15k/1M" (composer.tsx).
 */
export const CONTEXT_BAR_ROOM_PX = 40 + 2 * 6;

/** The meter, and for an existing or a new conversation the panel it opens. */
export function ContextMeter({ sessionId, team = null, inputTokens, estimated = false, contextWindow, stepId, resetId, draft }: ContextMeterProps) {
  const percent = Math.min((inputTokens / contextWindow) * 100, 100);
  // The panel's numbers: 15k of 1M, not 1000k. An estimate says so: ≈42k.
  const approximate = estimated && inputTokens > 0;
  const used = `${approximate ? "≈" : ""}${formatTokenCount(inputTokens)}`;
  const windowText = formatTokenCount(contextWindow);
  const usage = `${used}/${windowText}`;
  // In a narrow composer (a phone's) whose attachment chips need the bar's room (the composer's
  // `data-attachments-crowded`, `CONTEXT_BAR_ROOM_PX`), the meter shows the numbers alone, "15k/1M", the used tokens
  // amber where the bar would be. Otherwise, and at every other width, it shows its bar.
  const meter = (
    <>
      <span className={cn("font-medium", percent > 80 && "@max-[400px]/composer:[[data-attachments-crowded]_&]:text-amber-700 dark:@max-[400px]/composer:[[data-attachments-crowded]_&]:text-amber-400")}>{used}</span>
      <span className="h-1 w-10 overflow-hidden rounded-full bg-muted @max-[400px]/composer:[[data-attachments-crowded]_&]:hidden" aria-hidden="true">
        <span
          className={cn("block h-full rounded-full transition-all", percent > 80 ? "bg-amber-500" : percent > 50 ? "bg-primary/60" : "bg-muted-foreground/35")}
          style={{ width: `${percent}%` }}
        />
      </span>
      <span>/{windowText}</span>
    </>
  );
  // Context usage: readable at full muted-foreground.
  const meterClass = "ml-auto flex h-7 shrink-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums @max-[400px]/composer:[[data-attachments-crowded]_&]:gap-0";
  const trigger = (
    <button
      type="button"
      className={cn(meterClass, "cursor-pointer rounded-md px-1.5 transition-colors hover:bg-muted/50 hover:text-foreground data-[state=open]:bg-muted/60 data-[state=open]:text-foreground")}
      aria-label={`Context: ${approximate ? "about " : ""}${formatTokenCount(inputTokens)}/${windowText} tokens${approximate ? ", estimated" : ""}. Show what the context ${sessionId ? "is" : "would be"} made of`}
    >
      {meter}
    </button>
  );
  if (sessionId)
    return (
      <SessionContextPanel sessionId={sessionId} team={team} inputTokens={inputTokens} estimated={approximate} contextWindow={contextWindow} stepId={stepId ?? null} resetId={resetId ?? null}>
        {trigger}
      </SessionContextPanel>
    );
  if (draft)
    return (
      <DraftContextPanel draft={draft} contextWindow={contextWindow}>
        {trigger}
      </DraftContextPanel>
    );
  return (
    <div className={meterClass} title={`Context used: ${usage} tokens${approximate ? " (estimated)" : ""}`}>
      {meter}
    </div>
  );
}

/** Open on click or Enter; close on Escape, a click outside or another click on the trigger. */
function usePopoverOpen() {
  const [open, setOpen] = useState(false);
  return { open, onOpenChange: setOpen };
}

/** What the context's summary shows: its size over the window, the bar and the groups that make it up. */
type ContextSummaryProps = {
  groups: Group[];
  /** The request's size; null while unknown. */
  total: number | null;
  /** The total is an estimate rather than a provider's count. */
  approximate: boolean;
  /** What the estimate is, in the total's tooltip; else "Estimated from the parts". */
  approximateTitle?: string;
  /** The model's context window; null while no model is known (a chat without a request, to a reader who doesn't prompt
   * in it): the summary then names no window. */
  windowTokens: number | null;
  /** Under the size's share of the window: which request it is. */
  caption: string;
  /** Shown instead of the groups while they load. */
  loading: string | null;
  error: string | null;
  onRetry: () => void;
  /** Opens a part to read; none: parts can't be opened yet. */
  onView?: (part: Part) => void;
};

/**
 * The summary the composer's popover and the chat sidebar's Usage tab show alike: the size as the Cost section shows
 * its total, the bar, and one row per group, largest first, which is also the bar's legend. In the popover
 * (`popover`) the groups scroll under a fixed header. Kept open in the sidebar (`section`) it
 * is one column that the tab's body scrolls, with `action` (Compact now…) beside its heading.
 */
function ContextSummary({
  variant,
  action,
  groups,
  total,
  approximate,
  approximateTitle,
  windowTokens,
  caption,
  loading,
  error,
  onRetry,
  onView,
}: ContextSummaryProps & { variant: "popover" | "section"; action?: ReactNode }) {
  const [open, setOpen] = useState<ReadonlySet<GroupId>>(() => new Set());
  const toggle = (id: GroupId) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const head = (
    <>
      <div className="flex min-h-6 items-center justify-between gap-3">
        <h3 className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">Context</h3>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div className="mt-2 flex min-w-0 items-end gap-2.5">
        <p
          className="shrink-0 text-[30px] leading-8 font-semibold tracking-[-0.03em] tabular-nums"
          title={total === null ? undefined : approximate ? (approximateTitle ?? "Estimated from the parts") : "The provider's count; the parts are estimates"}
        >
          {total === null ? "—" : `${approximate ? "≈" : ""}${formatTokenCount(total)}`}
        </p>
        <p className="min-w-0 pb-0.5 text-[11.5px] leading-[15px] text-muted-foreground tabular-nums">
          {windowTokens === null ? null : (
            <>
              {total === null ? `of ${formatTokenCount(windowTokens)}` : `${Math.min(100, Math.round((total / windowTokens) * 100))}% of ${formatTokenCount(windowTokens)}`}
              <br />
            </>
          )}
          {caption}
        </p>
      </div>
      <ContextBar groups={groups} windowTokens={windowTokens} />
    </>
  );
  const list = loading ? (
    <p className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
      <Loader2 className="h-3.5 w-3.5 animate-spin" /> {loading}
    </p>
  ) : error ? (
    <p className="py-2 text-xs text-destructive">
      {error}{" "}
      <button type="button" className="underline" onClick={onRetry}>
        Retry
      </button>
    </p>
  ) : groups.length ? (
    <ul aria-label="What the context holds">
      {groups.map((group) => (
        <ContextGroupRow key={group.id} group={group} total={total} open={open.has(group.id)} onToggle={() => toggle(group.id)} onView={onView} />
      ))}
    </ul>
  ) : (
    <p className="py-2 text-xs text-muted-foreground">What the context holds shows after the agent&apos;s next model request.</p>
  );
  if (variant === "section")
    return (
      <>
        <header className="px-3.5 pt-3.5">{head}</header>
        <div className="px-3.5 pt-2 pb-3">{list}</div>
      </>
    );
  return (
    <>
      <header className="shrink-0 border-b border-border/70 px-3.5 pt-3 pb-3.5">{head}</header>
      <div className="max-h-[min(30rem,60vh)] min-h-0 flex-1 overflow-y-auto px-3.5 py-1.5">{list}</div>
    </>
  );
}

/** One group: its colour, name, what it holds and its size. A group of several parts folds open; a group of one part
 * opens it. */
function ContextGroupRow({ group, total, open, onToggle, onView }: { group: Group; total: number | null; open: boolean; onToggle: () => void; onView?: (part: Part) => void }) {
  const info = GROUPS[group.id];
  const many = group.parts.length > 1;
  const only = many ? undefined : group.parts[0];
  const view = only && only.viewable && onView ? () => onView(only) : undefined;
  return (
    <li>
      <button
        type="button"
        disabled={!many && !view}
        onClick={many ? onToggle : view}
        aria-expanded={many ? open : undefined}
        aria-label={many ? undefined : view ? `View ${only!.label}` : undefined}
        title={only?.description}
        className="-mx-1.5 flex h-9 w-[calc(100%+0.75rem)] min-w-0 items-center gap-2 rounded-md px-1.5 text-left transition-colors hover:bg-muted/50 disabled:cursor-default disabled:hover:bg-transparent"
      >
        <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: info.color }} aria-hidden="true" />
        <span className="shrink-0 text-[13px] font-medium">{info.label}</span>
        <span className="min-w-0 truncate text-xs text-muted-foreground">{group.detail}</span>
        {many ? <ChevronDown className={cn("-ml-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" /> : null}
        <span className="ml-auto shrink-0 pl-2 text-[13px] font-medium tabular-nums">{tokenText(group.tokens)}</span>
        <span className="w-11 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{shareText(group.tokens, total)}</span>
      </button>
      {many && open ? (
        <ul className="mb-1.5 ml-[4.5px] border-l border-border pl-[12.5px]" aria-label={info.label}>
          {group.parts.map((part) => {
            const viewPart = part.viewable && onView ? () => onView(part) : undefined;
            return (
              <li key={part.id ?? "messages"}>
                <button
                  type="button"
                  disabled={!viewPart}
                  onClick={viewPart}
                  aria-label={viewPart ? `View ${part.label}` : undefined}
                  title={part.description}
                  className="-mx-1.5 flex h-7 w-[calc(100%+0.75rem)] min-w-0 items-center gap-2 rounded-md px-1.5 text-left transition-colors hover:bg-muted/50 disabled:cursor-default disabled:hover:bg-transparent"
                >
                  <span className="min-w-0 shrink truncate text-xs text-foreground/85">{part.label}</span>
                  {part.detail ? <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">{part.detail}</span> : <span className="flex-1" />}
                  <span className="shrink-0 pl-2 text-xs text-muted-foreground tabular-nums">{part.tokens === null ? "" : formatTokenCount(part.tokens)}</span>
                  <span className="w-11 shrink-0" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </li>
  );
}

/** The window's bar: the used part exactly as wide as its share of the window, split between the groups by size,
 * largest first, with hairline gaps; then the free part. A group too small to show keeps its place in the list only:
 * the bar never makes a nearly empty window look fuller than it is. It is empty while no window is known. */
function ContextBar({ groups, windowTokens }: { groups: Group[]; windowTokens: number | null }) {
  const segments = groups.filter((group) => (group.tokens ?? 0) > 0);
  const used = segments.reduce((sum, group) => sum + (group.tokens ?? 0), 0);
  return (
    <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label="Context window use by group">
      {windowTokens !== null && segments.length ? (
        <div
          className={cn("flex h-full shrink-0 gap-[2px] overflow-hidden bg-background transition-[width] duration-300", used < windowTokens && "pr-[2px]")}
          style={{ width: `max(4px, ${Math.min(100, (used / windowTokens) * 100)}%)` }}
        >
          {segments.map((group) => (
            <span
              key={group.id}
              className="h-full min-w-[2px]"
              style={{ flex: `${group.tokens} 1 0px`, background: GROUPS[group.id].color }}
              title={`${GROUPS[group.id].label}: ${formatTokenCount(group.tokens ?? 0)} tokens`}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The popover both panels share: the summary over the composer, opened by its meter. */
function ContextPopover({ state, trigger, ...summary }: { state: ReturnType<typeof usePopoverOpen>; trigger: ReactNode } & ContextSummaryProps) {
  const { open, onOpenChange } = state;
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        {trigger}
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        collisionPadding={12}
        aria-label="Context"
        // At most the room the side has (New Chat's composer sits mid-page): the groups scroll.
        className="flex max-h-[var(--radix-popover-content-available-height)] w-[min(25rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-xl p-0 shadow-[0_8px_30px_-6px_rgb(0_0_0/0.18)]"
      >
        <ContextSummary variant="popover" {...summary} />
      </PopoverContent>
    </Popover>
  );
}

/**
 * A conversation's context as its latest measured request had it, read while it shows (`enabled`): what the
 * composer's popover and the sidebar's Usage tab show. Until a response measures a request of the context, its
 * estimate (`estimated`): the request being made, or while a fresh context has made none, its first request as the
 * reset recorded it (`resetId`). `dialog` is the part opened from the summary, to read. A teammate (`team`) reads a
 * shared session's through the team ("A teammate's sidebar").
 */
function useSessionContext({
  sessionId,
  team = null,
  inputTokens,
  estimated,
  contextWindow,
  stepId,
  resetId,
  enabled,
}: {
  sessionId: string;
  team?: string | null;
  inputTokens: number;
  estimated: boolean;
  /** Null while no model is known (`ContextSummaryProps`'s `windowTokens`). */
  contextWindow: number | null;
  stepId: string | null;
  resetId: string | null;
  enabled: boolean;
}): { summary: ContextSummaryProps; dialog: ReactNode } {
  const [viewing, setViewing] = useState<Part | null>(null);
  // The request the chat names: a step's, else the first request of a fresh context that made none yet.
  const target: ContextTargetQuery = stepId ? { step: stepId } : resetId ? { reset: resetId } : {};
  // Keyed by whether the meter's number is an estimate too: when the response measures the step the panel shows, an
  // open panel reads it again and shows the provider's count instead of the estimate.
  const own = api.getChatSessionContext.useQuery({
    queryKey: ["getChatSessionContext", sessionId, stepId, stepId ? null : resetId, estimated],
    queryData: { params: { sessionId }, query: target },
    enabled: enabled && team === null,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
  // Anyone reading a published conversation reads it as a teammate does.
  const publicRead = isPublicReadTeam(team);
  const shared = api.getTeamSessionContext.useQuery({
    queryKey: ["getTeamSessionContext", team, sessionId, stepId, stepId ? null : resetId, estimated],
    queryData: { params: { team: team ?? "", sessionId }, query: target },
    enabled: enabled && team !== null && !publicRead,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const published = api.getPublicSessionContext.useQuery({
    queryKey: ["getPublicSessionContext", sessionId, stepId, stepId ? null : resetId, estimated],
    queryData: { params: { sessionId }, query: target },
    enabled: enabled && publicRead,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const query = team === null ? own : publicRead ? published : shared;
  const view: ContextView | null = query.data?.status === 200 ? query.data.payload : null;
  const request = view?.request ?? null;
  // A request no provider measured shows its estimate, its parts scaled to it as the runner scaled it.
  const size = request ? (request.inputTokens ?? request.estimatedTokens) : null;
  const { groups, total } = useMemo(() => contextGroups(request?.composition ?? null, size), [request, size]);
  const fresh = request !== null && request.stepId === null;
  const approximate = request ? request.inputTokens === null : estimated;
  return {
    summary: {
      groups,
      total: total ?? (inputTokens || null),
      approximate,
      approximateTitle: fresh
        ? "Estimated: what the fresh context's first request holds before the agent sends it"
        : "Estimated from the parts until the provider counts the request",
      windowTokens: request?.contextWindow ?? contextWindow,
      caption: fresh ? "fresh context's first request" : total === null && !inputTokens ? "no request yet" : approximate ? "latest request, estimated" : "latest request",
      loading: query.isPending ? (target.reset ? "Reading the fresh context's first request…" : "Reading the latest model request…") : null,
      error: query.isError && !view ? apiErrorMessage(query.error, "The context could not be read.") : null,
      onRetry: () => void query.refetch(),
      onView: request?.composition ? setViewing : undefined,
    },
    dialog:
      viewing && request ? (
        <SessionPartDialog
          sessionId={sessionId}
          team={team}
          target={request.stepId ? { step: request.stepId } : { reset: request.resetId ?? "" }}
          part={viewing}
          onClose={() => setViewing(null)}
        />
      ) : null,
  };
}

function SessionContextPanel({
  sessionId,
  team,
  inputTokens,
  estimated,
  contextWindow,
  stepId,
  resetId,
  children,
}: {
  sessionId: string;
  team: string | null;
  inputTokens: number;
  estimated: boolean;
  contextWindow: number;
  stepId: string | null;
  resetId: string | null;
  children: ReactNode;
}) {
  const state = usePopoverOpen();
  const context = useSessionContext({ sessionId, team, inputTokens, estimated, contextWindow, stepId, resetId, enabled: state.open });
  return (
    <>
      <ContextPopover state={state} trigger={children} {...context.summary} />
      {context.dialog}
    </>
  );
}

/**
 * The context kept open, in the chat sidebar's Usage tab and in Usage & cost… where the sidebar
 * isn't: the composer meter's summary of the conversation's latest measured request (or its estimate), with its parts
 * to read, from what its chat provides (`SessionContextMeterContext`) or, outside the chat (the header's menu),
 * publishes; nothing for a conversation whose chat isn't open. `action` goes beside its heading. A teammate (`team`)
 * reads a shared session's through the team.
 */
export function SessionContextSection({ sessionId, team = null, action, className }: { sessionId: string; team?: string | null; action?: ReactNode; className?: string }) {
  const current = useSessionMeter(sessionId);
  const tokenUsage = current?.tokenUsage;
  const context = useSessionContext({
    sessionId,
    team,
    inputTokens: tokenUsage?.inputTokens ?? 0,
    estimated: tokenUsage?.estimated === true,
    // The composer's fallback is its selected model's window (`fallbackWindow`, which the chat provides); the latest
    // request's window replaces it as soon as a request measured one. A request that recorded none is measured against
    // the default; before the first request, a chat without a composer (a reader who doesn't prompt) knows no window.
    contextWindow: tokenUsage?.contextWindow ?? current?.fallbackWindow ?? (tokenUsage ? DEFAULT_CONTEXT_WINDOW : null),
    stepId: current?.stepId ?? null,
    resetId: current?.resetId ?? null,
    enabled: current !== null,
  });
  if (!current) return null;
  return (
    <section aria-label="Context" className={className}>
      <ContextSummary variant="section" action={action} {...context.summary} />
      {context.dialog}
    </section>
  );
}

/** Before the conversation exists: what its first request would hold in the selected project and branch, or in a
 * workspace chat. */
function DraftContextPanel({ draft, contextWindow, children }: { draft: DraftContext; contextWindow: number; children: ReactNode }) {
  const state = usePopoverOpen();
  const [viewing, setViewing] = useState<Part | null>(null);
  const projectId = draft.place?.projectId;
  const branchName = draft.place?.branchName;
  // A workspace chat's preview names no project or branch.
  const target = useMemo<ContextPreviewQuery>(() => (projectId && branchName ? { projectId, branchName } : {}), [projectId, branchName]);
  // Keyed by the project and branch (none: a workspace chat): another target's parts are never shown for this one.
  const account = useAccount();
  const query = account.api.getContextPreview.useQuery({
    queryKey: account.key(["getContextPreview", projectId ?? null, branchName ?? null]),
    queryData: { query: target },
    enabled: state.open,
    staleTime: 30_000,
  });
  const preview = query.data?.status === 200 ? query.data.payload : null;
  const { groups, total } = useMemo(() => contextGroups(preview?.composition ?? null, null, { preview: true }), [preview]);
  return (
    <>
      <ContextPopover
        state={state}
        trigger={children}
        groups={groups}
        total={total}
        approximate
        windowTokens={contextWindow}
        caption={draft.place ? "a new chat here" : "a new chat in Chats"}
        loading={query.isPending ? "Reading what a new chat here starts with…" : null}
        error={query.isError ? apiErrorMessage(query.error, "The context could not be read.") : null}
        onRetry={() => void query.refetch()}
        onView={preview ? setViewing : undefined}
      />
      {viewing ? <PreviewPartDialog target={target} part={viewing} onClose={() => setViewing(null)} /> : null}
    </>
  );
}

/** One part's text or tool definitions, as the latest request had it, or as a fresh context's first request holds it
 * (`target.reset`). */
function SessionPartDialog({ sessionId, team, target, part, onClose }: { sessionId: string; team: string | null; target: ContextTargetQuery; part: Part; onClose: () => void }) {
  const own = api.getChatSessionContextPart.useQuery({
    queryKey: ["getChatSessionContextPart", sessionId, target.step ?? null, target.reset ?? null, part.id],
    queryData: { params: { sessionId, partId: part.id! }, query: target },
    enabled: team === null,
    staleTime: Infinity,
  });
  const publicRead = isPublicReadTeam(team);
  const shared = api.getTeamSessionContextPart.useQuery({
    queryKey: ["getTeamSessionContextPart", team, sessionId, target.step ?? null, target.reset ?? null, part.id],
    queryData: { params: { team: team ?? "", sessionId, partId: part.id! }, query: target },
    enabled: team !== null && !publicRead,
    staleTime: Infinity,
    retry: false,
  });
  const published = api.getPublicSessionContextPart.useQuery({
    queryKey: ["getPublicSessionContextPart", sessionId, target.step ?? null, target.reset ?? null, part.id],
    queryData: { params: { sessionId, partId: part.id! }, query: target },
    enabled: publicRead,
    staleTime: Infinity,
    retry: false,
  });
  const query = team === null ? own : publicRead ? published : shared;
  const content = query.data?.status === 200 ? query.data.payload : null;
  // An MCP server is part of no request: the MCP tools reach it.
  const status =
    part.id !== null && isMcpServerContextEntry(part.id) && part.tokens === null
      ? "Reached by the MCP tools, not sent in the request"
      : target.reset
        ? "In the fresh context's first request"
        : "In the latest model request";
  return <ContextPartDialog part={part} content={content} loading={query.isPending} error={query.error} status={status} onClose={onClose} />;
}

/** One part's text or tool definitions, as a new conversation would start with it. */
function PreviewPartDialog({ target, part, onClose }: { target: ContextPreviewQuery; part: Part; onClose: () => void }) {
  const account = useAccount();
  const query = account.api.getContextPreviewPart.useQuery({
    queryKey: account.key(["getContextPreviewPart", target.projectId ?? null, target.branchName ?? null, part.id]),
    queryData: { params: { partId: part.id! }, query: target },
    staleTime: 30_000,
  });
  const content = query.data?.status === 200 ? query.data.payload : null;
  const status = part.id !== null && isMcpServerContextEntry(part.id) ? "Reached by the new chat's MCP tools, not sent in its requests" : "In the new chat's first request";
  return <ContextPartDialog part={part} content={content} loading={query.isPending} error={query.error} status={status} onClose={onClose} />;
}

/**
 * One part to read: a section's text as Markdown (Preview) or as the agent receives it (Source), one choice for every
 * part (context-part-text.tsx), or a tool group's definitions. Switching keeps the reader as far down the text.
 */
function ContextPartDialog({ part, content, loading, error, status, onClose }: { part: Part; content: ContextPart | null; loading: boolean; error: unknown; status: string; onClose: () => void }) {
  const copyText = content ? [content.text ?? "", ...(content.tools ?? []).map((tool) => JSON.stringify(tool, null, 2))].filter(Boolean).join("\n\n") : "";
  const view = useContextTextView();
  const text = content?.text || null;
  // Like the file viewer's, a text too long to render without holding up the page shows as its source.
  const tooLong = text !== null && isMarkdownTooLargeForPreview(text);
  const preview = view === "preview" && !tooLong;
  const body = useRef<HTMLDivElement>(null);
  /** How far down the text the reader is, from 0 to 1: the other view opens as far down. */
  const depth = useRef(0);
  useLayoutEffect(() => {
    const element = body.current;
    if (element) element.scrollTop = depth.current * Math.max(0, element.scrollHeight - element.clientHeight);
  }, [preview]);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[min(48rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="flex-row items-center gap-3 border-b px-5 py-3.5 pr-14 text-left">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <DialogTitle className="flex min-w-0 items-center gap-2 text-base">
              <ScrollText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{part.label}</span>
            </DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-x-2 text-xs">
              {part.tokens !== null ? (
                <>
                  <span className="font-mono tabular-nums">≈{tokenText(part.tokens)} tokens</span>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
              <span>{status}</span>
              {part.detail ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate font-mono">{part.detail}</span>
                </>
              ) : null}
            </DialogDescription>
          </div>
          {text !== null ? (
            <FileViewModeSwitch mode={view} isMarkdown previewDisabled={tooLong} onChange={setContextTextView} compactLabelsClass="max-sm:sr-only" buttonClassName="max-sm:h-8" />
          ) : null}
        </DialogHeader>
        <div
          ref={body}
          className="min-h-0 flex-1 overflow-y-auto px-5 py-4"
          onScroll={(event) => {
            const element = event.currentTarget;
            const room = element.scrollHeight - element.clientHeight;
            depth.current = room > 0 ? element.scrollTop / room : 0;
          }}
        >
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </p>
          ) : !content ? (
            <p className="text-sm text-destructive">{apiErrorMessage(error, "This part could not be read.")}</p>
          ) : (
            <div className="space-y-4">
              {content.note ? <p className="text-sm text-muted-foreground italic">{content.note}</p> : null}
              {tooLong ? (
                <p role="status" className="text-xs text-muted-foreground">
                  This text is too long to render as Markdown, so it shows as its source.
                </p>
              ) : null}
              {text === null ? null : preview ? (
                <ContextTextPreview key={text} partId={content.id} text={text} />
              ) : (
                <pre className={cn("font-mono text-xs leading-5 break-words whitespace-pre-wrap text-foreground/90", endlessWordClass(text))}>{text}</pre>
              )}
              {content.tools?.length ? (
                <ul className="space-y-2">
                  {content.tools.map((tool) => (
                    <li key={tool.name} className="rounded-lg border border-border/70 px-3 py-2">
                      <div className="flex items-baseline justify-between gap-3">
                        <code className="text-xs font-semibold">{tool.name}</code>
                        <span className="shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">
                          ≈{formatTokenCount(estimateTokensOf(JSON.stringify(tool).length, "tools"))}
                        </span>
                      </div>
                      {tool.description ? <p className="mt-1 text-xs leading-5 whitespace-pre-wrap text-muted-foreground">{tool.description}</p> : null}
                      {tool.inputSchema !== undefined ? (
                        <details className="mt-1.5">
                          <summary className="cursor-pointer text-[11px] text-muted-foreground select-none hover:text-foreground">Input schema</summary>
                          <pre className="mt-1 overflow-x-auto rounded-md bg-muted/50 p-2 font-mono text-[11px] leading-4">{JSON.stringify(tool.inputSchema, null, 2)}</pre>
                        </details>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )}
        </div>
        {copyText ? (
          <div className="flex justify-end border-t px-5 py-2.5">
            <CopyButton text={copyText} label="Copy" variant="outline" size="sm" className="h-7 text-xs" />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
