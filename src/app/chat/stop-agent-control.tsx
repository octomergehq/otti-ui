/**
 * The composer's Stop.
 *
 * Stop stops at once when stopping is no choice: a chat without working subagents whose parent (if any) is not to be
 * told or not. Otherwise it opens a popover where the choice is made, never a default:
 * - A main chat with working subagents: **Stop all** (this chat and its subagents) or **Stop only this chat** (its
 *   subagents keep working and report to it).
 * - A subagent: **The whole job** (every agent of the conversation this chat belongs to, listed from its main chat
 *   down; the Stop goes to the main chat), or **Only this agent**: whether its own working subagents stop too, and
 *   whether the agent that started it is told (with the user's reason) or the Stop is a quiet pause it isn't told of.
 *
 * What a Stop asks comes from `GET …/stop-choices`; a refusal for a choice that appeared meanwhile opens the popover
 * with the server's answer. The choice stays in view like the composer's other menus (popover-room.ts): never
 * taller than the room above Stop, it scrolls.
 */
import { useMemo, useState, type ComponentProps } from "react";
import { Loader2, Square } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { sessionExecutionOf, sessionStatusIndicator } from "../../../shared/session-execution";
import { STOP_REASON_MAX_CHARS, type ChatStopOptions } from "../../../shared/session-stop";
import { openStopChoices, type ParentChoice, type StopChoicePlan, type SubagentChoice } from "../../../shared/session-choices";
import { choiceRefusalOf } from "../../../shared/chat-session-client";
import { getMobileChatHeaderSessionName } from "@/app/components/MobileChatHeader";
import { SessionStatusIcon } from "@/app/components/SessionExecutionIndicator";
import { buildSessionFamilies } from "@/app/components/session-family";
import { usePopoverRoom } from "./popover-room";
import { ChoiceSessionList } from "./session-choices-ui";

const STOP_TITLE = "Stop the agent. Processes it and its sub-agents started keep running; stop them in the list above the input.";

/** The job of the chat open here: its conversation's sessions, main chat first. */
export function useChatJob(sessionId: string | undefined) {
  const query = api.getChatSessionJob.useQuery({
    queryKey: ["getChatSessionJob", sessionId ?? ""],
    queryData: { params: { sessionId: sessionId ?? "" } },
    enabled: !!sessionId,
    staleTime: 10_000,
  });
  return { job: query.data?.status === 200 ? query.data.payload : undefined, refetch: query.refetch, isFetching: query.isFetching };
}
type JobSession = NonNullable<ReturnType<typeof useChatJob>["job"]>["sessions"][number];

const StopButton = ({ onClick, busy, ...props }: { onClick?: () => void; busy?: boolean } & ComponentProps<typeof Button>) => (
  <Button onClick={onClick} variant="destructive" size="sm" className="h-7 px-3 rounded-md cursor-pointer" title={STOP_TITLE} aria-label="Stop agent" {...props}>
    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Square className="h-3.5 w-3.5" />}
  </Button>
);

/** Whether stopping asks anything. */
function stopAsks(plan: StopChoicePlan): boolean {
  return plan.workingSubagents.length > 0 || !!plan.parent || plan.rootSessionId !== plan.sessionId;
}

const atWork = (plan: StopChoicePlan) => plan.workingSubagents.filter((session) => ["queued", "running", "waiting", "blocked"].includes(session.state));

export function StopAgentControl({
  sessionId,
  onStop,
  readStopChoices,
  offerWholeJob = true,
}: {
  sessionId?: string;
  /** Stops with the choices made; rejects when the Stop was refused. */
  onStop: (options?: ChatStopOptions) => Promise<unknown> | void;
  /** What a Stop of this chat asks (its own route, or a teammate's). Without it nothing is asked: a chat that has no
   * conversation yet. */
  readStopChoices?: () => Promise<StopChoicePlan>;
  /** Offer to stop the whole job from a subagent's chat (the owner's chat; a teammate's composer reaches only this chat). */
  offerWholeJob?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refusedPlan, setRefusedPlan] = useState<StopChoicePlan | null>(null);
  const [subagents, setSubagents] = useState<SubagentChoice | undefined>();
  const [parent, setParent] = useState<ParentChoice | undefined>();
  const [reason, setReason] = useState("");
  const room = usePopoverRoom(open);
  const choicesQuery = useQuery({
    queryKey: ["chatStopChoices", sessionId ?? ""],
    queryFn: () => readStopChoices!(),
    enabled: !!sessionId && !!readStopChoices,
    staleTime: 3_000,
  });
  const plan = refusedPlan ?? choicesQuery.data ?? null;
  const subagentChat = !!plan && plan.rootSessionId !== plan.sessionId;
  const { job, refetch: refetchJob, isFetching: jobFetching } = useChatJob(offerWholeJob && subagentChat ? sessionId : undefined);
  const families = useMemo(() => buildSessionFamilies<JobSession>(job?.sessions ?? []), [job]);

  const reset = () => {
    setOpen(false);
    setError(null);
    setRefusedPlan(null);
    setSubagents(undefined);
    setParent(undefined);
    setReason("");
  };

  const stop = async (options: ChatStopOptions) => {
    setBusy(true);
    setError(null);
    try {
      await onStop(options);
      reset();
    } catch (cause) {
      const refusal = choiceRefusalOf(cause);
      if (refusal && "workingSubagents" in refusal.choices) {
        // A choice appeared meanwhile (a subagent started): ask it.
        setRefusedPlan(refusal.choices);
        setOpen(true);
      } else {
        setError(cause instanceof Error ? cause.message : "Could not stop the agent");
        if (!open) reset();
      }
    } finally {
      setBusy(false);
    }
  };

  const onStopClick = async () => {
    if (!sessionId || !readStopChoices) return void stop({});
    if (open) return setOpen(false);
    // A fresh answer stops at once; an older one is read again first (a refusal still asks what appeared since).
    let current = plan;
    if (!current || choicesQuery.isStale) {
      setBusy(true);
      try {
        current = (await choicesQuery.refetch()).data ?? plan;
      } finally {
        setBusy(false);
      }
    }
    if (!current || !stopAsks(current)) return void stop({});
    setRefusedPlan(null);
    setOpen(true);
    if (offerWholeJob && current.rootSessionId !== current.sessionId) void refetchJob();
  };

  const working = plan ? atWork(plan) : [];
  const subagentCount = working.length || (plan?.workingSubagents.length ?? 0);
  const parentName = plan?.parent ? plan.parent.name?.trim() || "the agent that started it" : null;
  const thisAgentReady = !!plan && openStopChoices(plan, { ...(subagents ? { subagents } : {}), ...(parent ? { parent } : {}) }).length === 0;
  const tree: Array<{ row: JobSession; depth: number }> = [];
  if (job) {
    const root = job.sessions.find((row) => row.id === job.rootSessionId);
    const visit = (row: JobSession, depth: number) => {
      tree.push({ row, depth });
      for (const child of families.childrenOf(row.id)) visit(child, depth + 1);
    };
    if (root) visit(root, 0);
  }

  return (
    <Popover
      open={open && !!plan}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) setOpen(true);
        else reset();
      }}
    >
      <PopoverAnchor asChild>
        <StopButton ref={room.anchorRef} busy={busy && !open} aria-haspopup="dialog" onClick={() => void onStopClick()} />
      </PopoverAnchor>
      <PopoverContent
        side="top"
        align="end"
        collisionPadding={room.collisionPadding}
        className="max-h-[var(--radix-popover-content-available-height)] w-[min(24rem,calc(100vw-1.5rem))] overflow-y-auto p-0"
        aria-label="What to stop"
        // Nothing is chosen beforehand: focus the popover, never one of its answers,
        // so an Enter that opened it can't also choose.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
        tabIndex={-1}
      >
        {plan && !subagentChat ? (
          // A main chat with working subagents: whether they stop too.
          <section className="space-y-2 p-3" aria-labelledby="stop-main-heading">
            <h3 id="stop-main-heading" className="text-sm font-medium">
              Stop this chat
            </h3>
            <p className="text-xs text-muted-foreground">
              {subagentCount === 1 ? "1 sub-agent works under it." : `${subagentCount} sub-agents work under it.`}
            </p>
            <ChoiceSessionList sessions={plan.workingSubagents} label="Sub-agents at work" />
            <div className="grid gap-1.5 sm:grid-cols-2">
              <Button type="button" variant="destructive" size="sm" className="h-auto min-h-7 min-w-0 flex-col items-start gap-0.5 whitespace-normal px-2.5 py-1.5 text-left text-xs" disabled={busy}
                onClick={() => void stop({ subagents: "stop" })}>
                <span className="flex items-center gap-1.5 font-medium"><Square className="h-3 w-3" />Stop all</span>
                <span className="text-[11px] font-normal opacity-90">This chat and its sub-agents</span>
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-auto min-h-7 min-w-0 flex-col items-start gap-0.5 whitespace-normal px-2.5 py-1.5 text-left text-xs" disabled={busy}
                onClick={() => void stop({ subagents: "continue" })}>
                <span className="font-medium">Stop only this chat</span>
                <span className="text-[11px] font-normal text-muted-foreground">Its sub-agents keep working and report to it</span>
              </Button>
            </div>
            {error ? <p className="text-xs text-destructive" role="alert">{error}</p> : null}
          </section>
        ) : plan ? (
          <>
            {offerWholeJob ? (
              <section className="space-y-2 p-3" aria-labelledby="stop-job-heading">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 id="stop-job-heading" className="text-sm font-medium">
                    The whole job
                  </h3>
                  {jobFetching ? <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" aria-label="Updating" /> : null}
                </div>
                <p className="text-xs text-muted-foreground">Every agent working on it stops, from its main chat down.</p>
                {tree.length ? (
                  <ul className="max-h-[28vh] overflow-y-auto rounded-md border bg-muted/20 py-1" aria-label="Agents of this job">
                    {tree.map(({ row, depth }) => {
                      // What each agent does: a draft is not the agent's to stop.
                      const indicator = sessionStatusIndicator({ ...sessionExecutionOf(row), draft: false });
                      const current = row.id === sessionId;
                      return (
                        <li
                          key={row.id}
                          className={cn("flex min-w-0 items-center gap-1.5 py-1 pr-2 text-xs", current && "bg-muted/70")}
                          style={{ paddingLeft: `${0.5 + depth * 0.875}rem` }}
                          aria-current={current ? "true" : undefined}
                        >
                          <SessionStatusIcon
                            indicator={indicator}
                            className="h-3 w-3"
                            fallback={<span className="flex h-3 w-3 shrink-0 items-center justify-center" aria-hidden><span className="h-1 w-1 rounded-full bg-muted-foreground/50" /></span>}
                          />
                          <span className={cn("min-w-0 flex-1 truncate", current && "font-medium")} title={getMobileChatHeaderSessionName(row)}>
                            {getMobileChatHeaderSessionName(row)}
                          </span>
                          {current ? <span className="shrink-0 rounded bg-background px-1 text-[10px] uppercase tracking-wide text-muted-foreground">this chat</span> : null}
                          <span className="shrink-0 text-[11px] text-muted-foreground">{indicator.label}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                <div className="flex justify-end">
                  <Button type="button" variant="destructive" size="sm" className="h-7 gap-1.5 px-3 text-xs" disabled={busy}
                    onClick={() => void stop({ jobRootSessionId: plan.rootSessionId })}>
                    <Square className="h-3 w-3" />
                    Stop all
                  </Button>
                </div>
              </section>
            ) : null}
            <section className={cn("space-y-2 p-3", offerWholeJob && "border-t")} aria-labelledby="stop-agent-heading">
              <h3 id="stop-agent-heading" className="text-sm font-medium">
                Only this agent
              </h3>
              {plan.workingSubagents.length ? (
                <div className="space-y-1.5" role="radiogroup" aria-label="Its sub-agents">
                  <p className="text-xs text-muted-foreground">{subagentCount === 1 ? "1 sub-agent works under it:" : `${subagentCount} sub-agents work under it:`}</p>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    <StopOption selected={subagents === "stop"} onSelect={() => setSubagents("stop")} label="They stop too" disabled={busy} />
                    <StopOption selected={subagents === "continue"} onSelect={() => setSubagents("continue")} label="They keep working" disabled={busy} />
                  </div>
                </div>
              ) : null}
              {plan.parent ? (
                <div className="space-y-1.5" role="radiogroup" aria-label="The agent that started it">
                  <p className="text-xs text-muted-foreground">
                    The agent that started it, <span className="font-medium text-foreground">{parentName}</span>:
                  </p>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    <StopOption selected={parent === "tell"} onSelect={() => setParent("tell")} label="Tell it" description="With your reason, if you give one" disabled={busy} />
                    <StopOption selected={parent === "quiet"} onSelect={() => setParent("quiet")} label="Pause quietly" description="It isn't told; it may still continue this agent" disabled={busy} />
                  </div>
                </div>
              ) : null}
              {plan.parent && parent === "tell" ? (
                <Textarea
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && thisAgentReady) {
                      event.preventDefault();
                      void stop({ reason, ...(subagents ? { subagents } : {}), parent: "tell" });
                    }
                  }}
                  maxLength={STOP_REASON_MAX_CHARS}
                  rows={2}
                  placeholder="Reason (optional)"
                  aria-label="Reason for the agent that started this one (optional)"
                  className="min-h-14 resize-none text-xs md:text-xs"
                />
              ) : null}
              {error ? <p className="text-xs text-destructive" role="alert">{error}</p> : null}
              <div className="flex justify-end">
                <Button type="button" variant="destructive" size="sm" className="h-7 gap-1.5 px-3 text-xs" disabled={busy || !thisAgentReady}
                  onClick={() => void stop({ ...(parent === "tell" ? { reason } : {}), ...(subagents ? { subagents } : {}), ...(parent ? { parent } : {}) })}>
                  {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Square className="h-3 w-3" />}
                  Stop this agent
                </Button>
              </div>
            </section>
          </>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function StopOption({ selected, onSelect, label, description, disabled }: { selected: boolean; onSelect: () => void; label: string; description?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex min-w-0 flex-col items-start gap-0.5 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
        selected ? "border-destructive bg-destructive/10" : "border-border bg-background hover:bg-muted/60",
      )}
    >
      <span className="flex items-center gap-1.5 font-medium text-foreground">
        <span aria-hidden className={cn("flex h-3 w-3 shrink-0 items-center justify-center rounded-full border", selected ? "border-destructive" : "border-muted-foreground/50")}>
          {selected ? <span className="h-1.5 w-1.5 rounded-full bg-destructive" /> : null}
        </span>
        {label}
      </span>
      {description ? <span className="text-[11px] leading-snug text-muted-foreground">{description}</span> : null}
    </button>
  );
}
