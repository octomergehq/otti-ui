/**
 * The agent's questions again, read-only. The user's answers to them
 * offer **View questions**, which opens the questions as their panel showed
 * them: every option with its description and the agent's recommendation,
 * the options the reply chose marked, its custom answers and its notes. So
 * the user can look back at the alternatives after answering, or at what
 * was asked when the questions were dismissed.
 *
 * A reply's choices are marked by the option ids it recorded, else by their
 * labels; an agent that answered with otti chose none, its words are custom
 * answers.
 */
import { ChevronRight } from "lucide-react";
import { useId } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { AIQuestion } from "../../../shared/conversation";
import type { AnsweredQuestion } from "../../../shared/chat-messages";
import type { RequestAnswerer } from "../../../shared/agent-tool-results";
import type { MessageAttachment } from "../../../shared/message-attachments";
import { describeRequestAnswerer } from "../../../shared/tool-display-data";
import { useNamesWorkers } from "./chat-access";
import { ChoiceMark, OptionText, choiceCardClass } from "./question-options";
import { RequestMarkdown } from "./request-markdown";
import { TypedText } from "./user-message-content";

/**
 * Who closed the questions and how, when it wasn't the reader answering them:
 * what the answers card and the dialog say. `by`: the person's name, null for
 * the reader's own reply (`replierName`). `count`: how many questions were
 * asked, when known (one reads "the agent's question").
 */
export function replyNote({ dismissed, quiet, answeredBy, by = null, count, workers = true }: { dismissed: boolean; quiet: boolean; answeredBy?: RequestAnswerer; by?: string | null; count?: number; workers?: boolean }): string | null {
  if (answeredBy) {
    return `${dismissed ? "Dismissed" : "Answered"} by ${describeRequestAnswerer(answeredBy, { workers })} on the command line, not by you${dismissed && quiet ? ", without telling the agent that asked" : ""}.`;
  }
  if (!dismissed) return by ? `Answered by ${by}.` : null;
  const what = count === 1 ? "the agent's question without answering it" : "the agent's questions without answering them";
  return `${by ?? "You"} dismissed ${what}.${quiet ? " The agent wasn't told." : ""}`;
}

/** The recorded answer to the question at `index`: the answer at its place, else the one that names it. */
export function answerTo(question: AIQuestion, index: number, answers: readonly AnsweredQuestion[]): AnsweredQuestion | undefined {
  const names = (answer: AnsweredQuestion) => (answer.questionId !== undefined ? answer.questionId === question.id : answer.question === question.question);
  const atPlace = answers[index];
  return atPlace && names(atPlace) ? atPlace : answers.find(names);
}

/** The ids of the options an answer chose: those it recorded, else the options with its labels. */
export function chosenOptions(question: AIQuestion, answer: AnsweredQuestion | undefined): Set<string> {
  if (!answer) return new Set();
  const recorded = new Set((answer.selectedOptionIds ?? []).filter((optionId) => question.options.some((option) => option.id === optionId)));
  if (recorded.size) return recorded;
  return new Set(question.options.filter((option) => answer.selectedOptions.includes(option.label)).map((option) => option.id));
}

export interface AskedQuestionsDialogProps {
  /** The questions as the agent asked them. */
  questions: AIQuestion[];
  /** The reply's answers; none when the questions were dismissed. */
  answers: readonly AnsweredQuestion[];
  /** The reply's notes: its additional context, or a dismissal's note. */
  notes?: string;
  dismissed?: boolean;
  quiet?: boolean;
  answeredBy?: RequestAnswerer;
  /** Whose reply it is, by name; null for the reader's own. */
  by?: string | null;
  /** The files the reply carries: its words' references to them are chips. */
  attachments?: readonly MessageAttachment[];
  sessionId?: string;
}

/** **View questions**, and the dialog it opens. */
export function AskedQuestionsDialog({ questions, answers, notes, dismissed = false, quiet = false, answeredBy, by = null, attachments, sessionId }: AskedQuestionsDialogProps) {
  // Agent-chosen question ids may hold anything: the dialog's own ids name its elements.
  const id = useId();
  const one = questions.length === 1;
  // A teammate's read names no worker.
  const note = replyNote({ dismissed, quiet, answeredBy, by, count: questions.length, workers: useNamesWorkers() });
  const trimmedNotes = notes?.trim();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-0.5 rounded text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          title={`See ${one ? "the question" : "the questions"} as the agent asked ${one ? "it" : "them"}, with every option, read-only`}
        >
          {one ? "View question" : "View questions"}
          <ChevronRight aria-hidden="true" className="size-3.5" />
        </button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="shrink-0 border-b px-5 py-4 pr-12 text-left">
          <DialogTitle>{one ? "The agent's question" : "The agent's questions"}</DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">
            {note ?? (one ? "Every option the agent offered, with your answer marked." : "Every option the agent offered, with your answers marked.")}{" "}
            <span className="whitespace-nowrap">Read-only.</span>
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 py-4" tabIndex={0} role="region" aria-label={one ? "The question" : "The questions"}>
          <div className="space-y-5">
            {questions.map((question, index) => (
              <AskedQuestion
                key={index}
                question={question}
                answer={answerTo(question, index, answers)}
                headingId={`${id}-${index}`}
                attachments={attachments}
                sessionId={sessionId}
              />
            ))}
            {trimmedNotes ? (
              <div role="group" aria-labelledby={`${id}-notes`} className="space-y-1">
                <p id={`${id}-notes`} className="text-xs font-medium text-muted-foreground">
                  {dismissed ? "Note" : "Additional context"}
                </p>
                <p className="whitespace-pre-wrap break-words text-sm text-foreground">
                  <TypedText text={trimmedNotes} attachments={attachments} sessionId={sessionId} />
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * One question, as its panel showed it: its options, and Other where one
 * option is chosen, each marked when the reply chose it. Its custom answer
 * shows in Other's card; where several options may be chosen, below them.
 * Without an answer nothing is marked: the read-only Questions tab a team
 * member reads draws an open question so (read-only-questions-panel.tsx),
 * its options laid out as the answering panel lays them (`optionsClassName`).
 */
export function AskedQuestion({
  question,
  answer,
  headingId,
  attachments,
  sessionId,
  optionsClassName,
}: {
  question: AIQuestion;
  answer: AnsweredQuestion | undefined;
  headingId: string;
  attachments?: readonly MessageAttachment[];
  sessionId?: string;
  optionsClassName?: string;
}) {
  const chosen = chosenOptions(question, answer);
  const customAnswer = answer?.customAnswer?.trim() ? answer.customAnswer : undefined;
  const typed = customAnswer ? <TypedText text={customAnswer} attachments={attachments} sessionId={sessionId} /> : null;
  return (
    <div role="group" aria-labelledby={headingId} className="space-y-2">
      <div id={headingId}>
        <RequestMarkdown text={question.question} className="font-medium text-foreground" />
      </div>
      <ul className={optionsClassName ?? "grid grid-cols-1 gap-2"}>
        {question.options.map((option, index) => {
          const selected = chosen.has(option.id);
          return (
            <li key={index} className={choiceCardClass(selected, false)}>
              <ChoiceMark selected={selected} multiple={question.allowMultiple} />
              <div className="min-w-0 flex-1">
                {selected && <span className="sr-only">Chosen: </span>}
                <OptionText option={option} recommended={question.recommendedOptionId === option.id} />
              </div>
            </li>
          );
        })}
        {!question.allowMultiple && (
          <li className={choiceCardClass(!!typed, false)}>
            <ChoiceMark selected={!!typed} />
            <div className="min-w-0 flex-1">
              {typed && <span className="sr-only">Chosen: </span>}
              <p className="text-sm font-medium">Other</p>
              {typed ? (
                <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground">{typed}</p>
              ) : (
                <p className="mt-0.5 text-xs text-muted-foreground">A custom answer</p>
              )}
            </div>
          </li>
        )}
      </ul>
      {question.allowMultiple && typed && (
        <div className="rounded-md border border-input px-3 py-2">
          <p className="text-xs font-medium text-muted-foreground">Custom answer</p>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground">{typed}</p>
        </div>
      )}
    </div>
  );
}
