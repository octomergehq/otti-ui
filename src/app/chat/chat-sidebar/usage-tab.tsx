/**
 * Usage: the context window (the composer meter's panel, kept open, with Compact now…) over the session's cost with
 * its sub-agents. It gathers what was a hover popover on the composer's meter, the chat menu's
 * Usage & cost…, which leaves the menu on a large desktop, and its Compact context…, which the menu keeps as well.
 *
 * - **Context**: the popover's summary itself (`SessionContextSection`, context-panel.tsx): the latest request's size
 *   over the window, the bar and one row per group, largest first, whose parts fold open to read; Compact now…, the
 *   menu's Compact context… (compact-context.tsx), sits beside its heading. No growth per step: the app has no
 *   request's size but the latest.
 * - **Cost**: the usage dialog's summary (`SessionUsageTotals`, `SessionUsagePeople`, `SessionUsageModels`): the total,
 *   this chat against its sub-agents, the token numbers, in a team's own chat what each member paid, and the cost by
 *   model. Details opens today's dialog with the tree of sub-agents.
 *
 * A teammate (`team`) reads both through the team: the context without Compact now…, which is its owner's, and the
 * cost priced with the teammate's own model cost parameters.
 */
import { useContext, useId, useRef, useState } from "react";
import { useNavigate } from "@richie-router/react";
import { AlertCircle, ArrowUpRight, FoldVertical, Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { useArchivedBranch } from "@/app/archive/use-archive";
import { CompactContextDialog, useAgentKeepsContext, useCompactingNow } from "@/app/components/compact-context";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useReaderSessionInfo } from "@/app/teams/shared-session-info";
import { useReaderSessionNavigation } from "@/app/teams/reader-navigation";
import { formatUsd } from "@/app/usage/format";
import { ModelCostParametersDialog } from "@/app/usage/ModelCostParametersDialog";
import { SessionUsageDialog, SessionUsageModels, SessionUsagePeople, SessionUsageTotals, usageAllUnpriced, usagePriceNote, useSessionUsageQuery } from "@/app/usage/SessionUsageDialog";
import { formatTokenCount } from "../../../../shared/context-sections";
import { DEFAULT_CONTEXT_WINDOW } from "../../../../shared/model-catalog";
import { chatSessionQueryOptions } from "../chat-session-registry";
import { SessionContextSection, SessionContextMeterContext } from "../context-panel";
import { navigateToChatSession } from "../session-navigation";
import { ChatSidebarBody, ChatSidebarHead } from "./chat-sidebar-head";
import type { UsageBadge } from "./types";

export type UsageTabProps = {
  sessionId: string;
  displayName: string;
  /** A teammate reads the session through `team`: read-only. Null or absent for the owner. */
  team?: string | null;
};

/** How often a teammate's cost is read again while nothing works, besides each new model step the shared chat shows. */
const TEAM_COST_REFRESH_MS = 60_000;

export function UsageTab({ sessionId, displayName, team = null }: UsageTabProps) {
  const navigate = useNavigate();
  const owner = !team;
  const meter = useContext(SessionContextMeterContext);
  const context = meter?.sessionId === sessionId ? meter : null;
  // Live, as the dialog: read again with each new step the chat shows, and while the session or a sub-agent works.
  const usage = useSessionUsageQuery(sessionId, { team, staleTime: 15_000, live: true, refetchInterval: owner ? false : TEAM_COST_REFRESH_MS });
  const data = usage.data;
  // A teammate's details name whose session it is, as the header's do.
  const info = useReaderSessionInfo(team ?? "", sessionId, !!team).info;
  const openReaderSession = useReaderSessionNavigation();
  const [details, setDetails] = useState(false);
  const [prices, setPrices] = useState<{ open: boolean; initialSearch: string }>({ open: false, initialSearch: "" });
  const detailsButton = useRef<HTMLButtonElement>(null);
  const navigating = useRef(false);
  const costHeading = useId();
  const cost = data && data.total.steps > 0 ? (usageAllUnpriced(data) ? "Unpriced" : formatUsd(data.total.costUsd)) : null;
  const inputTokens = context?.tokenUsage?.inputTokens ?? 0;
  // An estimate (no response has measured the context's request yet) says so, as the composer's meter does.
  const approximate = context?.tokenUsage?.estimated === true;
  const note = data ? usagePriceNote(data) : null;

  return (
    <>
      <ChatSidebarHead
        title="Usage"
        meta={
          cost || inputTokens ? (
            <>
              {cost ? <span>{cost}</span> : null}
              {cost && inputTokens ? <span aria-hidden="true">·</span> : null}
              {inputTokens ? <span>{approximate ? "≈" : ""}{formatTokenCount(inputTokens)} context</span> : null}
            </>
          ) : null
        }
        actions={
          <Button
            ref={detailsButton}
            variant="ghost"
            size="sm"
            className="h-8 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => {
              navigating.current = false;
              setDetails(true);
            }}
            title="Usage & cost: the chat and its sub-agents, each with its model, tokens and cost"
          >
            Details
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Button>
        }
      />
      <ChatSidebarBody>
        <SessionContextSection sessionId={sessionId} team={team} action={owner ? <CompactNow sessionId={sessionId} displayName={displayName} /> : undefined} />
        <section aria-labelledby={costHeading} className={context ? "flex flex-col gap-3 border-t border-border px-3.5 pt-3 pb-4" : "flex flex-col gap-3 px-3.5 pt-3 pb-4"}>
          <div className="flex items-baseline justify-between gap-3">
            <h3 id={costHeading} className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
              Cost
            </h3>
            {note && data && data.total.steps > 0 ? <p className="text-[11.5px] text-muted-foreground">{note}</p> : null}
          </div>
          {usage.isLoading && !data ? (
            <p className="flex items-center gap-2 py-2 text-xs text-muted-foreground" role="status">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              Calculating the chat's and its sub-agents' usage…
            </p>
          ) : usage.isError && !data ? (
            <div className="flex items-start gap-2 text-xs text-muted-foreground" role="alert">
              <AlertCircle className="mt-px size-3.5 shrink-0 text-destructive" aria-hidden="true" />
              <p className="min-w-0 flex-1">
                {apiErrorMessage(usage.error, "Could not load the chat's usage.")}{" "}
                <button type="button" className="cursor-pointer underline" onClick={() => void usage.refetch()}>
                  Retry
                </button>
              </p>
            </div>
          ) : data && data.total.steps > 0 ? (
            <>
              <SessionUsageTotals data={data} layout="panel" />
              <SessionUsagePeople data={data} layout="panel" />
              <SessionUsageModels data={data} team={team} layout="panel" onSetPrice={(modelId) => setPrices({ open: true, initialSearch: modelId })} />
            </>
          ) : data ? (
            <p className="text-xs text-muted-foreground">No model usage yet: the cost shows after the agent's first model request.</p>
          ) : null}
        </section>
      </ChatSidebarBody>
      {details ? (
        <SessionUsageDialog
          // The tab shows the context already.
          context={false}
          key={`${team ?? ""}:${sessionId}`}
          sessionId={sessionId}
          team={team ?? undefined}
          displayName={displayName}
          ownerName={info && !info.sourceSessionPath ? info.session.owner.name : null}
          onNavigateToSession={owner ? (target, targetSessionId) => {
            navigating.current = true;
            navigateToChatSession(navigate, target, targetSessionId);
          } : undefined}
          onNavigateToTeamSession={team ? (targetTeam, targetSessionId) => {
            navigating.current = true;
            openReaderSession(targetTeam, targetSessionId);
          } : undefined}
          onClose={() => setDetails(false)}
          returnFocus={() => {
            if (!navigating.current) detailsButton.current?.focus();
          }}
        />
      ) : null}
      {owner ? (
        <ModelCostParametersDialog open={prices.open} onOpenChange={(open) => setPrices((current) => ({ ...current, open }))} initialSearch={prices.initialSearch} />
      ) : null}
    </>
  );
}

/**
 * Compact now…: the chat menu's Compact context… (compact-context.tsx) under the context it shrinks. Like the menu's
 * item, it isn't there for a conversation that takes no input (its branch or itself archived) or goes on with an agent of Your
 * agents, and waits while the session compacts.
 */
function CompactNow({ sessionId, displayName }: { sessionId: string; displayName: string }) {
  const [open, setOpen] = useState(false);
  const sessionQuery = api.getChatSession.useQuery(chatSessionQueryOptions(sessionId));
  const session = sessionQuery.data?.status === 200 ? sessionQuery.data.payload : null;
  const project = session?.target.type === "project" ? session.target : null;
  const archivedBranch = useArchivedBranch(project?.projectId, project?.branchName);
  const compacting = useCompactingNow(sessionId);
  const itsOwn = useAgentKeepsContext(sessionId);
  if (!session || archivedBranch || session.archive || itsOwn) return null;
  return (
    <>
      <Button
        variant="outline"
        size="xs"
        disabled={compacting}
        onClick={() => setOpen(true)}
        title={compacting ? "The chat is compacting its context now." : "Summarize the conversation and continue in a fresh context"}
      >
        {compacting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <FoldVertical aria-hidden="true" />}
        Compact now…
      </Button>
      {open ? <CompactContextDialog sessionId={sessionId} displayName={displayName} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/**
 * What Usage's place in the strip says: the context window's fill, in whole percent, as the composer's meter measures
 * it (the latest measured request's input tokens over its context window); null before a request measured it, and
 * outside the conversation's chat, which provides what the meter reads.
 */
export function useUsageBadge({ sessionId }: { sessionId: string }): UsageBadge {
  const meter = useContext(SessionContextMeterContext);
  const usage = meter?.sessionId === sessionId ? meter.tokenUsage : undefined;
  if (!usage || !(usage.inputTokens > 0)) return null;
  // A request records its own window; before one does, the composer's selected model's, as the meter shows it.
  const window = usage.contextWindow ?? meter?.fallbackWindow ?? DEFAULT_CONTEXT_WINDOW;
  return { percent: Math.min(100, Math.round((usage.inputTokens / window) * 100)) };
}
