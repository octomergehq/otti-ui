import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { AlertTriangle, CheckCircle2, ChevronDown, Clock, ExternalLink, EyeOff, ListChecks, Loader2 } from "lucide-react";
import { useState } from "react";

import { useOptionalChatSidePanel } from "./chat-side-panel";
import { PlanTab } from "./chat-sidebar/plan-tab";
import { SidebarTabDialog } from "./chat-sidebar/tab-dialog";
import { planTaskPlainText } from "./plan-task-text";
import { ShownPlanViewer, useShownPlan } from "./shown-plan";

/**
 * The plan the session's agent shows the user, above the composer below a large desktop (the large desktop's sidebar
 * has it as its Plan tab). It renders the workspace's synchronized copy of the file the agent named with show_plan
 * (shown-plan.tsx), so it shows exactly what the workspace holds; the change feed refreshes it when the workspace's
 * published head moves. One line: the plan's name, its progress, and while the agent works the task it works on.
 *
 * A tap opens the sidebar's Plan tab in a dialog (chat-sidebar/plan-tab.tsx: the tasks, a long plan's done tasks
 * folded and its filter, the file), on a phone in the chat's modal, rather than unfolding the list above the composer:
 * nothing there grows taller than the page.
 *
 * On a shared session's page (`team`) it is the same banner, read-only,
 * read through the team every few seconds; a plan outside the conversation's
 * own files (plans, its checkout, its memory notes) reads "Not shared".
 */
export function PlanBanner({ sessionId, team = null, path, agentRunning }: { sessionId: string; team?: string | null; path: string; agentRunning: boolean }) {
  const [planOpen, setPlanOpen] = useState(false);
  const panels = useOptionalChatSidePanel();
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const shown = useShownPlan({ sessionId, team, path, agentRunning });
  const { query, current, plan, name, notShared, waiting, message } = shown;
  const viewer = <ShownPlanViewer shown={shown} path={path} open={isViewerOpen} onOpenChange={setIsViewerOpen} />;

  if (query.isPending) {
    // Its first read, in the shape of the plan it brings, so that the chat above stays where it is as the plan arrives.
    return (
      <div role="status" className="min-w-0 max-w-full overflow-hidden rounded-lg border border-border bg-background px-3 py-2" title={path}>
        <span className="sr-only">{message}</span>
        <div aria-hidden="true" className="flex min-w-0 items-start gap-2">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
          <div className="min-w-0 flex-1 space-y-1 text-xs">
            <div>
              <div className="flex h-4 min-w-0 items-center gap-1.5 text-muted-foreground">
                Plan
                <span className="h-2 w-2/5 rounded-full bg-muted" />
              </div>
              {agentRunning ? (
                <div className="mt-0.5 flex h-4 items-center">
                  <span className="h-2 w-3/5 rounded-full bg-muted" />
                </div>
              ) : null}
            </div>
            <div className="h-1 rounded-full bg-muted" />
          </div>
        </div>
      </div>
    );
  }
  if (!plan) {
    // Not renderable (yet): say why, in one line.
    return (
      <div className="min-w-0 max-w-full overflow-hidden rounded-lg border border-border bg-background px-3 py-2">
        {viewer}
        <div className="flex min-w-0 items-center gap-2 text-xs">
          {notShared ? (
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
          {!waiting && !notShared && current?.content ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setIsViewerOpen(true)} className="h-6 shrink-0 gap-1.5 px-2 text-xs">
              <ExternalLink className="h-3 w-3" />
              Open plan
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  const percent = plan.tasks.length ? Math.round((plan.completed / plan.tasks.length) * 100) : 0;
  // Its lines have the height of the loading ones by themselves (`h-4`): Safari on iOS makes a line in a button lower.
  return (
    <>
      <button
        type="button"
        onClick={() => (panels?.modal ? panels.openPanel("plan") : setPlanOpen(true))}
        aria-haspopup="dialog"
        // The hover tint is opaque: the transcript scrolls under the banner.
        className="block w-full min-w-0 max-w-full cursor-pointer overflow-hidden rounded-lg border border-border bg-background px-3 py-2 text-left transition-colors hover:bg-[color-mix(in_oklab,var(--muted)_40%,var(--background))] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        title={path}
      >
        <span className="flex min-w-0 max-w-full items-start gap-2 overflow-hidden">
          {plan.current === null ? <CheckCircle2 className="h-4 w-4 shrink-0 text-green-500" /> : <ListChecks className="h-4 w-4 shrink-0 text-primary" />}
          <span className="min-w-0 flex-1 space-y-1 overflow-hidden">
            <span className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 text-xs">
              <span className="min-w-0 overflow-hidden">
                <span className="flex h-4 min-w-0 items-center gap-1.5 overflow-hidden">
                  <span className="shrink-0 text-muted-foreground">{agentRunning && plan.current ? "Working on" : "Plan"}</span>
                  <span className="min-w-0 truncate font-semibold text-foreground">{name}</span>
                </span>
                {agentRunning && plan.current ? (
                  <span className="mt-0.5 flex h-4 min-w-0 items-center gap-1.5 overflow-hidden">
                    <span className="shrink-0 text-muted-foreground">now</span>
                    <span className="min-w-0 truncate font-medium text-foreground">{planTaskPlainText(plan.current.description, 300)}</span>
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {plan.completed}/{plan.tasks.length} done
              </span>
            </span>
            <Progress value={percent} className="h-1 bg-muted" />
          </span>
          <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
        </span>
      </button>
      {planOpen ? (
        <SidebarTabDialog onClose={() => setPlanOpen(false)} contentSized>
          <PlanTab sessionId={sessionId} team={team} planPath={path} agentRunning={agentRunning} />
        </SidebarTabDialog>
      ) : null}
    </>
  );
}
