/** Pieces the setup's steps share inside the desktop app: what a start is doing, why it didn't go through, and the other
 * ways behind one line. */
import { useState, type ReactNode } from "react";
import { Check, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Callout, STEP_BUTTON } from "../onboarding-ui";
import type { HerePhase } from "./setup-here";

export type TaskState = "done" | "now" | "next";

/** Beside Continue, while a start goes on by itself. */
export const NO_NEED_TO_WAIT = "You don't have to wait";

/** Whether something was on its way while the step was open. What the step shows of it then stays once it is done, so
 * that what is under it doesn't move as somebody clicks or types there. */
export function useSeen(onItsWay: boolean): boolean {
  const [seen, setSeen] = useState(onItsWay);
  if (onItsWay && !seen) setSeen(true);
  return seen;
}

/** Whether the client was being started while the step was open. */
export const useFollowed = (phase: HerePhase): boolean => useSeen(phase === "asking" || phase === "installing" || phase === "starting");

/** What a start does, one line each, with a mark for how far it is. */
export function Tasks({ label, tasks }: { label: string; tasks: Array<{ state: TaskState; text: ReactNode }> }) {
  return (
    <ol aria-label={label} aria-live="polite" className="min-w-0 space-y-2.5 rounded-lg border bg-card p-4 text-sm">
      {tasks.map((task, index) => (
        <li key={index} aria-current={task.state === "now" ? "step" : undefined} className={cn("flex min-w-0 items-start gap-2.5", task.state === "next" && "text-muted-foreground")}>
          <TaskMark state={task.state} />
          <span className="min-w-0">{task.text}</span>
        </li>
      ))}
    </ol>
  );
}

/** What it takes to start a client here: the question of an app that asks first (`asks`), the download, and `last`, which is
 * `done` once it says so. */
export function StartTasks({ label, asks, phase, takes, last, done = null }: { label: string; asks: boolean; phase: HerePhase; takes: string; last: string; done?: ReactNode }) {
  const asking = phase === "asking";
  const installing = phase === "installing";
  return (
    <Tasks
      label={label}
      tasks={[
        ...(asking ? [{ state: "now" as const, text: "Choose Allow in the question on your screen" }] : asks ? [{ state: "done" as const, text: "Allowed" }] : []),
        asking
          ? { state: "next", text: "Download and install" }
          : installing
            ? { state: "now", text: `Downloading and installing, which takes ${takes}` }
            : { state: "done", text: "Downloaded and installed" },
        done ? { state: "done", text: done } : { state: asking || installing ? "next" : "now", text: last },
      ]}
    />
  );
}

function TaskMark({ state }: { state: TaskState }) {
  if (state === "done") return <Check aria-label="Done" className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />;
  if (state === "now") return <Loader2 aria-hidden className="mt-0.5 size-4 shrink-0 animate-spin text-cyan-700 dark:text-cyan-400" />;
  return (
    <span aria-hidden className="mt-0.5 flex size-4 shrink-0 items-center justify-center">
      <span className="size-1.5 rounded-full bg-muted-foreground/40" />
    </span>
  );
}

/** What stands in the way, in plain words, with what to do about it. */
export function Trouble({ title, children, actions }: { title: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <Callout tone="warn" role="alert" title={title} actions={actions}>
      {children}
    </Callout>
  );
}

export function TryAgain({ onClick, children = "Try again" }: { onClick: () => void; children?: ReactNode }) {
  return (
    <Button type="button" variant="outline" size="sm" className={STEP_BUTTON} onClick={onClick}>
      {children}
    </Button>
  );
}

/** The other ways, one step away: a line that opens them. Their content mounts when it is opened. */
export function OtherWays({ summary, open, onOpenChange, children }: { summary: string; open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-4">
      <Button type="button" variant="ghost" size="sm" aria-expanded={open} className={cn(STEP_BUTTON, "-ml-2.5 text-muted-foreground")} onClick={() => onOpenChange(!open)}>
        <ChevronRight aria-hidden className={cn("transition-transform", open && "rotate-90")} />
        {summary}
      </Button>
      {open ? children : null}
    </div>
  );
}
