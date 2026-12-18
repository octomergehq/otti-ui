/**
 * Where a continuation of a chat asks what it decides: the popover on the button
 * that was pressed, or a dialog for a control in a menu. No answer is chosen beforehand: where there are choices,
 * nothing is implicit.
 *
 * - One choice: its answers are buttons, and a click acts at once.
 * - Several: each is a group of options, none chosen, and the button confirms once every one has an answer.
 *
 * The choices of a continuation: whether the sessions stopped together with the chat continue too (`group`), what
 * becomes of the subagents an edit or a rollback leaves behind (`subagents`), and whether the conversation switches
 * back to the branch it was on at that node (`branch`). Stop asks its own (stop-agent-control.tsx).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Clock, Loader2, Play, RotateCcw, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { cascadeSessionActionLabel, cascadeStopKindLabel, type CascadeResumeSession } from "../../../shared/cascade-resume";
import {
  continuePlanAsks,
  type ChoiceSession,
  type ContinueChoicePlan,
  type ContinueChoices,
} from "../../../shared/session-choices";
import { choiceRefusalOf } from "../../../shared/chat-session-client";

export type ChoiceOption = {
  value: string;
  label: string;
  description?: ReactNode;
  disabled?: boolean;
  /** Why it is disabled. */
  title?: string;
};

export type ChoiceSection = {
  name: string;
  title: string;
  description?: ReactNode;
  /** The sessions it is about. */
  list?: ReactNode;
  options: ChoiceOption[];
};

/** What a panel's choices hold: each section's answer, and the extras' values (a confirmation). */
export type ChoiceAnswers = Record<string, string>;

/** A panel of choices: one choice's answers act at once; several are confirmed together. `extra` is further input an
 * answer needs (a confirmation that interrupted actions run again): while it isn't ready, nothing acts at once. */
export function ChoicePanel({
  heading,
  intro,
  sections,
  notes,
  extra,
  confirmLabel,
  busy,
  error,
  onConfirm,
  onCancel,
  inDialog = false,
}: {
  heading?: ReactNode;
  intro?: ReactNode;
  /** In a dialog, whose close button sits in the heading's corner. */
  inDialog?: boolean;
  sections: ChoiceSection[];
  /** Said whatever is chosen, such as a branch that no longer exists. */
  notes?: ReactNode;
  extra?: (answers: ChoiceAnswers, setAnswer: (name: string, value: string | undefined) => void) => { node: ReactNode; ready: boolean } | null;
  confirmLabel: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: (answers: ChoiceAnswers) => void;
  onCancel?: () => void;
}) {
  const [answers, setAnswers] = useState<ChoiceAnswers>({});
  const setAnswer = useCallback((name: string, value: string | undefined) => {
    setAnswers((current) => {
      const next = { ...current };
      if (value === undefined) delete next[name];
      else next[name] = value;
      return next;
    });
  }, []);
  const asked = sections.filter((section) => section.options.length);
  const immediate = asked.length === 1 && !notes;
  const extraState = extra?.(answers, setAnswer) ?? null;
  const complete = asked.every((section) => answers[section.name]) && (!extraState || extraState.ready);

  const choose = (section: ChoiceSection, option: ChoiceOption) => {
    const next = { ...answers, [section.name]: option.value };
    setAnswers(next);
    if (!immediate) return;
    const pending = extra?.(next, setAnswer);
    if (!pending || pending.ready) onConfirm(next);
  };

  return (
    <section className="min-w-0 space-y-3 p-3 [overflow-wrap:anywhere]" aria-label={typeof heading === "string" ? heading : "Choices"}>
      {heading || intro ? (
        <div className="space-y-1">
          {heading ? (
            <div className={cn("flex items-center justify-between gap-2", inDialog && "pr-8")}>
              <h3 className="text-sm font-medium text-foreground">{heading}</h3>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-label="Working" /> : null}
            </div>
          ) : null}
          {intro ? <p className="text-xs text-muted-foreground">{intro}</p> : null}
        </div>
      ) : null}
      {sections.map((section) => (
        <div key={section.name} className="min-w-0 space-y-1.5" role="group" aria-labelledby={`choice-${section.name}`}>
          <div className="space-y-0.5">
            <h4 id={`choice-${section.name}`} className="text-xs font-medium text-foreground">
              {section.title}
            </h4>
            {section.description ? <p className="text-[11px] text-muted-foreground">{section.description}</p> : null}
          </div>
          {section.list}
          {section.options.length ? (
            <div className={cn("grid min-w-0 gap-1.5", section.options.length === 2 && "sm:grid-cols-2")} role={immediate ? undefined : "radiogroup"}>
              {section.options.map((option) => {
                const selected = answers[section.name] === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role={immediate ? undefined : "radio"}
                    aria-checked={immediate ? undefined : selected}
                    disabled={busy || option.disabled}
                    title={option.title}
                    onClick={() => choose(section, option)}
                    className={cn(
                      "flex min-w-0 flex-col items-start gap-0.5 rounded-md border px-2.5 py-1.5 text-left transition-colors cursor-pointer",
                      "disabled:cursor-not-allowed disabled:opacity-50",
                      selected ? "border-primary bg-primary/10 text-foreground" : "border-border bg-background hover:bg-muted/60",
                    )}
                  >
                    <span className="flex w-full min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
                      {!immediate ? (
                        <span
                          aria-hidden
                          className={cn(
                            "flex h-3 w-3 shrink-0 items-center justify-center rounded-full border",
                            selected ? "border-primary" : "border-muted-foreground/50",
                          )}
                        >
                          {selected ? <span className="h-1.5 w-1.5 rounded-full bg-primary" /> : null}
                        </span>
                      ) : null}
                      <span className="min-w-0 truncate">{option.label}</span>
                    </span>
                    {option.description ? <span className="text-[11px] leading-snug text-muted-foreground">{option.description}</span> : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ))}
      {notes ? <div className="rounded-md border bg-muted/30 px-2.5 py-2 text-[11px] text-muted-foreground">{notes}</div> : null}
      {extraState?.node}
      {error ? (
        <p className="rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {!immediate || (extraState && !extraState.ready) || (immediate && answers[asked[0]?.name ?? ""] && extraState) ? (
        <div className="flex items-center justify-end gap-2 pt-0.5">
          {onCancel ? (
            <Button type="button" variant="ghost" size="sm" className="h-7 px-2.5 text-xs cursor-pointer" disabled={busy} onClick={onCancel}>
              Cancel
            </Button>
          ) : null}
          <Button type="button" size="sm" className="h-7 gap-1.5 px-3 text-xs cursor-pointer" disabled={busy || !complete} onClick={() => onConfirm(answers)}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
            {confirmLabel}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function choiceSessionName(session: Pick<ChoiceSession, "id" | "name" | "branchName">): string {
  return session.name?.trim() || session.branchName || session.id.slice(0, 8);
}

const STATE_LABELS: Record<string, string> = {
  queued: "Starting",
  running: "Working",
  waiting: "Waiting",
  blocked: "Paused",
  stopped: "Stopped",
  idle: "Idle",
};

/** The sessions a choice is about, one per line, indented by depth below the chat. */
export function ChoiceSessionList({ sessions, currentSessionId, label }: { sessions: ChoiceSession[]; currentSessionId?: string; label: string }) {
  const base = Math.min(...sessions.map((session) => session.depth), 1);
  return (
    <ul className="max-h-[24vh] min-w-0 overflow-y-auto rounded-md border bg-muted/20 py-1" aria-label={label}>
      {sessions.map((session) => (
        <li
          key={session.id}
          className={cn("flex min-w-0 items-center gap-1.5 py-1 pr-2 text-xs", session.id === currentSessionId && "bg-muted/70")}
          style={{ paddingLeft: `${0.5 + Math.max(0, session.depth - base) * 0.875}rem` }}
        >
          <span className="min-w-0 flex-1 truncate text-foreground" title={choiceSessionName(session)}>
            {choiceSessionName(session)}
          </span>
          {session.id === currentSessionId ? (
            <span className="shrink-0 rounded bg-background px-1 text-[10px] uppercase tracking-wide text-muted-foreground">this chat</span>
          ) : null}
          <span className="shrink-0 text-[11px] text-muted-foreground">{STATE_LABELS[session.state] ?? session.state}</span>
        </li>
      ))}
    </ul>
  );
}

function GroupActionIcon({ session }: { session: CascadeResumeSession }) {
  if (session.blocker) return <Square className="h-3 w-3 shrink-0 text-destructive" aria-hidden />;
  if (session.action === "resume") return <Play className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />;
  if (session.action === "restore_waiting") return <Clock className="h-3 w-3 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden />;
  return <RotateCcw className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />;
}

/** The sessions stopped together, with what continuing all of them does to each. */
export function GroupSessionList({ sessions, currentSessionId }: { sessions: CascadeResumeSession[]; currentSessionId?: string }) {
  return (
    <ul className="max-h-[24vh] min-w-0 overflow-y-auto rounded-md border bg-muted/20 py-1" aria-label="Sessions stopped together">
      {sessions.map((session) => {
        const name = session.name?.trim() || session.branchName || session.id.slice(0, 8);
        return (
          <li
            key={session.id}
            className={cn("py-1 pr-2 text-xs", session.id === currentSessionId && "bg-muted/70")}
            style={{ paddingLeft: `${0.5 + session.depth * 0.875}rem` }}
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <GroupActionIcon session={session} />
              <span className="min-w-0 flex-1 truncate text-foreground" title={name}>
                {name}
              </span>
              {session.id === currentSessionId ? (
                <span className="shrink-0 rounded bg-background px-1 text-[10px] uppercase tracking-wide text-muted-foreground">this chat</span>
              ) : null}
              <span className={cn("shrink-0 text-[11px]", session.blocker ? "font-medium text-destructive" : "text-muted-foreground")}>
                {session.blocker ? "Blocked" : cascadeSessionActionLabel(session.action)}
              </span>
            </div>
            {session.blocker ? <p className="mt-0.5 pl-4 text-[11px] text-destructive">{session.blocker}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** What starts the chat, for the words the choices use. */
export type ContinueTrigger = "send" | "edit" | "rollback" | "reply";

function branchStatusPhrase(status: string): string {
  switch (status) {
    case "archived":
      return "has been archived";
    case "archiving":
      return "is being archived";
    case "deleting":
      return "is being deleted";
    default:
      return "no longer exists";
  }
}

/** The sections a continuation's plan asks, and what is said whatever is chosen. */
export function continueChoiceSections(plan: ContinueChoicePlan, sessionId: string, trigger: ContinueTrigger): { sections: ChoiceSection[]; notes: ReactNode | null } {
  const sections: ChoiceSection[] = [];
  let notes: ReactNode | null = null;
  if (plan.subagents?.sessions.length) {
    const count = plan.subagents.sessions.length;
    sections.push({
      name: "subagents",
      title: trigger === "rollback" ? `Subagents started after this point (${count})` : `Subagents started after this message (${count})`,
      description: "This chat's new branch never started them.",
      list: <ChoiceSessionList sessions={plan.subagents.sessions} label="Subagents started after this point" />,
      options: [
        { value: "stop", label: count === 1 ? "Stop it" : "Stop them", description: "This chat isn't told, and their notices to it are dropped." },
        { value: "continue", label: count === 1 ? "Let it continue" : "Let them continue", description: "They keep working, or continue where they stopped, and report to this chat." },
      ],
    });
  }
  if (plan.branch) {
    const when = trigger === "rollback" ? "At that point" : "When this message was sent";
    if (plan.branch.branchStatus === "live") {
      sections.push({
        name: "branch",
        title: "Branch",
        description: (
          <>
            {when}, this conversation was on <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground break-all">{plan.branch.nodeBranch}</code>; it is on{" "}
            <code className="rounded bg-muted px-1 font-mono text-[11px] text-foreground break-all">{plan.branch.currentBranch}</code> now. Only the conversation's branch changes: commits and files stay as they are.
          </>
        ),
        options: [
          { value: "switch", label: `Switch back to ${plan.branch.nodeBranch}` },
          { value: "stay", label: `Stay on ${plan.branch.currentBranch}` },
        ],
      });
    } else {
      notes = (
        <>
          {when}, this conversation was on <code className="font-mono text-foreground break-all">{plan.branch.nodeBranch}</code>, which {branchStatusPhrase(plan.branch.branchStatus)}. It continues on{" "}
          <code className="font-mono text-foreground break-all">{plan.branch.currentBranch}</code>.
        </>
      );
    }
  }
  if (plan.group) {
    const count = plan.group.sessions.length;
    const blocked = plan.group.sessions.filter((session) => session.blocker);
    sections.push({
      name: "group",
      title: plan.group.kind ? `${cascadeStopKindLabel(plan.group.kind)}: ${count} sessions` : `${count} sessions stopped together`,
      description: `This chat was stopped together with ${count - 1 === 1 ? "another session" : `${count - 1} other sessions`} of its job.`,
      list: <GroupSessionList sessions={plan.group.sessions} currentSessionId={sessionId} />,
      options: [
        {
          value: "all",
          label: `Continue all ${count}`,
          description: "Each continues where it stopped, or goes back to waiting or to idle, and the notices that they stopped are removed.",
          disabled: !plan.group.canResumeAll,
          ...(blocked.length ? { title: `Resolve the blocked ${blocked.length === 1 ? "session" : "sessions"} first` } : {}),
        },
        { value: "this", label: trigger === "reply" ? "Only this chat" : "Only this chat", description: "The others stay stopped, and this chat reads that they did." },
      ],
    });
  }
  return { sections, notes };
}

/** The continuation's choices as the request names them. */
export function continueChoicesOf(plan: ContinueChoicePlan, answers: ChoiceAnswers): ContinueChoices {
  const group = answers.group === "all" || answers.group === "this" ? answers.group : undefined;
  const subagents = answers.subagents === "stop" || answers.subagents === "continue" ? answers.subagents : undefined;
  const branch = answers.branch === "switch" || answers.branch === "stay" ? answers.branch : undefined;
  return {
    ...(plan.group && group ? { group, ...(group === "all" ? { groupSessionIds: plan.group.sessions.map((session) => session.id) } : {}) } : {}),
    ...(plan.subagents?.sessions.length && subagents ? { subagents, subagentSessionIds: plan.subagents.sessions.map((session) => session.id) } : {}),
    ...(plan.branch && branch ? { branch } : {}),
    ...(answers.confirmReplay === "yes" ? { confirmPendingToolReplay: true as const } : {}),
  };
}

/** The confirmation that interrupted actions run again, when an answer continues sessions that need it. */
function replayExtra(plan: ContinueChoicePlan) {
  return (answers: ChoiceAnswers, setAnswer: (name: string, value: string | undefined) => void) => {
    const tools = [
      ...(answers.group === "all" && plan.group?.requiresToolReplayConfirmation ? plan.group.sessions.flatMap((session) => session.pendingToolNames ?? []) : []),
      ...(answers.subagents === "continue" && plan.subagents?.requiresToolReplayConfirmation ? plan.subagents.pendingToolNames : []),
    ];
    const needed = (answers.group === "all" && plan.group?.requiresToolReplayConfirmation) || (answers.subagents === "continue" && plan.subagents?.requiresToolReplayConfirmation);
    if (!needed) return null;
    return {
      ready: answers.confirmReplay === "yes",
      node: (
        <label className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-800 dark:text-amber-200 cursor-pointer">
          <input
            type="checkbox"
            checked={answers.confirmReplay === "yes"}
            onChange={(event) => setAnswer("confirmReplay", event.target.checked ? "yes" : undefined)}
            className="mt-0.5 rounded border-amber-500/50"
          />
          <span>Run interrupted actions again{tools.length ? ` (${[...new Set(tools)].join(", ")})` : ""}: they may have partly completed before they stopped.</span>
        </label>
      ),
    };
  };
}

/** The panel of a continuation's choices. */
export function ContinueChoicePanel({
  plan,
  sessionId,
  trigger,
  confirmLabel,
  busy,
  error,
  onConfirm,
  onCancel,
  inDialog,
}: {
  plan: ContinueChoicePlan;
  sessionId: string;
  trigger: ContinueTrigger;
  confirmLabel: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: (choices: ContinueChoices) => void;
  onCancel?: () => void;
  inDialog?: boolean;
}) {
  const { sections, notes } = useMemo(() => continueChoiceSections(plan, sessionId, trigger), [plan, sessionId, trigger]);
  const extra = useMemo(() => replayExtra(plan), [plan]);
  return (
    <ChoicePanel
      inDialog={inDialog}
      heading={trigger === "rollback" ? "Continue from here" : trigger === "edit" ? "Send the edited message" : "Continue this chat"}
      sections={sections}
      notes={notes}
      extra={extra}
      confirmLabel={confirmLabel}
      busy={busy}
      error={error}
      onConfirm={(answers) => onConfirm(continueChoicesOf(plan, answers))}
      onCancel={onCancel}
    />
  );
}

/**
 * A control that continues the chat and asks first when continuing it is a choice: `anchor` is the control (the
 * popover opens on it), `open`/`plan` are controlled by the caller, which decides when to ask (its preview, or a
 * refusal that brought the choices).
 */
export function ContinueChoicePopover({
  open,
  onOpenChange,
  plan,
  sessionId,
  trigger,
  confirmLabel,
  busy,
  error,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: ContinueChoicePlan | null;
  sessionId: string;
  trigger: ContinueTrigger;
  confirmLabel: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: (choices: ContinueChoices) => void;
  children: ReactNode;
}) {
  return (
    <Popover open={open && !!plan} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <PopoverAnchor asChild>{children}</PopoverAnchor>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        collisionPadding={8}
        className="w-[min(26rem,calc(100vw-1rem))] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto overscroll-contain p-0"
        // Nothing is chosen beforehand: focus the popover, never one of its answers, so the Enter that sent can't choose.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
        tabIndex={-1}
      >
        {plan ? (
          <ContinueChoicePanel
            plan={plan}
            sessionId={sessionId}
            trigger={trigger}
            confirmLabel={confirmLabel}
            busy={busy}
            error={error}
            onConfirm={onConfirm}
            onCancel={() => onOpenChange(false)}
          />
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

/**
 * For a control in a menu or a form (a rollback, a reply to the agent's questions, a queued message sent now): ask the
 * continuation's choices in a dialog, then act. `ask` resolves with the choices, `{}` when nothing is asked, or null
 * when the user cancelled.
 */
export function useContinueChoiceDialog() {
  const [pending, setPending] = useState<{
    plan: ContinueChoicePlan;
    sessionId: string;
    trigger: ContinueTrigger;
    confirmLabel: string;
    resolve: (choices: ContinueChoices | null) => void;
  } | null>(null);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  useEffect(() => () => pendingRef.current?.resolve(null), []);

  const ask = useCallback(
    (plan: ContinueChoicePlan, options: { sessionId: string; trigger: ContinueTrigger; confirmLabel: string }): Promise<ContinueChoices | null> => {
      if (!continuePlanAsks(plan)) return Promise.resolve({});
      return new Promise((resolve) => {
        pendingRef.current?.resolve(null);
        setPending({ plan, ...options, resolve });
      });
    },
    [],
  );
  const settle = (choices: ContinueChoices | null) => {
    const current = pendingRef.current;
    if (!current) return;
    setPending(null);
    current.resolve(choices);
  };

  const dialog = (
    <Dialog open={!!pending} onOpenChange={(open) => !open && settle(null)}>
      <DialogContent
        className="max-h-[85vh] min-w-0 overflow-y-auto p-0 sm:max-w-md [&>*]:min-w-0"
        // Nothing is chosen beforehand: focus the dialog, never one of its answers.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Continue this chat</DialogTitle>
          <DialogDescription>Choose what continuing this chat does.</DialogDescription>
        </DialogHeader>
        {pending ? (
          <ContinueChoicePanel
            inDialog
            plan={pending.plan}
            sessionId={pending.sessionId}
            trigger={pending.trigger}
            confirmLabel={pending.confirmLabel}
            onConfirm={(choices) => settle(choices)}
            onCancel={() => settle(null)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
  return { ask, dialog };
}

/**
 * An input that continues the chat from a control without room for a popover (the questions dock's Continue, an
 * environment request's Save, a queued message's Send now, a draft's Send, an MCP App's message): it is sent as it is,
 * and when the server refuses it for a choice it left open (nothing happened), the choice is asked in a dialog and the
 * input is sent again with the answer. Resolves false when the user cancelled the dialog.
 */
export function useContinueWithChoices(sessionId: string | undefined) {
  const { ask, dialog } = useContinueChoiceDialog();
  const run = useCallback(
    async (action: (choices?: ContinueChoices) => Promise<unknown>, options: { trigger: ContinueTrigger; confirmLabel: string }): Promise<boolean> => {
      try {
        await action(undefined);
        return true;
      } catch (error) {
        const refusal = choiceRefusalOf(error);
        if (!refusal || "workingSubagents" in refusal.choices || !sessionId) throw error;
        const choices = await ask(refusal.choices, { sessionId, ...options });
        if (!choices) return false;
        await action(choices);
        return true;
      }
    },
    [ask, sessionId],
  );
  return { run, ask, dialog };
}
