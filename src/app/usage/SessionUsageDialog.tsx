import { useEffect, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Link } from "@richie-router/react";
import {
  AlertCircle,
  Archive,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Loader2,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { SessionContextSection, useSessionMeter } from "@/app/chat/context-panel";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { MenuItem } from "@/app/sidebar/menu";
import { PersonAvatar, useViewerId } from "@/app/teams/team-ui";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { SessionTarget } from "../../../shared/session-target";
import type { SessionUsageResponse, SessionUsageTarget, SessionUsageTreeNode } from "../../../shared/token-usage";
import { formatInteger, formatPercent, formatTokens, formatUsd } from "./format";
import { ModelCostParametersDialog } from "./ModelCostParametersDialog";
import { isPublicReadTeam, PUBLIC_READ_TEAM } from "../../../shared/public-sessions";

function toSessionTarget(target: SessionUsageTarget): SessionTarget | null {
  if (!target || target.kind === "team" || target.kind === "public") return null;
  if (target.kind === "project") {
    return { type: "project", projectId: target.projectId, branchName: target.branchName };
  }
  return { type: "workspace", ownerUserId: target.ownerUserId, rootProfile: target.rootProfile };
}

/** How often a live usage view reads the usage again while the session or one of its sub-agents works: each of their
 * model steps adds to it. */
const LIVE_USAGE_REFRESH_MS = 5_000;

/** The session or one of its sub-agents still works (runs, is queued or waits to go on), so its usage still grows. A
 * sub-agent counts as the server counts it running (`runningSubagentCount`). */
function sessionUsageWorking(data: SessionUsageResponse | null): boolean {
  if (!data) return false;
  if (data.runningSubagentCount > 0) return true;
  const status = data.tree.find((node) => node.depth === 0)?.status;
  return status === "running" || status === "queued" || status === "waiting";
}

/**
 * A session's usage with its sub-agents at any depth: the owner's, or a teammate's through `team` (a published
 * conversation's, anyone's, for `PUBLIC_READ_TEAM`: its public twin). The menu item reads
 * it while the menu is open and the chat sidebar's Agents tab while it shows (`refetchInterval`, while sub-agents work
 * and add to it). The dialog and the Usage tab show it live (`live`): read again as soon as the chat shows a new step
 * of the session (its meter's, `useSessionMeter`), and every 5 s while the session or one of its sub-agents works,
 * whose steps the chat doesn't show (nor does a chat that isn't open); while nothing works, as `refetchInterval` says.
 */
export function useSessionUsageQuery(
  sessionId: string,
  {
    team,
    enabled = true,
    staleTime,
    refetchInterval,
    live = false,
  }: { team?: string | null; enabled?: boolean; staleTime: number; refetchInterval?: number | false; live?: boolean },
) {
  // From the usage read last: what works still adds to it.
  const interval = (usage: SessionUsageResponse | null) => (live && sessionUsageWorking(usage) ? LIVE_USAGE_REFRESH_MS : refetchInterval);
  const ownQuery = api.getSessionUsage.useQuery({
    queryKey: ["getSessionUsage", sessionId],
    queryData: { params: { sessionId } },
    enabled: enabled && !team,
    staleTime,
    refetchInterval: (query) => interval(query.state.data?.status === 200 ? query.state.data.payload : null),
  });
  const publicRead = isPublicReadTeam(team);
  const teamQuery = api.getTeamSessionUsage.useQuery({
    queryKey: ["getTeamSessionUsage", team ?? "", sessionId],
    queryData: { params: { team: team ?? "", sessionId } },
    enabled: enabled && !!team && !publicRead,
    staleTime,
    refetchInterval: (query) => interval(query.state.data?.status === 200 ? query.state.data.payload : null),
  });
  const publicQuery = api.getPublicSessionUsage.useQuery({
    queryKey: ["getTeamSessionUsage", team ?? "", sessionId],
    queryData: { params: { sessionId } },
    enabled: enabled && publicRead,
    staleTime,
    refetchInterval: (query) => interval(query.state.data?.status === 200 ? query.state.data.payload : null),
  });
  const active = publicRead ? publicQuery : team ? teamQuery : ownQuery;
  // Live: each step the chat shows adds to the usage, so it is read again when the chat's latest step changes. A read
  // already under way serves it (another live view of the same session, the Usage tab under its Details, asks too).
  const stepId = useSessionMeter(sessionId)?.stepId ?? null;
  const shownStep = useRef(stepId);
  const { refetch } = active;
  useEffect(() => {
    if (shownStep.current === stepId) return;
    shownStep.current = stepId;
    if (live && enabled) void refetch({ cancelRefetch: false });
  }, [enabled, live, refetch, stepId]);
  const data = active.data?.status === 200 ? active.data.payload : null;
  return {
    data,
    isLoading: active.isLoading,
    isError: active.isError,
    error: active.error,
    refetch: active.refetch,
  };
}

/** Every token was used by a model without a price: the summary counts tokens where it would count dollars. */
export function usageAllUnpriced(data: SessionUsageResponse): boolean {
  return data.total.steps > 0 && data.total.pricedTokens === 0 && data.total.unpricedTokens > 0;
}

/** What a price is: an estimate from API rates, or what direct API use cost (subscriptions count nothing). Null while
 * nothing is priced. */
export function usagePriceNote(data: SessionUsageResponse): string | null {
  if (usageAllUnpriced(data)) return null;
  return data.zeroSubscriptionCosts ? "Direct API only" : "API estimate";
}

/** One side of the split between the session itself and its sub-agents: what it amounts to (tokens where nothing is
 * priced), its share, and its weight in the bar. */
/** The session itself, beside its sub-agents: the chat's main agent, or the sub-agent whose usage this is. */
const selfName = (data: SessionUsageResponse) => (data.rootSessionId === data.sessionId ? "Main agent" : "This sub-agent");

type UsageSide = { amount: string; share: string; weight: number; shown: boolean };

function usageSplit(data: SessionUsageResponse): { self: UsageSide; subagents: UsageSide } {
  const allUnpriced = usageAllUnpriced(data);
  const { self, subagents } = data;
  return {
    self: {
      amount: allUnpriced ? formatTokens(self.processedTokens) : formatUsd(self.costUsd),
      share: formatPercent(allUnpriced ? self.shareTokens : self.shareCost),
      weight: Math.max(0.01, allUnpriced ? self.processedTokens : self.costUsd || self.processedTokens),
      shown: (allUnpriced ? self.processedTokens : self.costUsd) > 0 || subagents.processedTokens === 0,
    },
    subagents: {
      amount: allUnpriced ? formatTokens(subagents.processedTokens) : formatUsd(subagents.costUsd),
      share: formatPercent(allUnpriced ? subagents.shareTokens : subagents.shareCost),
      weight: Math.max(0.01, allUnpriced ? subagents.processedTokens : subagents.costUsd || subagents.processedTokens),
      shown: subagents.steps > 0,
    },
  };
}

/** The token numbers both layouts show; the dialog also shows every processed token, which the panel's hero says. */
function usageKpis(data: SessionUsageResponse) {
  const { total } = data;
  return {
    processed: formatTokens(total.processedTokens),
    cached: total.cacheHitRate === null && total.processedTokens > 0 ? "—" : formatTokens(total.cacheReadTokens),
    hit: total.cacheHitRate !== null ? `${formatPercent(total.cacheHitRate)} hit` : null,
    uncached: formatTokens(total.uncachedInputTokens),
    output: formatTokens(total.outputTokens),
    savings: formatUsd(total.cacheSavingsUsd),
  };
}

const steps = (count: number) => `${formatInteger(count)} ${count === 1 ? "step" : "steps"}`;

/** What the compactions' summary requests took of the total, which counts them among its steps; null without
 * any. Tokens where they have no price. */
export function usageCompactionNote(data: SessionUsageResponse): string | null {
  const { requests, processedTokens, costUsd, hasUnpriced } = data.total.compactions;
  if (!requests) return null;
  const amount = usageAllUnpriced(data) || (hasUnpriced && costUsd === 0) ? `${formatTokens(processedTokens)} tokens` : formatUsd(costUsd);
  return `Includes ${formatInteger(requests)} context compaction ${requests === 1 ? "request" : "requests"}: ${amount}`;
}

/**
 * The summary of a session's usage, in the usage dialog (`dialog`) and, kept open, in the chat
 * sidebar's Usage tab (`panel`): the total cost (or Unpriced), its tokens and steps, how it
 * splits between the session and its sub-agents, and the cached and uncached input, the output and what the cache
 * saved. Both read the same numbers (`usageSplit`, `usageKpis`); the panel, a column at most a few hundred pixels
 * wide, puts them in two columns and leaves the price note to its section's head (`usagePriceNote`).
 */
export function SessionUsageTotals({ data, layout }: { data: SessionUsageResponse; layout: "dialog" | "panel" }) {
  const allUnpriced = usageAllUnpriced(data);
  const split = usageSplit(data);
  const kpis = usageKpis(data);
  const compactions = usageCompactionNote(data);
  if (layout === "panel") {
    const subagentCount = `${data.subagentCount} ${data.subagentCount === 1 ? "sub-agent" : "sub-agents"}`;
    return (
      <>
        <div className="flex min-w-0 items-end gap-2.5">
          <div className={cn("shrink-0 text-[30px] font-semibold leading-8 tracking-[-0.03em] tabular-nums", allUnpriced && "text-amber-600 dark:text-amber-400")}>
            {allUnpriced ? "Unpriced" : formatUsd(data.total.costUsd)}
          </div>
          <p className="min-w-0 pb-0.5 text-[11.5px] leading-[15px] tabular-nums text-muted-foreground">
            {formatTokens(data.total.processedTokens)} tokens · {steps(data.total.steps)}
            <br />
            {data.subagentCount > 0 ? `this chat and ${subagentCount}` : "this chat"}
          </p>
        </div>
        {data.subagentCount > 0 ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex h-2 w-full gap-[2px]" role="img" aria-label={`This chat ${split.self.share}, its sub-agents ${split.subagents.share}`}>
              {split.self.shown ? (
                <div style={{ flex: split.self.weight }} className={cn("h-full bg-violet-500", split.subagents.shown ? "rounded-l-full rounded-r-[2px]" : "rounded-full")} />
              ) : null}
              {split.subagents.shown ? <div style={{ flex: split.subagents.weight }} className="h-full rounded-l-[2px] rounded-r-full bg-emerald-500" /> : null}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11.5px] tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-[2px] bg-violet-500" aria-hidden="true" />
                This chat <strong className="font-semibold">{split.self.amount}</strong>
                <span className="text-muted-foreground">{split.self.share}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-[2px] bg-emerald-500" aria-hidden="true" />
                Sub-agents <strong className="font-semibold">{split.subagents.amount}</strong>
                <span className="text-muted-foreground">{split.subagents.share}</span>
                {data.runningSubagentCount > 0 ? <span className="text-muted-foreground">· {data.runningSubagentCount} running</span> : null}
              </span>
            </div>
          </div>
        ) : null}
        <dl className="grid grid-cols-2 overflow-hidden rounded-lg border border-border bg-muted/25 [&>div:nth-child(n+3)]:border-t [&>div:nth-child(odd)]:border-r [&>div]:border-border">
          <div className="flex flex-col gap-px px-3 py-2">
            <dt className="text-[11px] text-muted-foreground">Cached input</dt>
            <dd className="flex flex-wrap items-baseline gap-x-1 text-sm font-semibold tabular-nums">
              {kpis.cached}
              {kpis.hit ? <span className="text-[11px] font-medium text-muted-foreground">{kpis.hit}</span> : null}
            </dd>
          </div>
          <div className="flex flex-col gap-px px-3 py-2">
            <dt className="text-[11px] text-muted-foreground">Uncached input</dt>
            <dd className="text-sm font-semibold tabular-nums">{kpis.uncached}</dd>
          </div>
          <div className="flex flex-col gap-px px-3 py-2">
            <dt className="text-[11px] text-muted-foreground">Output</dt>
            <dd className="text-sm font-semibold tabular-nums">{kpis.output}</dd>
          </div>
          <div className="flex flex-col gap-px px-3 py-2">
            <dt className="text-[11px] text-muted-foreground">Cache savings</dt>
            <dd className="text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{kpis.savings}</dd>
          </div>
        </dl>
        {compactions ? <p className="text-[11.5px] leading-4 tabular-nums text-muted-foreground">{compactions}</p> : null}
      </>
    );
  }
  return (
    <>
      {/* Hero Split: Total vs Parent/Sub-agent bar */}
      <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-[240px_minmax(0,1fr)] md:gap-7">
        <div>
          <div className={cn("text-4xl font-semibold leading-[1.05] tracking-[-0.03em] tabular-nums", allUnpriced && "text-amber-600 dark:text-amber-400")}>
            {allUnpriced ? "Unpriced" : formatUsd(data.total.costUsd)}
          </div>
          <div className="mt-1.5 text-xs tabular-nums text-muted-foreground">
            {formatTokens(data.total.processedTokens)} tokens · {formatInteger(data.total.steps)} {data.total.steps === 1 ? "step" : "steps"}
            {!allUnpriced ? (data.zeroSubscriptionCosts ? " · Direct API only" : " · API estimate") : ""}
          </div>
        </div>

        {data.subagentCount > 0 ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-[2px] bg-violet-500" />
                <span>{selfName(data)}</span>
                <strong className="font-semibold tabular-nums">{split.self.amount}</strong>
                <span className="tabular-nums text-muted-foreground">({split.self.share})</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-[2px] bg-emerald-500" />
                <span>
                  {data.subagentCount} {data.subagentCount === 1 ? "sub-agent" : "sub-agents"}
                </span>
                <strong className="font-semibold tabular-nums">{split.subagents.amount}</strong>
                <span className="tabular-nums text-muted-foreground">({split.subagents.share})</span>
              </span>
            </div>
            <div className="flex h-2.5 w-full gap-[2px]">
              {split.self.shown ? (
                <div
                  style={{
                    flex: split.self.weight,
                  }}
                  className={cn("h-full bg-violet-500", data.subagents.steps === 0 ? "rounded-full" : "rounded-l-full rounded-r-[2px]")}
                />
              ) : null}
              {split.subagents.shown ? (
                <div
                  style={{
                    flex: split.subagents.weight,
                  }}
                  className="h-full rounded-l-[2px] rounded-r-full bg-emerald-500"
                />
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] tabular-nums text-muted-foreground">
              <span>
                {formatTokens(data.self.processedTokens)} tokens · {formatInteger(data.self.steps)} {data.self.steps === 1 ? "step" : "steps"}
              </span>
              <span>
                {formatTokens(data.subagents.processedTokens)} tokens · {formatInteger(data.subagents.steps)}{" "}
                {data.subagents.steps === 1 ? "step" : "steps"}
                {data.runningSubagentCount > 0 ? ` (${data.runningSubagentCount} running)` : ""}
              </span>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-border/70 bg-muted/20 px-3.5 py-2.5 text-xs text-muted-foreground">
            {data.total.steps > 0 ? "No sub-agents." : "No completed model steps yet."}
          </div>
        )}
      </div>

      {/* 5-KPI Totals Strip */}
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-border/70 bg-muted/25 px-4 py-3 sm:grid-cols-5">
        <div>
          <div className="text-[11px] text-muted-foreground">Processed tokens</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-foreground">{kpis.processed}</div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">Cached input</div>
          <div className="mt-0.5 flex flex-wrap items-baseline gap-1">
            <span className="text-base font-semibold tabular-nums text-foreground">{kpis.cached}</span>
            {kpis.hit ? <span className="text-[11px] tabular-nums text-muted-foreground">{kpis.hit}</span> : null}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">Uncached input</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-foreground">{kpis.uncached}</div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">Output tokens</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-foreground">{kpis.output}</div>
        </div>
        <div className="col-span-2 border-t border-border/60 pt-2 sm:col-span-1 sm:border-t-0 sm:pt-0">
          <div className="text-[11px] text-muted-foreground">Cache savings</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{kpis.savings}</div>
        </div>
        {compactions ? <p className="col-span-2 border-t border-border/60 pt-2 text-xs tabular-nums text-muted-foreground sm:col-span-5">{compactions}</p> : null}
      </div>
    </>
  );
}

/**
 * What each member's own API key paid in a team's own chat, the most first, at the prices each of them set: the panel's
 * rows under its totals, and the dialog's under its numbers. Everyone else's chat is paid by its owner alone and has none.
 */
export function SessionUsagePeople({ data, layout }: { data: SessionUsageResponse; layout: "dialog" | "panel" }) {
  const viewerId = useViewerId();
  if (!data.byPerson?.length) return null;
  const rows = (
    <ul className={layout === "panel" ? "flex flex-col" : "divide-y divide-border rounded-lg border border-border"} aria-label="Cost by person">
      {data.byPerson.map(({ person, costUsd, processedTokens, steps: count, hasUnpriced }) => (
        <li key={person.id} className={cn("grid grid-cols-[1rem_minmax(0,1fr)_auto_auto] items-center gap-2 text-xs", layout === "panel" ? "min-h-7" : "min-h-10 px-3")}>
          <PersonAvatar person={person} className="size-4 text-[9px]" />
          <span className="min-w-0 truncate" title={`@${person.handle}`}>
            {person.id === viewerId ? "You" : person.name}
          </span>
          <span className="text-[11px] tabular-nums text-muted-foreground" title={`${formatTokens(processedTokens)} tokens · ${steps(count)}`}>
            {formatTokens(processedTokens)}
          </span>
          <span className="flex min-w-11 justify-end font-semibold tabular-nums">{hasUnpriced && costUsd === 0 ? "Unpriced" : formatUsd(costUsd)}</span>
        </li>
      ))}
    </ul>
  );
  if (layout === "panel") return rows;
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold text-muted-foreground">Cost by person</h3>
      {rows}
    </div>
  );
}

/**
 * The models the session and its sub-agents used, each with its tokens and cost: the dialog's strip of cards under
 * its tree, and the panel's rows under its totals. A model without a price offers its owner Set price (`onSetPrice`,
 * the model cost parameters); a teammate (`team`) reads Unpriced, and so does a member in a team's own chat whose own
 * use of it all has a price, since each member's is priced as they set it.
 */
export function SessionUsageModels({
  data,
  team,
  layout,
  onSetPrice,
}: {
  data: SessionUsageResponse;
  team?: string | null;
  layout: "dialog" | "panel";
  onSetPrice: (modelId: string) => void;
}) {
  const viewerId = useViewerId();
  if (data.byModel.length === 0) return null;
  const sets = !team && (!data.byPerson || data.byPerson.some(({ person, hasUnpriced }) => person.id === viewerId && hasUnpriced));
  const price = (m: SessionUsageResponse["byModel"][number], className: string) =>
    m.hasUnpriced && m.rate === null ? (
      !sets ? (
        <span className="shrink-0 rounded border border-amber-500/35 bg-amber-500/12 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">Unpriced</span>
      ) : (
        <button
          type="button"
          onClick={() => onSetPrice(m.modelId)}
          aria-label={layout === "panel" ? `Set price: ${m.displayName}` : undefined}
          className="shrink-0 cursor-pointer rounded border border-amber-500/35 bg-amber-500/12 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
        >
          Set price
        </button>
      )
    ) : (
      <span className={className}>{formatUsd(m.costUsd)}</span>
    );
  if (layout === "panel")
    return (
      <ul className="flex flex-col" aria-label="Cost by model">
        {data.byModel.map((m) => (
          <li key={m.modelId} className="grid min-h-7 grid-cols-[1rem_minmax(0,1fr)_auto_auto] items-center gap-2 text-xs">
            <ModelMakerMark maker={m.maker} reserve className="size-3.5" />
            <span className="min-w-0 truncate" title={m.displayName}>
              {m.displayName}
            </span>
            <span className="text-[11px] tabular-nums text-muted-foreground" title={`${formatTokens(m.processedTokens)} tokens · ${steps(m.steps)}`}>
              {formatTokens(m.processedTokens)}
            </span>
            <span className="flex min-w-11 justify-end">{price(m, "font-semibold tabular-nums")}</span>
          </li>
        ))}
      </ul>
    );
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold text-muted-foreground">Models used in this tree</h3>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {data.byModel.map((m) => (
          <div key={m.modelId} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <ModelMakerMark maker={m.maker} reserve className="size-4 shrink-0" />
              <div className="min-w-0">
                <div className="truncate text-xs font-medium text-foreground" title={m.displayName}>{m.displayName}</div>
                <div className="text-[11px] tabular-nums text-muted-foreground">
                  {formatTokens(m.processedTokens)} · {formatInteger(m.steps)} {m.steps === 1 ? "step" : "steps"}
                </div>
              </div>
            </div>
            {price(m, "shrink-0 text-xs font-semibold tabular-nums text-foreground")}
          </div>
        ))}
      </div>
    </div>
  );
}

function StatusGlyph({ status, steps }: { status: SessionUsageTreeNode["status"]; steps: number }) {
  switch (status) {
    case "running":
    case "queued":
      return <Loader2 className="size-3.5 shrink-0 animate-spin text-sky-500" aria-label={status} />;
    case "waiting":
      return <Clock className="size-3.5 shrink-0 text-amber-500" aria-label="Waiting" />;
    case "blocked":
      return <AlertCircle className="size-3.5 shrink-0 text-destructive" aria-label="Blocked" />;
    case "deleted":
      return <Archive className="size-3.5 shrink-0 text-muted-foreground/70" aria-label="Deleted" />;
    default:
      return <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" aria-label={steps > 0 ? "Done" : "Idle"} />;
  }
}

/**
 * Lazy-loaded kebab menu item inside `ChatActionsMenu` and `SharedChatMenu`:
 * fetches the session + sub-agent tree rollup only when the menu is open,
 * showing inline cost and token/sub-agent hint right in the menu.
 */
export function SessionUsageMenuItem({
  sessionId,
  team,
  open,
  onSelect,
}: {
  sessionId: string;
  team?: string;
  open: boolean;
  onSelect: () => void;
}) {
  const query = useSessionUsageQuery(sessionId, { team, enabled: open, staleTime: 15_000 });

  const data = query.data;
  const costPill = (() => {
    if (query.isLoading && !data) {
      return <span className="inline-block h-4 w-10 animate-pulse rounded bg-muted" aria-hidden="true" />;
    }
    if (!data || data.total.steps === 0) return null;
    if (data.total.pricedTokens === 0 && data.total.unpricedTokens > 0) {
      return (
        <span className="rounded border border-amber-500/35 bg-amber-500/12 px-1.5 py-0.5 font-mono text-[11px] font-medium text-amber-700 dark:text-amber-300">
          Unpriced
        </span>
      );
    }
    return (
      <span className="rounded border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[11.5px] font-semibold tabular-nums text-foreground">
        {formatUsd(data.total.costUsd)}
      </span>
    );
  })();

  const hint = (() => {
    if (query.isLoading && !data) return "Calculating usage…";
    if (!data) return undefined;
    if (data.total.steps === 0) return "No model usage yet";
    const tokText = `${formatTokens(data.total.processedTokens)} tokens`;
    if (data.subagentCount > 0) {
      return `${tokText} · incl. ${data.subagentCount} sub-agent${data.subagentCount === 1 ? "" : "s"}`;
    }
    return `${tokText} · ${formatInteger(data.total.steps)} step${data.total.steps === 1 ? "" : "s"}`;
  })();

  return (
    <MenuItem icon={<BarChart3 />} hint={hint} onSelect={onSelect}>
      <span className="flex items-center justify-between gap-2">
        <span className="font-medium">Usage &amp; cost…</span>
        {costPill}
      </span>
    </MenuItem>
  );
}

/**
 * Full per-session + nested sub-agents cost breakdown modal.
 * Works for both the owner's own chats and shared sessions read through a team.
 * Its numbers are live while the session and its sub-agents work (`useSessionUsageQuery`'s
 * `live`). Opened from its chat's menu where the chat's sidebar isn't, it starts with what
 * the sidebar's Usage tab shows there too: the context of the latest request, with
 * its parts to read (`context`; the Usage tab's Details leaves it out, the tab has
 * it already, and so does a session whose chat isn't open).
 */
export function SessionUsageDialog({
  sessionId,
  team,
  displayName,
  ownerName,
  context = true,
  onNavigateToSession,
  onNavigateToTeamSession,
  onClose,
  returnFocus,
}: {
  sessionId: string;
  team?: string;
  /** The session's name as the page that opens the dialog shows it, also before its first message named it: the
   * dialog's title and the session's own row. */
  displayName: string;
  ownerName?: string | null;
  context?: boolean;
  onNavigateToSession?: (target: SessionTarget, targetSessionId: string) => void;
  onNavigateToTeamSession?: (team: string, targetSessionId: string) => void;
  onClose: () => void;
  returnFocus?: () => void;
}) {
  const [priceModal, setPriceModal] = useState<{ open: boolean; initialSearch: string }>({
    open: false,
    initialSearch: "",
  });

  const query = useSessionUsageQuery(sessionId, { team, staleTime: 10_000, live: true });

  const data = query.data;

  const canNavigateTo = (target: SessionUsageTarget): boolean => {
    if (!target) return false;
    if (target.kind === "team" || target.kind === "public") return Boolean(onNavigateToTeamSession);
    return Boolean(onNavigateToSession);
  };

  const navigateTo = (target: NonNullable<SessionUsageTarget>, targetSessionId: string) => {
    if (target.kind === "team") {
      onNavigateToTeamSession?.(target.team, targetSessionId);
      return;
    }
    // A published conversation's session opens on its public page, as its reader's team (`PUBLIC_READ_TEAM`).
    if (target.kind === "public") {
      onNavigateToTeamSession?.(PUBLIC_READ_TEAM, targetSessionId);
      return;
    }
    const sessionTarget = toSessionTarget(target);
    if (sessionTarget) onNavigateToSession?.(sessionTarget, targetSessionId);
  };

  return (
    <>
      <Dialog open onOpenChange={(next) => !next && onClose()}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content
            onCloseAutoFocus={(event) => {
              if (returnFocus) {
                event.preventDefault();
                returnFocus();
              }
            }}
            className="fixed left-1/2 top-1/2 z-50 flex max-h-[min(90dvh,54rem)] w-[calc(100%-1.5rem)] max-w-[820px] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border bg-background text-foreground shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
          >
            {/* Header */}
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-5 py-4 md:px-6">
              <div className="min-w-0 space-y-1">
                <DialogPrimitive.Title className="flex items-center gap-2 text-base font-semibold tracking-tight md:text-[17px]">
                  <BarChart3 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">{displayName}</span>
                </DialogPrimitive.Title>
                <DialogPrimitive.Description className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                  <span>Usage &amp; cost</span>
                  {data?.projectSlug ? (
                    <>
                      <span>·</span>
                      <span>
                        {data.projectSlug}
                        {data.branchName ? (
                          <>
                            {" / "}
                            <code className="font-mono text-[11px]">{data.branchName}</code>
                          </>
                        ) : null}
                      </span>
                    </>
                  ) : data ? (
                    <>
                      <span>·</span>
                      <span>No project</span>
                    </>
                  ) : null}
                  {ownerName ? (
                    <>
                      <span>·</span>
                      <span>{ownerName}</span>
                    </>
                  ) : null}
                </DialogPrimitive.Description>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {!team ? (
                  <Button asChild variant="outline" size="sm" className="h-8 gap-1 text-xs">
                    <Link to={APP_ROUTE_PATHS.usage} onClick={onClose}>
                      <span>Open Usage</span>
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                ) : null}
                <DialogPrimitive.Close
                  className="flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  aria-label="Close"
                >
                  <X className="size-4" />
                </DialogPrimitive.Close>
              </div>
            </div>

            {/* Body */}
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5 md:px-6">
              {query.isLoading && !data ? (
                <div className="flex items-center justify-center py-14 text-sm text-muted-foreground">
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  Calculating the chat's and its sub-agents' usage…
                </div>
              ) : query.isError && !data ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-sm text-muted-foreground">
                  <AlertCircle className="size-5 text-destructive" aria-hidden="true" />
                  <p>{apiErrorMessage(query.error, "Could not load the chat's usage.")}</p>
                  <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>
                    Retry
                  </Button>
                </div>
              ) : data ? (
                <>
                  {/* Viewing a sub-agent: a link to the chat it works for */}
                  {data.rootSessionId !== data.sessionId && data.rootSessionName && data.rootSessionTarget && canNavigateTo(data.rootSessionTarget) ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                      <span className="truncate">
                        This is a sub-agent of <strong className="font-medium text-foreground">{data.rootSessionName}</strong>.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigateTo(data.rootSessionTarget!, data.rootSessionId);
                          onClose();
                        }}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 font-medium text-primary hover:underline"
                      >
                        Open main chat
                        <ArrowUpRight className="size-3" aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}

                  {context ? <SessionContextSection sessionId={sessionId} team={team ?? null} className="rounded-lg border border-border" /> : null}

                  <SessionUsageTotals data={data} layout="dialog" />

                  {/* The main agent (or the sub-agent shown) and its sub-agents, as a tree */}
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-[13px] font-semibold tracking-tight text-foreground">Agents</h3>
                      {data.subagentCount > 0 ? (
                        <span className="text-[11.5px] text-muted-foreground">Click any sub-agent to open its chat</span>
                      ) : null}
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-border">
                      <table className="w-full min-w-[540px] table-fixed border-collapse text-xs sm:min-w-0">
                        <thead>
                          <tr className="border-b border-border bg-muted/35 text-[11px] font-medium text-muted-foreground">
                            <th className="px-3 py-2 text-left">Agent</th>
                            <th className="w-[27%] px-2 py-2 text-left">Model</th>
                            <th className="w-[50px] whitespace-nowrap px-2 py-2 text-right">Steps</th>
                            <th className="hidden w-[58px] whitespace-nowrap px-2 py-2 text-right sm:table-cell">Cache</th>
                            <th className="w-[68px] whitespace-nowrap px-2 py-2 text-right">Tokens</th>
                            <th className="w-[78px] whitespace-nowrap px-3 py-2 text-right">Est. cost</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {data.tree.map((node) => {
                            const isSelf = node.depth === 0;
                            const navTarget = !isSelf ? node.target : null;
                            const clickable = !!navTarget && canNavigateTo(navTarget) && node.status !== "deleted";
                            const treePrefix =
                              node.depth > 0
                                ? `${node.ancestorHasMore.map((more) => (more ? "│ " : "  ")).join("")}${node.isLastChild ? "└─" : "├─"}`
                                : "";
                            return (
                              <tr
                                key={node.sessionId}
                                onClick={
                                  clickable && navTarget
                                    ? () => {
                                        navigateTo(navTarget, node.sessionId);
                                        onClose();
                                      }
                                    : undefined
                                }
                                className={cn(
                                  isSelf ? "bg-muted/35" : "bg-background",
                                  clickable && "cursor-pointer transition-colors hover:bg-muted/45",
                                )}
                              >
                                <td className="min-w-0 px-3 py-2.5 text-left">
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    {treePrefix ? (
                                      <span className="shrink-0 whitespace-pre font-mono text-xs text-muted-foreground/50 select-none">
                                        {treePrefix}
                                      </span>
                                    ) : null}
                                    <StatusGlyph status={node.status} steps={node.steps} />
                                    <span className={cn("min-w-0 truncate", isSelf ? "font-semibold text-foreground" : "text-foreground")}>
                                      {isSelf ? displayName : node.name}
                                    </span>
                                    {isSelf ? (
                                      <span className="shrink-0 rounded-full border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                        {selfName(data)}
                                      </span>
                                    ) : node.status === "running" || node.status === "queued" ? (
                                      <span className="shrink-0 rounded-full border border-sky-500/35 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-600 dark:text-sky-400">
                                        Running
                                      </span>
                                    ) : null}
                                  </div>
                                </td>
                                <td className="min-w-0 px-2 py-2.5 text-left">
                                  {node.primaryModel ? (
                                    <div className="flex min-w-0 items-center gap-1.5">
                                      <ModelMakerMark maker={node.primaryModel.maker} className="size-3.5 shrink-0" />
                                      <span className="min-w-0 truncate text-foreground" title={node.primaryModel.displayName}>{node.primaryModel.displayName}</span>
                                      {node.primaryModel.effort ? (
                                        <span className="shrink-0 rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-muted-foreground">
                                          {node.primaryModel.effort}
                                        </span>
                                      ) : null}
                                      {node.modelCount > 1 ? (
                                        <span className="shrink-0 text-[10.5px] text-muted-foreground">+{node.modelCount - 1}</span>
                                      ) : null}
                                    </div>
                                  ) : (
                                    <span className="text-muted-foreground">—</span>
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums text-muted-foreground">{formatInteger(node.steps)}</td>
                                <td className="hidden whitespace-nowrap px-2 py-2.5 text-right tabular-nums text-muted-foreground sm:table-cell">
                                  {formatPercent(node.cacheHitRate)}
                                </td>
                                <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums text-muted-foreground">
                                  {formatTokens(node.processedTokens)}
                                </td>
                                <td className={cn("whitespace-nowrap px-3 py-2.5 text-right tabular-nums", isSelf ? "font-semibold text-foreground" : "font-medium text-foreground")}>
                                  {node.steps === 0
                                    ? "—"
                                    : node.hasUnpriced && node.costUsd === 0
                                      ? "Unpriced"
                                      : formatUsd(node.costUsd)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <SessionUsagePeople data={data} layout="dialog" />
                  <SessionUsageModels data={data} team={team} layout="dialog" onSetPrice={(modelId) => setPriceModal({ open: true, initialSearch: modelId })} />
                </>
              ) : null}
            </div>

            {/* Footer */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/20 px-5 py-3.5 md:px-6">
              <span className="text-xs text-muted-foreground">
                {data?.byPerson ? "Each person's share is at the model prices they set." : "Rates recalculate dynamically from your model cost parameters."}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => setPriceModal({ open: true, initialSearch: "" })}
                >
                  <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                  Edit model prices
                </Button>
                <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={onClose}>
                  Close
                </Button>
              </div>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </Dialog>

      <ModelCostParametersDialog
        open={priceModal.open}
        onOpenChange={(next) => setPriceModal((prev) => ({ ...prev, open: next }))}
        initialSearch={priceModal.initialSearch}
      />
    </>
  );
}
