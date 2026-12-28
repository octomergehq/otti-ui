/**
 * Agents: every sub-agent of the chat at any depth, each under the one that started it, with
 * its status, where it works (its branch, its worker), how long it has run, its model, its cost, and what it does now:
 * the current task of the plan it shows while it works, what it asks while it waits for the person (with Answer, which
 * opens its chat), or when it finished. Its head counts them by what they do; its foot sums their cost. Where the
 * sidebar isn't, the same list shows in a dialog (`AgentsDialog`, the whole screen on a phone): Sub-agents (n) in the
 * chat's menu opens it, and so does Show details… in the header's sub-agents dropdown (header-subagents.tsx), which
 * lists them by name.
 *
 * Where it reads them: the sub-agents from the lists the header reads (`useChatSubagents`); their cost and model from
 * the session's usage tree (`getSessionUsage`, read again every 30 s while one works); their worker from the sessions
 * the CLI lists as recent and from the commands they run; and a working one's plan from what its chat shows
 * (`getSessionPlan`, which the change feed reads again when the workspace moves), only while it works. A teammate
 * (`team`) reads what the team reads, with the workers and the commands, without Answer.
 */
import { useCallback, useMemo, useRef, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import { Bot, CircleCheck, CornerLeftUp, ListTree, Loader2, MessageCircleQuestion, SquareTerminal } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { navigateToChatSession } from "@/app/chat/session-navigation";
import { PANEL_HEAD_BUTTON } from "@/app/chat/panel-head";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { SessionStatusIcon } from "@/app/components/SessionExecutionIndicator";
import { SessionLink } from "@/app/components/subagent-list";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { sessionFamilyHref } from "@/app/sessions/table-link";
import { BranchName } from "@/app/sidebar/BranchName";
import { AppLink, relativeTime, shortRelativeTime } from "@/app/teams/team-ui";
import { formatTokens, formatUsd } from "@/app/usage/format";
import { usageAllUnpriced, useSessionUsageQuery } from "@/app/usage/SessionUsageDialog";
import { MODEL_EFFORT_LABELS, isModelEffort } from "@ricsam/r5d-api/model-efforts";
import { validatePlan } from "../../../../shared/plan-parser";
import { sessionExecutionOf, sessionStatusIndicator } from "../../../../shared/session-execution";
import type { SessionTarget } from "../../../../shared/session-target";
import type { SessionUsageTreeNode } from "../../../../shared/token-usage";
import { planTaskPlainText } from "../plan-task-text";
import { isStaleRun, staleRunsText } from "../stale-run";
import { ChatSidebarBody, ChatSidebarHead } from "./chat-sidebar-head";
import { SidebarTabDialog } from "./tab-dialog";
import { useChatProcessRuns, type ProcessRun } from "./commands/process-runs";
import { useNow } from "./commands/time";
import { subagentPhase, useChatAgentsBadge, useChatSubagents, type ChatSubagent } from "./tabs/use-chat-subagents";
import type { AgentsBadge } from "./types";
import { isPublicReadTeam } from "../../../../shared/public-sessions";
import { useReaderSessionNavigation } from "@/app/teams/reader-navigation";

export type AgentsTabProps = {
  sessionId: string;
  /** A teammate reads the session through `team`: read-only. Null or absent for the owner. */
  team?: string | null;
  /** Opens a sub-agent's chat (or the chat that started this one), with where the owner's is (null for a teammate's,
   * whose page is in the team): Latest's preview opens it its own way. Absent: the app navigates to it by itself. */
  onNavigate?: (sessionId: string, target: SessionTarget | null) => void;
  /** It opened a chat or the session table, which take the page: a dialog showing it closes. */
  onOpened?: () => void;
};

/** How often the costs are read again while a sub-agent works: they grow with every step. */
const COST_REFRESH_MS = 30_000;
/** How often the commands the sub-agents run are listed again while one works (the composer lists them more often). */
const COMMANDS_REFRESH_MS = 10_000;
/** How often a teammate's working sub-agent's plan is read again: the change feed that refreshes the owner's doesn't
 * reach teammates (as for the plan banner). */
const TEAM_PLAN_REFRESH_MS = 10_000;
/** The All chats link's title. */
const TABLE_TITLE = "This chat and its sub-agents in the table of all chats: search, filter, sort and select them";

export function AgentsTab({ sessionId, team = null, onNavigate, onOpened }: AgentsTabProps) {
  const navigate = useNavigate();
  const openReaderSession = useReaderSessionNavigation();
  const family = useChatSubagents({ sessionId, team });
  const { subagents } = family;
  // The rows say how long ago: nothing else renders them again once every sub-agent has finished.
  useNow(30_000);
  const owner = !team;
  const phases = useMemo(() => subagents.map(subagentPhase), [subagents]);
  const count = (phase: ReturnType<typeof subagentPhase>) => phases.filter((candidate) => candidate === phase).length;
  const working = count("working");
  const usage = useSessionUsageQuery(sessionId, { team, enabled: subagents.length > 0, staleTime: 15_000, refetchInterval: working ? COST_REFRESH_MS : false });
  const nodes = useMemo(() => new Map((usage.data?.tree ?? []).map((node) => [node.sessionId, node])), [usage.data]);
  const activity = useSubagentActivity(sessionId, team, subagents.length > 0, working > 0);
  // Nested sub-agents under the one that started them; the chat's own are the list's first level.
  const children = useMemo(() => {
    const map = new Map<string, ChatSubagent[]>();
    for (const subagent of subagents) {
      if (subagent.depth === 0 || !subagent.parentId) continue;
      map.set(subagent.parentId, [...(map.get(subagent.parentId) ?? []), subagent]);
    }
    return map;
  }, [subagents]);
  const open = (id: string) => {
    onOpened?.();
    const target = (subagents.find((candidate) => candidate.id === id) ?? (family.parent?.id === id ? family.parent : null))?.target ?? null;
    if (onNavigate) return onNavigate(id, target);
    if (target) navigateToChatSession(navigate, target, id);
    else if (team) openReaderSession(team, id);
  };
  const tableHref = owner ? sessionFamilyHref(sessionId) : null;
  const totals = usage.data && usage.data.subagents.steps > 0 ? usage.data : null;

  const item = (subagent: ChatSubagent): ReactNode => {
    const kids = children.get(subagent.id) ?? [];
    return (
      <li key={subagent.id}>
        <AgentRow
          subagent={subagent}
          node={nodes.get(subagent.id)}
          worker={activity.workers.get(subagent.id)}
          commands={activity.commands.get(subagent.id) ?? NO_COMMANDS}
          team={team}
          ownerName={family.ownerName}
          onOpen={open}
        />
        {kids.length ? (
          <ul className="ml-4 border-l border-dashed border-border pl-1.5" aria-label={`Started by ${subagent.name}`}>
            {kids.map(item)}
          </ul>
        ) : null}
      </li>
    );
  };

  return (
    <>
      <ChatSidebarHead
        title="Sub-agents"
        meta={
          subagents.length ? (
            <>
              <span className="tabular-nums">{subagents.length}</span>
              <span className="sr-only">:</span>
              <PhaseCount count={working} label="working" icon={<Loader2 className="size-3 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />} />
              <PhaseCount count={count("asking")} label="asking" icon={<MessageCircleQuestion className="size-3 text-violet-600 dark:text-violet-400" aria-hidden="true" />} />
              <PhaseCount count={count("done")} label="done" icon={<CircleCheck className="size-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />} />
            </>
          ) : null
        }
        actions={
          tableHref ? (
            <Button asChild variant="ghost" size="icon" className={PANEL_HEAD_BUTTON}>
              <AppLink href={tableHref} aria-label="Open in All chats" title={TABLE_TITLE} onClick={() => onOpened?.()}>
                <ListTree aria-hidden="true" />
              </AppLink>
            </Button>
          ) : null
        }
      />
      <ChatSidebarBody>
        {family.parent ? (
          // A sub-agent's chat: the way back to the chat that started it, first.
          <SessionLink
            link={family.parent}
            onNavigate={open}
            title={`Sub-agent of ${family.parent.name}: open that chat`}
            className="mx-3.5 mt-3 flex min-w-0 items-center gap-1.5 self-start rounded-sm text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <CornerLeftUp className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 truncate">Sub-agent of {family.parent.name}</span>
          </SessionLink>
        ) : null}
        {subagents.length ? (
          <ul className="flex flex-col px-1.5 py-1.5" aria-label="Sub-agents">
            {subagents.filter((subagent) => subagent.depth === 0).map(item)}
          </ul>
        ) : family.loading ? (
          <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Reading the sub-agents…
          </p>
        ) : (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <Bot className="size-8 text-muted-foreground/60" aria-hidden="true" />
            <p className="text-sm font-medium">No sub-agents</p>
            <p className="max-w-xs text-sm text-muted-foreground">
              {owner
                ? "The sub-agents this chat's agent starts show here: what each one does, where it works and what it costs."
                : "The sub-agents of this chat that are shared with you show here."}
            </p>
          </div>
        )}
        {family.unreadable ? (
          <p className="px-4 pb-3 text-xs text-muted-foreground">
            {family.unreadable === 1 ? "1 more sub-agent isn't shared with you." : `${family.unreadable} more sub-agents aren't shared with you.`}
          </p>
        ) : null}
        {subagents.length && (totals || tableHref) ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-3.5 py-2.5 text-[11.5px] text-muted-foreground">
            <span className="tabular-nums">
              {totals ? (
                <>
                  Sub-agents <strong className="font-semibold text-foreground">{usageAllUnpriced(totals) ? "Unpriced" : formatUsd(totals.subagents.costUsd)}</strong> ·{" "}
                  {formatTokens(totals.subagents.processedTokens)} tokens
                </>
              ) : null}
            </span>
            {tableHref ? (
              <Button asChild variant="outline" size="xs">
                <AppLink href={tableHref} title={TABLE_TITLE} onClick={() => onOpened?.()}>
                  <ListTree aria-hidden="true" />
                  All chats
                </AppLink>
              </Button>
            ) : null}
          </div>
        ) : null}
      </ChatSidebarBody>
    </>
  );
}

/**
 * The Agents tab where the chat's sidebar isn't: the same list in a dialog, the whole screen on a phone, with Close in
 * its head. Opening a sub-agent's chat (or All chats) closes it, and the focus stays with the page that opens;
 * closed otherwise, it gives the focus back (`returnFocus`) to the menu it was opened from.
 */
export function AgentsDialog({
  sessionId,
  team = null,
  onNavigate,
  onClose,
  returnFocus,
}: {
  sessionId: string;
  team?: string | null;
  onNavigate?: AgentsTabProps["onNavigate"];
  onClose: () => void;
  returnFocus?: () => void;
}) {
  const navigating = useRef(false);
  const opened = useCallback(() => {
    navigating.current = true;
    onClose();
  }, [onClose]);
  return (
    <SidebarTabDialog
      onClose={onClose}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (!navigating.current) returnFocus?.();
      }}
    >
      <AgentsTab sessionId={sessionId} team={team} onNavigate={onNavigate} onOpened={opened} />
    </SidebarTabDialog>
  );
}

/** What Agents' place in the strip says: how many sub-agents at any depth, and whether one asks or works; null
 * without sub-agents. It reads only what the header reads. */
export function useAgentsBadge(options: { sessionId: string; team?: string | null }): AgentsBadge {
  return useChatAgentsBadge(options);
}

/** One of the head's counts, \"2 working\": its status icon and how many; nothing for none. */
function PhaseCount({ icon, count, label }: { icon: ReactNode; count: number; label: string }) {
  if (!count) return null;
  return (
    <span className="inline-flex items-center gap-0.5 tabular-nums" title={`${count} ${label}`}>
      {icon}
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">
        {count} {label},
      </span>
    </span>
  );
}

/**
 * The worker each sub-agent runs on and the commands each runs now, while one works. The owner's: the workers from the
 * 200 sessions the CLI lists as recent (read once a minute while the tab shows), the commands from the list of the
 * chat's and its sub-agents' commands that the composer reads (by its key). A teammate's (`team`; the sidebar names
 * workers for teammates too): the workers of the sessions the team reads (`getTeamSessionWorkers`), the commands from
 * the team's list. A command's worker is fresher than the lists'.
 */
function useSubagentActivity(sessionId: string, team: string | null, enabled: boolean, working: boolean) {
  const recent = api.r5dctlSessionsRecent.useQuery({ queryKey: ["r5dctlSessionsRecent", 200], queryData: { query: { limit: 200 } }, enabled: enabled && team === null, staleTime: 60_000 });
  // Anyone reading a published conversation reads them as a teammate does.
  const publicRead = isPublicReadTeam(team);
  const teamWorkers = api.getTeamSessionWorkers.useQuery({
    queryKey: ["getTeamSessionWorkers", team, sessionId],
    queryData: { params: { team: team ?? "", sessionId } },
    enabled: enabled && team !== null && !publicRead,
    staleTime: 60_000,
    retry: false,
  });
  const publishedWorkers = api.getPublicSessionWorkers.useQuery({
    queryKey: ["getPublicSessionWorkers", sessionId],
    queryData: { params: { sessionId } },
    enabled: enabled && publicRead,
    staleTime: 60_000,
    retry: false,
  });
  const readWorkers = publicRead ? publishedWorkers : teamWorkers;
  const ownProcesses = api.getActiveProcessRuns.useQuery({
    queryKey: ["getActiveProcessRuns", "chat", sessionId],
    queryData: { query: { sessionId, includeSubagents: "true" as const } },
    enabled: enabled && working && team === null,
    refetchInterval: COMMANDS_REFRESH_MS,
  });
  const teamProcesses = useChatProcessRuns(sessionId, { team, enabled: enabled && working && team !== null });
  const recentRows = enabled && team === null && recent.data?.status === 200 ? recent.data.payload : null;
  const sharedWorkers = enabled && team !== null && readWorkers.data?.status === 200 ? readWorkers.data.payload.workers : null;
  const runs = !enabled || !working ? null : team === null ? (ownProcesses.data?.status === 200 ? ownProcesses.data.payload.processes : null) : teamProcesses.listed ? teamProcesses.processes : null;
  return useMemo(() => {
    const workers = new Map<string, string>();
    const commands = new Map<string, ProcessRun[]>();
    for (const row of recentRows ?? []) if (row.workerLabel) workers.set(row.id, row.workerLabel);
    for (const row of sharedWorkers ?? []) workers.set(row.sessionId, row.workerLabel);
    for (const run of runs ?? []) {
      if (run.sessionId === undefined) continue;
      workers.set(run.sessionId, run.workerLabel);
      const listed = commands.get(run.sessionId);
      if (listed) listed.push(run);
      else commands.set(run.sessionId, [run]);
    }
    return { workers, commands };
  }, [recentRows, sharedWorkers, runs]);
}

const NO_COMMANDS: readonly ProcessRun[] = [];

/** A model's name and effort, as the usage tree names the model a session used most. */
function modelText(model: NonNullable<SessionUsageTreeNode["primaryModel"]>): string {
  const effort = model.effort ? (isModelEffort(model.effort) ? MODEL_EFFORT_LABELS[model.effort] : model.effort) : null;
  return effort ? `${model.displayName} · ${effort}` : model.displayName;
}

/** What a sub-agent cost, as the usage dialog says it; nothing before its first step. */
function costText(node: SessionUsageTreeNode | undefined): string | null {
  if (!node || node.steps === 0) return null;
  return node.hasUnpriced && node.costUsd === 0 ? "Unpriced" : formatUsd(node.costUsd);
}

/**
 * One sub-agent: its status, its name (which opens its chat) and its cost; where it works and since when (or when it
 * finished); its model; and what it does now.
 */
function AgentRow({
  subagent,
  node,
  worker,
  commands,
  team,
  ownerName,
  onOpen,
}: {
  subagent: ChatSubagent;
  node: SessionUsageTreeNode | undefined;
  worker: string | undefined;
  /** Its commands of the running list, a stale one (stale-run.tsx) among them. */
  commands: readonly ProcessRun[];
  team: string | null;
  ownerName: string | undefined;
  onOpen: (sessionId: string) => void;
}) {
  const phase = subagentPhase(subagent);
  const runningCommands = commands.filter((run) => !isStaleRun(run)).length;
  const staleCommands = staleRunsText(commands);
  const indicator = sessionStatusIndicator(sessionExecutionOf(subagent.execution), { done: true, ...(ownerName ? { ownerName } : {}) });
  const cost = costText(node);
  const { place } = subagent;
  // How long a working or asking one has run; when a finished one finished.
  const age =
    phase === "working" || phase === "asking"
      ? subagent.createdAt && { text: shortRelativeTime(subagent.createdAt), title: `Started ${new Date(subagent.createdAt).toLocaleString()}`, at: subagent.createdAt }
      : subagent.activeAt && {
          text: `${phase === "done" ? "done " : phase === "stopped" ? "stopped " : ""}${relativeTime(subagent.activeAt)}`,
          title: new Date(subagent.activeAt).toLocaleString(),
          at: subagent.activeAt,
        };
  const meta: ReactNode[] = [];
  if (place)
    meta.push(
      "workspace" in place ? (
        "No project"
      ) : (
        <span className="flex min-w-0 items-baseline gap-1 font-mono text-[11px] text-foreground/75">
          {place.project ? <span className="shrink-0">{place.project} ·</span> : null}
          <BranchName name={place.branch} title={place.project ? `${place.project} · ${place.branch}` : place.branch} namespaceClassName="" className="min-w-0" />
        </span>
      ),
    );
  if (worker) meta.push(<span title={`Its worker: ${worker}`}>{worker}</span>);
  if (age)
    meta.push(
      <time dateTime={age.at} title={age.title} className="tabular-nums">
        {age.text}
      </time>,
    );
  return (
    <div className="flex gap-2 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted/40">
      <span className="flex h-[18px] w-4 shrink-0 items-center justify-center">
        <SessionStatusIcon indicator={indicator} palette="list" className="size-4" fallback={<Bot className="size-4 shrink-0 text-muted-foreground" aria-label="Idle" />} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-2">
          <SessionLink
            link={subagent}
            onNavigate={onOpen}
            title={`${subagent.name}: open its chat`}
            className="min-w-0 flex-1 truncate rounded-sm text-[13px] font-medium leading-[18px] text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {subagent.name}
          </SessionLink>
          {cost ? (
            <span className={cn("shrink-0 text-xs font-semibold tabular-nums", cost === "Unpriced" ? "text-amber-700 dark:text-amber-400" : "text-foreground/80")}>
              <span className="sr-only">Cost: </span>
              {cost}
            </span>
          ) : null}
        </div>
        {meta.length ? (
          <p className="mt-0.5 flex min-w-0 items-baseline gap-1.5 overflow-hidden whitespace-nowrap text-[11.5px] leading-4 text-muted-foreground">
            {meta.map((part, index) => (
              <span key={index} className={cn("flex items-baseline gap-1.5", index === 0 ? "min-w-0" : "shrink-0")}>
                {index > 0 ? <span aria-hidden="true">·</span> : null}
                {part}
              </span>
            ))}
          </p>
        ) : null}
        {node?.primaryModel ? (
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11.5px] leading-4 text-muted-foreground">
            <ModelMakerMark maker={node.primaryModel.maker} className="size-3" />
            <span className="min-w-0 truncate">{modelText(node.primaryModel)}</span>
            {node.modelCount > 1 ? <span className="shrink-0" title={`${node.modelCount} models`}>+{node.modelCount - 1}</span> : null}
          </p>
        ) : null}
        {phase === "working" ? (
          <WorkingLine subagent={subagent} team={team} status={indicator.kind === "running" || indicator.kind === "draftRunning" ? null : indicator.label} />
        ) : phase === "asking" ? (
          <AskingLine subagent={subagent} readOnly={!!team} waitingFor={indicator.label} onOpen={onOpen} />
        ) : null}
        {runningCommands ? (
          <p className="mt-1.5 mr-1.5 inline-flex h-5 items-center gap-1 rounded-full border border-cyan-600/35 bg-cyan-500/5 px-2 text-[11px] font-medium text-cyan-700 dark:border-cyan-400/35 dark:text-cyan-300">
            <SquareTerminal className="size-3" aria-hidden="true" />
            {runningCommands === 1 ? "1 command running" : `${runningCommands} commands running`}
          </p>
        ) : null}
        {staleCommands ? (
          <p className="mt-1.5 inline-flex h-5 items-center gap-1 rounded-full border border-amber-600/35 bg-amber-500/5 px-2 text-[11px] font-medium text-amber-700 dark:border-amber-400/35 dark:text-amber-400">
            <SquareTerminal className="size-3" aria-hidden="true" />
            {staleCommands}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * While it works: the current task of the plan its chat shows, with how far the plan is (read only for working
 * sub-agents, and kept: the owner's is read again when the workspace moves, a teammate's every few seconds); without a
 * plan, what keeps it from working on (waiting, paused, starting), if anything does.
 */
function WorkingLine({ subagent, team, status }: { subagent: ChatSubagent; team: string | null; status: string | null }) {
  const own = api.getSessionPlan.useQuery({
    queryKey: ["getSessionPlan", subagent.id],
    queryData: { params: { sessionId: subagent.id } },
    enabled: team === null,
    staleTime: 30_000,
  });
  const publicRead = isPublicReadTeam(team);
  const shared = api.getTeamSessionPlan.useQuery({
    queryKey: ["getTeamSessionPlan", team, subagent.id],
    queryData: { params: { team: team ?? "", sessionId: subagent.id } },
    enabled: team !== null && !publicRead,
    refetchInterval: TEAM_PLAN_REFRESH_MS,
    retry: false,
  });
  const published = api.getPublicSessionPlan.useQuery({
    queryKey: ["getPublicSessionPlan", subagent.id],
    queryData: { params: { sessionId: subagent.id } },
    enabled: publicRead,
    refetchInterval: TEAM_PLAN_REFRESH_MS,
    retry: false,
  });
  const data = (team === null ? own : publicRead ? published : shared).data;
  const content = data?.status === 200 && data.payload.state === "ready" ? (data.payload.content ?? null) : null;
  const plan = useMemo(() => {
    const validation = content ? validatePlan(content) : null;
    return validation?.ok && validation.plan.tasks.length ? validation.plan : null;
  }, [content]);
  if (!plan) return status ? <p className="mt-1 text-xs text-muted-foreground">{status}</p> : null;
  const total = plan.tasks.length;
  return (
    <div className="mt-1.5 space-y-1">
      <p className="flex min-w-0 items-baseline gap-1.5 text-xs leading-4">
        <span className="shrink-0 text-muted-foreground">{plan.current ? "Working on" : "Plan done"}</span>
        {plan.current ? (
          <span className="min-w-0 truncate text-foreground" title={planTaskPlainText(plan.current.description, 600)}>
            {planTaskPlainText(plan.current.description, 300)}
          </span>
        ) : null}
        <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">
          {plan.completed}/{total}
          <span className="sr-only"> tasks done</span>
        </span>
      </p>
      <Progress value={Math.round((plan.completed / total) * 100)} className="h-[3px] bg-muted" aria-hidden="true" />
    </div>
  );
}

/** While it waits for the person: what it asks, where the list says it, and Answer, which opens its chat (its owner's);
 * a teammate reads whose answer it waits for. */
function AskingLine({ subagent, readOnly, waitingFor, onOpen }: { subagent: ChatSubagent; readOnly: boolean; waitingFor: string; onOpen: (sessionId: string) => void }) {
  if (readOnly) return <p className="mt-1 text-xs text-violet-700 dark:text-violet-400">{waitingFor}</p>;
  return (
    <div className="mt-1.5 space-y-1.5">
      <p className="flex min-w-0 items-baseline gap-1.5 text-xs leading-4">
        <span className="shrink-0 font-medium text-violet-700 dark:text-violet-400">Asks you</span>
        <span className="min-w-0 truncate text-foreground" title={subagent.asks ?? undefined}>
          {subagent.asks ?? "Waiting for your answer"}
        </span>
      </p>
      <Button
        asChild
        variant="outline"
        size="xs"
        className="rounded-full border-violet-500/40 text-violet-700 hover:bg-violet-500/10 hover:text-violet-800 dark:border-violet-400/40 dark:text-violet-300 dark:hover:text-violet-200"
      >
        <SessionLink link={subagent} onNavigate={onOpen} aria-label={`Answer ${subagent.name}: open its chat`}>
          <MessageCircleQuestion aria-hidden="true" />
          Answer
        </SessionLink>
      </Button>
    </div>
  );
}
