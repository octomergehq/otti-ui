/**
 * Plan: the plan the agent shows, its name, its progress and its tasks (plan-tasks.tsx: done, the current one, live
 * work in cyan while the agent works, else next, and the rest; a long plan's runs of done tasks folded, and its filter),
 * then its file's path. Its head opens the plan's file. Its not-ready states keep the plan banner's words; without a
 * plan it is one quiet line. A teammate (`team`) reads the plan through the team. Below a large desktop the plan banner
 * opens it in a dialog (plan-banner.tsx).
 */
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { AlertTriangle, CircleCheck, Clock, ExternalLink, EyeOff, LoaderCircle } from "lucide-react";
import { useMemo, useState } from "react";
import type { Plan } from "../../../../shared/plan-parser";
import { ShownPlanViewer, useShownPlan, type ShownPlan } from "../shown-plan";
import { planTaskPlainText } from "../plan-task-text";
import { PlanTaskFilter, PlanTaskList, usePlanTasks } from "../plan-tasks";
import { ChatSidebarBody, ChatSidebarHead } from "./chat-sidebar-head";
import type { PlanBadge } from "./types";

export type PlanTabProps = {
  sessionId: string;
  /** A teammate reads the session through `team`. Null or absent for the owner. */
  team?: string | null;
  /** The plan the session shows (the chat state's `shownPlan`); null without one. */
  planPath: string | null;
  /** The agent works now: the plan's current task shows as live work. */
  agentRunning: boolean;
};

export function PlanTab({ sessionId, team = null, planPath, agentRunning }: PlanTabProps) {
  const shown = useShownPlan({ sessionId, team, path: planPath, agentRunning });
  const [viewerOpen, setViewerOpen] = useState(false);
  const { plan } = shown;
  // The file opens once there is one to read: the plan, or a file that isn't one, whose notice says why.
  const openable = planPath !== null && (plan !== null || (!shown.waiting && !shown.notShared && !!shown.current?.content));
  return (
    <>
      <ChatSidebarHead
        title="Plan"
        actions={
          openable ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setViewerOpen(true)}
              aria-label="Open the plan file"
              title="Open the plan file"
              className="size-7 cursor-pointer text-muted-foreground"
            >
              <ExternalLink className="size-[15px]" />
            </Button>
          ) : null
        }
      />
      <ChatSidebarBody className="overflow-hidden">
        {planPath === null ? (
          <p className="px-3.5 py-3 text-xs text-muted-foreground">None yet. Agents show their plans here.</p>
        ) : plan ? (
          <PlanBody plan={plan} name={shown.name} path={planPath} agentRunning={agentRunning} />
        ) : (
          // Not renderable (yet): the banner's words, and the file where it can be read.
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 py-3">
            <PlanNotice shown={shown} />
            <PlanPath path={planPath} className="pt-2" />
          </div>
        )}
      </ChatSidebarBody>
      {planPath ? <ShownPlanViewer shown={shown} path={planPath} open={viewerOpen} onOpenChange={setViewerOpen} /> : null}
    </>
  );
}

/** The plan: its name (two lines at most) and progress, a long plan's filter, then its tasks and its file, which
 * scroll under them. */
function PlanBody({ plan, name, path, agentRunning }: { plan: Plan; name: string; path: string; agentRunning: boolean }) {
  const tasks = usePlanTasks(plan);
  const done = plan.current === null;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-[7px] px-3.5 pt-3 pb-2">
        <div className="flex min-w-0 items-baseline gap-2 text-[13.5px] leading-[18px] font-semibold tracking-tight">
          {done ? <CircleCheck aria-hidden="true" className="size-3.5 shrink-0 translate-y-[2px] self-start text-green-500" /> : null}
          <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]" title={name}>
            {name}
          </span>
          <PlanCount plan={plan} className="ml-auto" />
        </div>
        <PlanProgress plan={plan} />
        {tasks.long ? <PlanTaskFilter tasks={tasks} className="mt-1" /> : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <PlanTaskList tasks={tasks} agentRunning={agentRunning} className="pt-0.5 pb-1.5" />
        <PlanPath path={path} className="px-3.5 pt-1.5 pb-2.5" />
      </div>
    </div>
  );
}

function PlanCount({ plan, className }: { plan: Plan; className?: string }) {
  const done = plan.current === null;
  return (
    <span className={cn("shrink-0 text-xs font-medium text-muted-foreground tabular-nums", className)}>
      {done ? `All ${plan.tasks.length} done` : `${plan.completed}/${plan.tasks.length} done`}
    </span>
  );
}

/** The plan's progress: the primary colour, green once every task is done. */
function PlanProgress({ plan }: { plan: Plan }) {
  const percent = plan.tasks.length ? Math.round((plan.completed / plan.tasks.length) * 100) : 0;
  return (
    <Progress
      value={percent}
      aria-label="Plan progress"
      className={cn("h-1 shrink-0 bg-muted", plan.current === null && "[&>[data-slot=progress-indicator]]:bg-green-500")}
    />
  );
}

/** The plan's file, as the workspace's paths read (`plans/…`); its portable path in full on hover. */
function PlanPath({ path, className }: { path: string; className?: string }) {
  return (
    <p className={cn("min-w-0 truncate font-mono text-[10.5px] text-muted-foreground", className)} title={path}>
      {path.startsWith("$OTTI_ROOT/") ? path.slice("$OTTI_ROOT/".length) : path}
    </p>
  );
}

/** Why the plan doesn't show (yet), in the banner's words (plan-banner.tsx). */
function PlanNotice({ shown }: { shown: ShownPlan }) {
  const { query, notShared, waiting, message } = shown;
  const quiet = waiting || notShared;
  return (
    <span className="flex min-w-0 items-start gap-1.5 text-xs">
      {query.isPending ? (
        <LoaderCircle aria-hidden="true" className="mt-px size-3.5 shrink-0 animate-spin text-muted-foreground" />
      ) : notShared ? (
        <EyeOff aria-hidden="true" className="mt-px size-3.5 shrink-0 text-muted-foreground" />
      ) : waiting && !query.isError ? (
        <Clock aria-hidden="true" className="mt-px size-3.5 shrink-0 text-muted-foreground" />
      ) : (
        <AlertTriangle aria-hidden="true" className="mt-px size-3.5 shrink-0 text-amber-500" />
      )}
      <span className={cn("min-w-0", quiet ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400")}>{message}</span>
    </span>
  );
}

/** What Plan's place in the strip says while another tab is open, or the sidebar is folded: the plan's name, its
 * progress and its current task. It reads the tab's query: nothing more is fetched for it. */
export function usePlanBadge({ sessionId, team = null, planPath, agentRunning }: { sessionId: string; team?: string | null; planPath: string | null; agentRunning: boolean }): PlanBadge {
  const { plan, name } = useShownPlan({ sessionId, team, path: planPath, agentRunning });
  const done = plan?.completed ?? 0;
  const total = plan?.tasks.length ?? 0;
  const current = plan?.current ? planTaskPlainText(plan.current.description, 200) : null;
  return useMemo(() => (plan ? { name, done, total, current } : null), [plan, name, done, total, current]);
}
