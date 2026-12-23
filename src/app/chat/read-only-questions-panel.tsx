/**
 * The Questions tab as a team member reads a shared session: the agent's open questions as the owner's tab shows them
 * (questions-panel.tsx), read-only, in the same places (the sidebar's tab on a large desktop, a dialog below it). One
 * question at a time under the same bar, each with every option, its description and the agent's recommendation, and
 * Other where one option is chosen, drawn as View questions draws them (asked-questions-dialog.tsx); Back, Next and the
 * bar's segments move between them. Nothing here chooses, writes, attaches, dismisses or sends anything, and nothing is
 * kept: what the owner picks stays in their own browser until they send it, so the reader sees the questions as the
 * agent asked them, and the foot says who answers (`note`).
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AIQuestion } from "../../../shared/conversation";
import { AskedQuestion } from "./asked-questions-dialog";
import { ChatSidebarHead } from "./chat-sidebar/chat-sidebar-head";
import type { QuestionResponses } from "./interactive-draft-storage";
import {
  FOOT_BUTTON,
  FOOT_ICON,
  QUESTIONS_FOOT_CLASS,
  QUESTIONS_SCROLL_CLASS,
  QUESTIONS_TAB_CLASS,
  QuestionSteps,
  QuestionsTitle,
  StepBar,
  optionColumns,
  questionsEndClass,
  type QuestionsPlacement,
} from "./questions-panel";

/** A reader answers nothing: the bar's segments stay empty. */
const NO_RESPONSES: QuestionResponses = {};

export function ReadOnlyQuestionsPanel({
  questions,
  note,
  switcher,
  placement,
}: {
  questions: AIQuestion[];
  /** Who answers the questions, in the panel's foot. */
  note: ReactNode;
  /** The switch between several open requests, in the head. */
  switcher?: ReactNode;
  /** Where it shows: in the sidebar the foot follows the question; in the dialog it stays at its bottom. */
  placement: QuestionsPlacement;
}) {
  // Agent-chosen question ids may hold anything: the panel's own ids name its elements.
  const panelId = useId();
  const total = questions.length;
  const stepped = total > 1;
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<"forward" | "back" | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const focusStep = useRef(false);
  // A new step starts at its top, and takes the focus when the last one had it. In the sidebar what holds the questions
  // scrolls them; in the dialog each step scrolls itself (QuestionSteps), a single question the body.
  useEffect(() => {
    const body = bodyRef.current;
    const shown = body?.querySelector<HTMLElement>("[data-active-step]");
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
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
  const render = (index: number) => <AskedQuestion question={questions[index]!} answer={undefined} headingId={`${panelId}-${index}`} optionsClassName={cn("grid gap-2", optionColumns(placement))} />;

  const body = stepped ? (
    <QuestionSteps ref={bodyRef} count={total} step={current} direction={direction} shared={placement === "dialog"} render={render} />
  ) : placement === "dialog" ? (
    <div ref={bodyRef} className={cn("min-h-0 flex-1 px-3.5 py-3", QUESTIONS_SCROLL_CLASS)}>
      {render(0)}
    </div>
  ) : (
    <div ref={bodyRef} className="min-w-0">
      {render(0)}
    </div>
  );

  // The foot: Back and Next between the questions, and who answers them.
  const end = (
    <div className={questionsEndClass(placement)}>
      <div className={QUESTIONS_FOOT_CLASS}>
        {stepped ? (
          <Button type="button" variant="ghost" size="sm" className={cn(FOOT_BUTTON, "px-2")} onClick={() => goTo(current - 1)} disabled={current === 0}>
            <ArrowLeft className={FOOT_ICON} />
            Back
          </Button>
        ) : null}
        <p className={cn("min-w-0 flex-1 py-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]", stepped && "px-1 text-center")}>{note}</p>
        {stepped ? (
          <Button type="button" variant="outline" size="sm" className={FOOT_BUTTON} onClick={() => goTo(current + 1)} disabled={current === total - 1}>
            Next
            <ArrowRight className={FOOT_ICON} />
          </Button>
        ) : null}
      </div>
    </div>
  );

  return (
    <section
      aria-label={stepped ? "The agent's questions, read-only" : "The agent's question, read-only"}
      tabIndex={-1}
      data-questions-panel=""
      className={cn(QUESTIONS_TAB_CLASS, "outline-none")}
    >
      {/* The head: which question, the bar, the requests switch and Read-only (and Minimize in the dialog). */}
      <ChatSidebarHead
        title={<QuestionsTitle several={stepped} />}
        metaClassName="flex-1"
        meta={
          stepped ? (
            <>
              <StepBar questions={questions} responses={NO_RESPONSES} step={current} disabled={false} onGo={goTo} review={false} className="min-w-10 max-w-36 flex-1" />
              <span className="shrink-0">{`${current + 1} of ${total}`}</span>
            </>
          ) : undefined
        }
        actions={
          <>
            {switcher}
            {/* As the shared session's header says it; a narrow tab keeps the mark. */}
            <span className="flex shrink-0 items-center gap-1 px-1 text-xs text-muted-foreground" title="Read-only: these questions can't be answered here">
              <Eye aria-hidden="true" className="size-3.5" />
              <span className="hidden @md/questions:inline">Read-only</span>
            </span>
          </>
        }
      />
      {placement === "sidebar" ? (
        <div ref={scrollRef} className={cn("flex min-h-0 flex-1 flex-col", QUESTIONS_SCROLL_CLASS)}>
          <div className="px-3.5 py-3">{body}</div>
          {end}
        </div>
      ) : (
        <>
          {body}
          {end}
        </>
      )}
    </section>
  );
}
