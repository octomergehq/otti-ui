import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { AlertTriangle, CheckCircle2, ChevronDown, Clock, ExternalLink, EyeOff, ListChecks, Loader2 } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { validatePlan, type Plan } from "../../../shared/plan-parser";
import { planDisplayName, PlanViewerModal } from "./plan";
import { planTaskPlainText } from "./plan-task-text";
import { PlanTaskFilter, PlanTaskList, usePlanTasks } from "./plan-tasks";
import { isPublicReadTeam } from "../../../shared/public-sessions";

/** How often a teammate's banner reads the plan again: the owner's change feed, which refreshes the owner's,
 * doesn't reach teammates. More often while the agent works on it. */
const TEAM_PLAN_REFRESH_MS = { running: 10_000, idle: 60_000 };

const PLAN_LOAD_ERROR = "The plan could not be loaded. It reloads with the next workspace sync.";

/** The plan a session shows: the owner's read, or a teammate's through the team, or anyone's of a published
 * conversation (`PUBLIC_READ_TEAM`), which names no plan that isn't one of the conversation's
 * own files. Without a path nothing is read. */
export function useSessionPlanView(sessionId: string, path: string | null, team: string | null, agentRunning: boolean) {
  const publicRead = isPublicReadTeam(team);
  const own = api.getSessionPlan.useQuery({
    queryKey: ["getSessionPlan", sessionId, path],
    queryData: { params: { sessionId } },
    enabled: team === null && path !== null,
  });
  const shared = api.getTeamSessionPlan.useQuery({
    queryKey: ["getTeamSessionPlan", team, sessionId, path],
    queryData: { params: { team: team ?? "", sessionId } },
    enabled: team !== null && !publicRead && path !== null,
    refetchInterval: agentRunning ? TEAM_PLAN_REFRESH_MS.running : TEAM_PLAN_REFRESH_MS.idle,
    retry: false,
  });
  const published = api.getPublicSessionPlan.useQuery({
    queryKey: ["getPublicSessionPlan", sessionId, path],
    queryData: { params: { sessionId } },
    enabled: publicRead && path !== null,
    refetchInterval: agentRunning ? TEAM_PLAN_REFRESH_MS.running : TEAM_PLAN_REFRESH_MS.idle,
    retry: false,
  });
  return publicRead ? published : team === null ? own : shared;
}

/** The shown plan as the banner reads it (`useShownPlan`). */
export type ShownPlan = {
  query: ReturnType<typeof useSessionPlanView>;
  /** The synchronized file of the path shown now: null until the read catches up with a new path. */
  current: { content?: string } | null;
  /** The plan, when its file renders as one. */
  plan: Plan | null;
  /** Its title, else its file's name. */
  name: string;
  /** Why the file is not a plan. */
  issues: string[];
  /** A teammate's read: the plan is outside the conversation's own files. */
  notShared: boolean;
  /** Not renderable yet: the workspace hasn't synchronized the file. */
  waiting: boolean;
  /** Why it doesn't render (yet), in one line; meaningful while `plan` is null. */
  message: string;
};

/**
 * The plan the session shows, as the workspace's synchronized copy of its file: the plan when it renders as
 * one, else why not, in the words the banner uses (loading, waiting for the workspace to sync, can't show it, not
 * shared). The composer's banner and the large desktop's Plan tab (and its badge) both show it.
 */
export function useShownPlan({ sessionId, team = null, path, agentRunning }: { sessionId: string; team?: string | null; path: string | null; agentRunning: boolean }): ShownPlan {
  const query = useSessionPlanView(sessionId, path, team, agentRunning);
  const view = query.data?.status === 200 ? query.data.payload : null;
  // The session's shown path can move on before this query catches up.
  const current = view && path !== null && view.path === path ? view : null;
  // A teammate's read names no plan outside the conversation's own files.
  const notShared = team !== null && view !== null && view.path === null && view.state === "none";
  const validation = useMemo(() => (current?.state === "ready" && current.content ? validatePlan(current.content) : null), [current]);
  const plan: Plan | null = validation?.ok ? validation.plan : null;
  const issues = current?.state === "invalid" ? (current.issues ?? []) : validation && !validation.ok ? validation.issues.map((issue) => issue.message) : [];
  const waiting = !notShared && (!current || current.state === "waiting" || current.state === "none");
  const message = query.isPending
    ? "Loading the plan…"
    : query.isError
      ? PLAN_LOAD_ERROR
      : notShared
        ? "Not shared: this plan is outside the conversation's own files."
        : waiting
          ? "Waiting for the workspace to sync the plan (usually within seconds of a change)."
          : `Can't show this plan: ${issues[0] ?? "the file is not a plan"}${issues.length > 1 ? ` (+${issues.length - 1} more)` : ""}`;
  return { query, current, plan, name: planDisplayName(path ?? "", plan?.title), issues, notShared, waiting, message };
}

/** The shown plan's file in the plan viewer, as the banner and the sidebar's Plan open it. */
export function ShownPlanViewer({ shown, path, open, onOpenChange }: { shown: ShownPlan; path: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <PlanViewerModal
      open={open}
      onOpenChange={onOpenChange}
      path={path}
      title={shown.plan?.title}
      content={shown.current?.content}
      issues={shown.issues}
      isLoading={shown.query.isPending}
      error={shown.query.isError ? PLAN_LOAD_ERROR : undefined}
    />
  );
}

/**
 * The plan the session's agent shows the user. It renders the
 * workspace's synchronized copy of the file the agent named with show_plan,
 * so it shows exactly what the workspace holds; the change feed refreshes it
 * when the workspace's published head moves. Collapsed to one line while the
 * agent is idle; while it runs, the line also names the current task. Unfolded, it lists the tasks as the sidebar's
 * Plan tab does (plan-tasks.tsx: a line or two each, a long plan's done tasks folded and its filter).
 *
 * On a shared session's page (`team`) it is the same banner, read-only,
 * read through the team every few seconds; a plan outside the conversation's
 * own files (plans, its checkout, its memory notes) reads "Not shared".
 */
export function PlanBanner({ sessionId, team = null, path, agentRunning }: { sessionId: string; team?: string | null; path: string; agentRunning: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  // Collapsed while the agent is idle.
  useEffect(() => {
    if (!agentRunning) setIsOpen(false);
  }, [agentRunning]);
  const shown = useShownPlan({ sessionId, team, path, agentRunning });
  const { query, current, plan, name, notShared, waiting, message } = shown;
  const viewer = <ShownPlanViewer shown={shown} path={path} open={isViewerOpen} onOpenChange={setIsViewerOpen} />;
  const openPlan = (
    <Button type="button" variant="outline" size="sm" onClick={() => setIsViewerOpen(true)} className="h-6 shrink-0 gap-1.5 px-2 text-xs">
      <ExternalLink className="h-3 w-3" />
      Open plan
    </Button>
  );

  if (!plan) {
    // Not renderable (yet): say why, in one line.
    return (
      <div className="min-w-0 max-w-full overflow-hidden rounded-lg border border-border bg-background px-3 py-2">
        {viewer}
        <div className="flex min-w-0 items-center gap-2 text-xs">
          {query.isPending ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
          ) : notShared ? (
            <EyeOff className="h-4 w-4 shrink-0 text-muted-foreground" />
          ) : waiting && !query.isError ? (
            <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="shrink-0 text-muted-foreground">Plan</span>
              <span className="min-w-0 truncate font-mono text-[11px] text-foreground" title={path}>
                {path}
              </span>
            </div>
            <p className={cn("mt-0.5 min-w-0 truncate", waiting || notShared ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400")} title={message}>
              {message}
            </p>
          </div>
          {!waiting && !notShared && current?.content ? openPlan : null}
        </div>
      </div>
    );
  }

  const percent = plan.tasks.length ? Math.round((plan.completed / plan.tasks.length) * 100) : 0;
  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} className="min-w-0 max-w-full overflow-hidden rounded-lg border border-border bg-background">
      {viewer}
      <CollapsibleTrigger asChild>
        <button type="button" className="block w-full min-w-0 max-w-full cursor-pointer overflow-hidden px-3 py-2 text-left" title={path}>
          <div className="flex min-w-0 max-w-full items-start gap-2 overflow-hidden">
            {plan.current === null ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-green-500" />
            ) : (
              <ListChecks className="h-4 w-4 shrink-0 text-primary" />
            )}
            <div className="min-w-0 flex-1 space-y-1 overflow-hidden">
              <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 text-xs">
                <div className="min-w-0 overflow-hidden">
                  <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
                    <span className="shrink-0 text-muted-foreground">{agentRunning && plan.current ? "Working on" : "Plan"}</span>
                    <span className="min-w-0 truncate font-semibold text-foreground">{name}</span>
                  </div>
                  {agentRunning && plan.current ? (
                    <div className="mt-0.5 flex min-w-0 items-center gap-1.5 overflow-hidden">
                      <span className="shrink-0 text-muted-foreground">now</span>
                      <span className="min-w-0 truncate font-medium text-foreground">{planTaskPlainText(plan.current.description, 300)}</span>
                    </div>
                  ) : null}
                </div>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {plan.completed}/{plan.tasks.length} done
                </span>
              </div>
              <Progress value={percent} className="h-1 bg-muted" />
            </div>
            <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
          </div>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="max-w-full overflow-hidden">
        <BannerTasks plan={plan} path={path} agentRunning={agentRunning} openPlan={openPlan} />
      </CollapsibleContent>
    </Collapsible>
  );
}

/** The unfolded banner: a long plan's filter, the tasks (plan-tasks.tsx) and the plan's file. */
function BannerTasks({ plan, path, agentRunning, openPlan }: { plan: Plan; path: string; agentRunning: boolean; openPlan: ReactNode }) {
  const tasks = usePlanTasks(plan);
  return (
    <div className="max-w-full overflow-hidden border-t border-border px-3 py-2">
      {tasks.long ? <PlanTaskFilter tasks={tasks} className="mb-1.5" /> : null}
      {/* The list pads itself so that its line runs through the icons; out by as much, its icons line up with the rest. */}
      <div className="-mx-2 max-h-56 overflow-x-hidden overflow-y-auto overscroll-contain">
        <PlanTaskList tasks={tasks} agentRunning={agentRunning} />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="min-w-0 truncate font-mono text-[10px] text-muted-foreground/70" title={path}>
          {path}
        </span>
        {openPlan}
      </div>
    </div>
  );
}
