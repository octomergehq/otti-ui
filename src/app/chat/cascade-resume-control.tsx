/**
 * Resume of a chat that was stopped together with other sessions: the banner's
 * Resume opens this popover, where the choice is made, never a default.
 *
 * - **Resume all**: every session stopped with this chat (a cascading model failure, a family Stop or a database
 *   restore) continues together, as Cascade resume did: the list shows each session, indented in job-tree order, with
 *   what it does (resumes, back to waiting, back to idle), the stop notices it removes, an optional switch-all model
 *   override and the confirmation of interrupted actions. The override applies to every session that resumes without
 *   queued messages, so it offers only the models every one of them may run on (cli-availability.ts): a CLI agent of
 *   Your agents continues only its own session. A note says which agents it leaves out and why.
 * - **Only this chat**: the banner's own Resume, on the model and worker it shows; the others stay stopped, and this
 *   chat reads that they did.
 */
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Layers, Loader2, Play } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { ModelSelection } from "../../../shared/model-selection";
import type { CascadeResumePlan, CascadeResumeSession } from "../../../shared/cascade-resume";
import type { ContinueChoicePlan, ContinueChoices } from "../../../shared/session-choices";
import { choiceRefusalOf } from "../../../shared/chat-session-client";
import { resolveModelSelection, type ModelProviders } from "./model-selection";
import { ModelSelector } from "./model-selector";
import { usePopoverRoom } from "./popover-room";
import { cliModelNoteForAll, scopeProvidersToBindings } from "./cli-availability";
import { GroupSessionList } from "./session-choices-ui";

/** What a Resume of this chat asks: the sessions stopped together with it (`plan.group`), read again while the chat
 * offers Resume. */
export function useChatResumeChoices(readContinueChoices: ((input: "resume") => Promise<ContinueChoicePlan>) | undefined, sessionId: string | undefined, enabled: boolean) {
  const query = useQuery({
    queryKey: ["chatContinueChoices", sessionId ?? "", "resume"],
    queryFn: () => readContinueChoices!("resume"),
    enabled: !!sessionId && !!readContinueChoices && enabled,
    staleTime: 5_000,
  });
  return { plan: query.data?.group ?? undefined, refetch: query.refetch, isFetching: query.isFetching };
}

function sessionDisplayName(session: CascadeResumeSession): string {
  const name = session.name?.trim();
  if (name) return name;
  if (session.branchName) return session.branchName;
  return session.id.slice(0, 8);
}

function summarizePlan(plan: CascadeResumePlan): string {
  const resuming = plan.sessions.filter((s) => s.action === "resume").length;
  const waiting = plan.sessions.filter((s) => s.action === "restore_waiting").length;
  const idle = plan.sessions.filter((s) => s.action === "restore_idle").length;
  const parts: string[] = [];
  if (resuming > 0) parts.push(`resumes ${resuming} ${resuming === 1 ? "session" : "sessions"}`);
  if (waiting > 0) parts.push(`returns ${waiting} to waiting`);
  if (idle > 0) parts.push(`returns ${idle} to idle`);
  if (plan.removedStopNoticesCount > 0) {
    parts.push(`deletes ${plan.removedStopNoticesCount} stop ${plan.removedStopNoticesCount === 1 ? "notice" : "notices"}`);
  }
  if (!parts.length) return "Resume all continues them together.";
  const joined = parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
  return `Resume all ${joined}.`;
}

export interface CascadeResumeControlProps {
  sessionId: string;
  plan: CascadeResumePlan;
  refetch: () => Promise<unknown>;
  isFetching: boolean;
  /** Every model the account offers here: Switch all offers those every session it switches may run on. */
  modelProviders: ModelProviders;
  defaultModelSelection?: ModelSelection;
  disabled?: boolean;
  /** The banner's Resume of this chat alone, on the model and worker it shows; absent when this chat can't resume alone. */
  onResumeThis?: () => void;
  /** Resume every session of the group, with Switch all's model if chosen. */
  resumeAll: (choices: ContinueChoices, selection: ModelSelection | undefined, outcome: { onAccepted: () => void; onRefused: (error: unknown) => void }) => void;
  /** Label of the trigger: "Resume", or what the banner's Resume says. */
  label?: string;
}

export function CascadeResumeControl({
  sessionId,
  plan,
  refetch,
  isFetching,
  modelProviders,
  defaultModelSelection,
  disabled,
  onResumeThis,
  resumeAll,
  label = "Resume",
}: CascadeResumeControlProps) {
  const [open, setOpen] = useState(false);
  const [modelMode, setModelMode] = useState<"keep" | "override">("keep");
  const [overrideSelection, setOverrideSelection] = useState<ModelSelection | undefined>(defaultModelSelection);
  const [replayConfirmed, setReplayConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const room = usePopoverRoom(open);

  const sessionIdsKey = useMemo(() => plan.sessions.map((s) => s.id).join(","), [plan.sessions]);
  const hasAnyQueuedMessages = useMemo(() => plan.sessions.some((s) => s.hasQueuedMessages), [plan.sessions]);
  const replaySessions = useMemo(() => plan.sessions.filter((s) => s.requiresToolReplayConfirmation), [plan.sessions]);
  const allReplayTools = useMemo(
    () => [...new Set(replaySessions.flatMap((s) => s.pendingToolNames ?? []))],
    [replaySessions],
  );

  // Reset confirmation and errors whenever the popover closes or the group's membership changes.
  useEffect(() => {
    if (!open) {
      setModelMode("keep");
      setOverrideSelection(defaultModelSelection);
      setReplayConfirmed(false);
      setSubmitError(null);
    }
  }, [open, defaultModelSelection]);

  useEffect(() => {
    setReplayConfirmed(false);
  }, [sessionIdsKey]);

  // Switch all applies to the sessions that resume without queued messages (queued messages keep the models they were
  // sent with): it offers the models every one of them may run on, and says which agents it leaves out and why.
  const switchedSessions = useMemo(() => plan.sessions.filter((s) => !s.hasQueuedMessages && s.action !== "restore_idle"), [plan.sessions]);
  const switchProviders = useMemo(
    () => scopeProvidersToBindings(modelProviders, switchedSessions.map((s) => s.cliBinding)),
    [modelProviders, switchedSessions],
  );
  const switchNote = useMemo(
    () => cliModelNoteForAll(modelProviders, switchedSessions.map((s) => ({ name: s.id === sessionId ? "this chat" : sessionDisplayName(s), binding: s.cliBinding }))),
    [modelProviders, sessionId, switchedSessions],
  );
  const canSwitch = switchProviders.providers.length > 0;
  // Sessions that changed since Switch all was chosen may leave it nothing to offer: each keeps its own model then.
  useEffect(() => {
    if (!canSwitch) setModelMode("keep");
  }, [canSwitch]);
  // The chosen model as the sessions may run it, else the first they may.
  const switchSelection = useMemo(() => {
    if (!canSwitch) return undefined;
    return resolveModelSelection(switchProviders, overrideSelection ?? defaultModelSelection ?? {}) ?? undefined;
  }, [canSwitch, defaultModelSelection, overrideSelection, switchProviders]);
  const effectiveSelection = modelMode === "override" ? switchSelection : undefined;
  const canResumeAll =
    !isSubmitting &&
    !disabled &&
    plan.available &&
    plan.canResumeAll &&
    (!plan.requiresToolReplayConfirmation || replayConfirmed) &&
    (modelMode === "keep" || !!effectiveSelection);

  const handleResumeAll = () => {
    if (!canResumeAll) return;
    setIsSubmitting(true);
    setSubmitError(null);
    resumeAll(
      {
        group: "all",
        groupSessionIds: plan.sessions.map((s) => s.id),
        ...(plan.requiresToolReplayConfirmation && replayConfirmed ? { confirmPendingToolReplay: true as const } : {}),
      },
      effectiveSelection,
      {
        onAccepted: () => {
          setIsSubmitting(false);
          setOpen(false);
          void queryClient.invalidateQueries({ queryKey: ["chatContinueChoices"] });
          void queryClient.invalidateQueries({ queryKey: ["getChatSessionJob"] });
          void queryClient.invalidateQueries({ queryKey: ["getProjectChats"] });
          void queryClient.invalidateQueries({ queryKey: ["getRecentChats"] });
          void queryClient.invalidateQueries({ queryKey: ["getWorkspaceSessions"] });
        },
        onRefused: (error) => {
          setIsSubmitting(false);
          // The sessions changed since this list was shown: show them as they are now.
          const refusal = choiceRefusalOf(error);
          setSubmitError(refusal ? refusal.error : apiErrorMessage(error, "Could not resume all sessions"));
          void refetch();
        },
      },
    );
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next && isSubmitting) return;
        setOpen(next);
        if (next) void refetch();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          ref={room.anchorRef}
          type="button"
          size="sm"
          disabled={disabled || isSubmitting}
          className="h-6 gap-1 px-2 text-xs cursor-pointer"
          aria-haspopup="dialog"
        >
          <Layers className="h-3 w-3" aria-hidden />
          <span>{label}</span>
          <ChevronDown className="h-3 w-3 opacity-80" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        collisionPadding={room.collisionPadding}
        className="w-[min(24rem,calc(100vw-1rem))] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto overscroll-contain p-0"
        // Nothing is chosen beforehand: focus the popover, never one of its answers.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
        tabIndex={-1}
      >
        <section className="min-w-0 space-y-2.5 p-3 [overflow-wrap:anywhere]" aria-labelledby="resume-choice-heading">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h3 id="resume-choice-heading" className="text-sm font-medium text-foreground">
                Resume {plan.sessions.length} sessions stopped together?
              </h3>
              {isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-label="Updating" /> : null}
            </div>
            <p className="text-xs text-muted-foreground">
              {summarizePlan(plan)}
              {onResumeThis ? " Only this chat leaves the others stopped, and this chat reads that they did." : ""}
            </p>
          </div>

          <GroupSessionList sessions={plan.sessions} currentSessionId={sessionId} />

          {modelProviders.providers.length > 0 && defaultModelSelection ? (
            <div className="space-y-1.5 rounded-md border bg-muted/15 px-2.5 py-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-foreground">Models for Resume all</span>
                <div className="inline-flex rounded-md border bg-background p-0.5 text-[11px]">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setModelMode("keep")}
                    className={cn(
                      "rounded px-2 py-0.5 transition-colors cursor-pointer",
                      modelMode === "keep" ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Keep current
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting || !canSwitch}
                    title={canSwitch ? undefined : `No model can continue every session here. ${switchNote ?? ""}`.trim()}
                    onClick={() => {
                      setModelMode("override");
                      if (!overrideSelection) setOverrideSelection(defaultModelSelection);
                    }}
                    className={cn(
                      "rounded px-2 py-0.5 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
                      modelMode === "override" ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Switch all
                  </button>
                </div>
              </div>
              {modelMode === "override" && effectiveSelection ? (
                <div className="space-y-1">
                  <ModelSelector
                    providers={switchProviders}
                    selection={effectiveSelection}
                    onSelect={setOverrideSelection}
                    disabled={isSubmitting}
                    label="Model for Resume all"
                    popoverLabel="Model and effort for all sessions stopped together"
                    footerNote="applies to all sessions stopped together"
                    note={switchNote}
                  />
                  {switchNote ? <p className="text-[11px] text-muted-foreground">{switchNote}</p> : null}
                  {hasAnyQueuedMessages ? (
                    <p className="text-[11px] text-muted-foreground">
                      Chats with queued messages keep the model their queued messages were sent with.
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  Each session continues on its own model and worker.
                  {!canSwitch && switchNote ? ` No model can continue every session here: ${switchNote}` : ""}
                </p>
              )}
            </div>
          ) : null}

          {plan.requiresToolReplayConfirmation ? (
            <label className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-800 dark:text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={replayConfirmed}
                onChange={(event) => setReplayConfirmed(event.target.checked)}
                disabled={isSubmitting}
                className="mt-0.5 rounded border-amber-500/50"
              />
              <span>
                Resume all re-runs interrupted actions ({allReplayTools.join(", ")}) in{" "}
                {replaySessions.length === 1 ? sessionDisplayName(replaySessions[0]!) : `${replaySessions.length} sessions`}: confirm.
              </span>
            </label>
          ) : null}

          {!plan.canResumeAll ? (
            <p className="text-xs text-destructive">
              Resolve the blocked {plan.sessions.filter((s) => s.blocker).length === 1 ? "session" : "sessions"} above before resuming all of them.
            </p>
          ) : null}

          {submitError ? (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive" role="alert">
              {submitError}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-0.5">
            {onResumeThis ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs cursor-pointer"
                disabled={isSubmitting || disabled}
                onClick={() => {
                  setOpen(false);
                  onResumeThis();
                }}
              >
                Only this chat
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1.5 px-3 text-xs cursor-pointer"
              disabled={!canResumeAll}
              onClick={handleResumeAll}
            >
              {isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Play className="h-3 w-3" aria-hidden />}
              <span>Resume all ({plan.sessions.length})</span>
            </Button>
          </div>
        </section>
      </PopoverContent>
    </Popover>
  );
}
