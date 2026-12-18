/**
 * The questions dock's panel as a team member reads a shared session: the
 * agent's open questions as the owner's dock shows them (questions-panel.tsx), read-only. One question at a time under
 * the same bar, each with every option, its description and the agent's recommendation, and Other where one option is
 * chosen, drawn as View questions draws them (asked-questions-dialog.tsx); Back, Next and the bar's segments move
 * between them. Nothing here chooses, writes, attaches, dismisses or sends anything, and nothing is kept: what the
 * owner picks stays in their own browser until they send it, so the reader sees the questions as the agent asked them,
 * and the foot says who answers (`note`).
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Eye, MessageCircleQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AIQuestion } from "../../../shared/conversation";
import { AskedQuestion } from "./asked-questions-dialog";
import type { QuestionResponses } from "./interactive-draft-storage";
import { COMPACT_BUTTON, DOCK_FOOT_CLASS, DOCK_HEAD_CLASS, DOCK_PANEL_CLASS, DOCK_TITLE_CLASS, DockMinimizeButton, DockSteps, dockHeadMinimizeProps, StepBar } from "./questions-panel";

/** A reader answers nothing: the bar's segments stay empty. */
const NO_RESPONSES: QuestionResponses = {};
/** The options as the answering panel lays them out: two columns in a wide dock. */
const OPTIONS_CLASS = "grid gap-2 @xl/dock:grid-cols-2";

export function ReadOnlyQuestionsPanel({
  questions,
  note,
  onMinimize,
  switcher,
}: {
  questions: AIQuestion[];
  /** Who answers the questions, in the panel's foot. */
  note: ReactNode;
  /** Fold the dock into its banner. */
  onMinimize?: () => void;
  /** The dock's switch between several open requests, in the panel's head. */
  switcher?: ReactNode;
}) {
  // Agent-chosen question ids may hold anything: the panel's own ids name its elements.
  const panelId = useId();
  const total = questions.length;
  const stepped = total > 1;
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<"forward" | "back" | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const focusStep = useRef(false);
  // A new step starts at its top, and takes the focus when the last one had it. Each step scrolls itself (DockSteps); a
  // single question, the body.
  useEffect(() => {
    const body = bodyRef.current;
    const shown = body?.querySelector<HTMLElement>("[data-active-step]");
    if (body) body.scrollTop = 0;
    if (shown) shown.scrollTop = 0;
    if (focusStep.current) {
      focusStep.current = false;
      shown?.focus({ preventScroll: true });
    }
  }, [step]);
  if (total === 0) return null;
  const current = Math.min(step, total - 1);
  const goTo = (next: number) => {
    if (next === current || next < 0 || next >= total) return;
    focusStep.current = !!bodyRef.current?.contains(document.activeElement);
    setDirection(next > current ? "forward" : "back");
    setStep(next);
  };
  const render = (index: number) => <AskedQuestion question={questions[index]!} answer={undefined} headingId={`${panelId}-${index}`} optionsClassName={OPTIONS_CLASS} />;

  return (
    <section aria-label={stepped ? "The agent's questions, read-only" : "The agent's question, read-only"} className={DOCK_PANEL_CLASS}>
      {/* The head: which question, the bar, the requests switch, Read-only and Minimize. */}
      <div {...dockHeadMinimizeProps(onMinimize)} className={cn(DOCK_HEAD_CLASS, onMinimize && "cursor-pointer")}>
        <MessageCircleQuestion aria-hidden="true" className="size-4 shrink-0 text-sky-700 dark:text-sky-300" />
        <span className={DOCK_TITLE_CLASS}>
          {stepped ? (
            <>
              Question <span className="tabular-nums">{current + 1}</span> of {total}
            </>
          ) : (
            "The agent's question"
          )}
        </span>
        {stepped ? <StepBar questions={questions} responses={NO_RESPONSES} step={current} disabled={false} onGo={goTo} review={false} /> : null}
        {switcher}
        <span className="flex-1" />
        {/* As the shared session's header says it; a narrow dock keeps the mark. */}
        <span className="flex shrink-0 items-center gap-1 px-1 text-sky-800/80 dark:text-sky-300/80" title="Read-only: these questions can't be answered here">
          <Eye aria-hidden="true" className="size-3.5" />
          <span className="hidden @sm/dock:inline">Read-only</span>
        </span>
        {onMinimize ? <DockMinimizeButton onMinimize={onMinimize} /> : null}
      </div>

      {stepped ? (
        <DockSteps ref={bodyRef} count={total} step={current} direction={direction} render={render} />
      ) : (
        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
          {render(0)}
        </div>
      )}

      {/* The foot: Back and Next between the questions, and who answers them. */}
      <div className={cn(DOCK_FOOT_CLASS, !stepped && "px-3")}>
        {stepped ? (
          <Button type="button" variant="ghost" size="sm" className={cn(COMPACT_BUTTON, "px-2")} onClick={() => goTo(current - 1)} disabled={current === 0}>
            <ArrowLeft className="size-3.5" />
            Back
          </Button>
        ) : null}
        <p className={cn("min-w-0 flex-1 py-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]", stepped && "px-1 text-center")}>{note}</p>
        {stepped ? (
          <Button type="button" variant="outline" size="sm" className={COMPACT_BUTTON} onClick={() => goTo(current + 1)} disabled={current === total - 1}>
            Next
            <ArrowRight className="size-3.5" />
          </Button>
        ) : null}
      </div>
    </section>
  );
}
