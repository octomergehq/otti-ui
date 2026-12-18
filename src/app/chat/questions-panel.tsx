/**
 * QuestionsPanel Component
 *
 * The agent's questions and the user's answers, in the dock above the
 * composer (questions-dock.tsx): one question at
 * a time under a progress bar, then a review of every answer that holds the
 * reply. A single question shows with its reply at once. Picking an option
 * of a question that takes one moves on after a beat; several-choice
 * questions and Other wait for Next, and Skip leaves a question for later.
 * Picking Other puts the caret in its field, unless the arrow keys picked it
 * on their way through the choices. Use recommended answers every open
 * question that has a recommendation and shows the review. The steps share
 * the height of the tallest question (at most the dock's), so the dock keeps
 * its height from step to step, and each step scrolls only its own content.
 *
 * Continue sends once every question has an answer, or once the notes say
 * something: what someone writes in the reply's box is their reply, even
 * when it was meant for Other's field. A single question left open takes the
 * notes as its custom answer; with several, the questions left open go
 * without an answer, next to the notes. Beside Continue, the panel says
 * what it still waits for.
 *
 * The questions stay open while the agent goes on: the panel takes an
 * answer, or a dismissal, at any time until one of them reaches the agent.
 * The agent's questions and options are Markdown, rendered as its messages
 * are. The reply runs on the composer's model and worker, which show
 * right under the dock, and says when it moves the chat.
 *
 * The reply is the composer (composer.tsx): its attachment bar, the
 * notes and Dismiss / Continue. Each question's own answer is the composer's
 * text field too: files pasted, dropped or attached there show as chips, and
 * `@` mentions sessions and references workspace projects. The files belong
 * to the answer, as a message's do to the message: they wait on this device
 * (and in the reply's draft, with the step it showed) until Continue uploads
 * them to the conversation, and go with the answer as its attachments.
 *
 * Dismiss is a cancel that asks how (dismiss-request-button.tsx): its menu's
 * "Dismiss quietly" closes the questions without telling the agent (nothing
 * wakes or starts it, and its model never reads it), and "Dismiss and tell
 * the agent" tells the agent only that the questions were dismissed. Either
 * discards everything written and attached here. To explain or show
 * something instead, the user answers ("I don't know, see [file]") or writes
 * an ordinary message.
 */

import { ArrowLeft, ArrowRight, Check, ChevronDown, Loader2, MessageCircleQuestion, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent, type ReactNode, type Ref } from "react";
import { apiErrorMessage } from "@/api/api-error";
import { cn } from "@/lib/utils";
import { deleteArtifactFile } from "@/lib/worker-file";
import { useReloadHold } from "@/platform-hooks/use-frontend-release";
import type { AIQuestion } from "../../../shared/conversation";
import type { UserAnswer } from "../../../shared/conversation";
import type { MessageAttachment } from "../../../shared/message-attachments";
import { markdownPlainText } from "../../../shared/markdown-text";
import {
  loadQuestionDraft,
  questionDraftContentKey,
  questionDraftFileScope,
  questionDraftStorageKey,
  saveQuestionDraft,
  type PendingQuestionSubmission,
  type QuestionResponse,
  type QuestionResponses,
  type StoredQuestionDraft,
} from "./interactive-draft-storage";
import { RequestMarkdown } from "./request-markdown";
import { ChoiceMark, OptionText, choiceCardClass } from "./question-options";
import { chatWorkerUsable, usePromptTargetChoice, workerMoveNote, type PromptTarget } from "./prompt-target";
import { DismissRequestButton, type DismissMode } from "./dismiss-request-button";
import { PromptEditor, type ArtifactReferenceActions, type PromptEditorHandle } from "./prompt-editor";
import { LocalFilePreviewDialog } from "./attachment-chips";
import { Composer, type AvailableArtifact } from "./composer";
import { promptWorkers } from "./worker-selection";
import { api } from "@/api/client";
import { removeArtifactReferences } from "./artifact-reference";
import { attachmentReferenceText, enterSends } from "./composer-handle";
import { clearDraftFiles } from "./draft-storage";
import { toStoredDraftFileMeta, type PendingFile } from "./pending-files";
import { useArtifactUpload } from "./use-artifact-upload";
import { useArtifactPreview, useLocalFilePreview } from "./worker-file-viewer";

/**
 * An answer to the questions: the answers, the notes, the files the panel
 * uploaded, the reply's identity, and the model and worker it runs on
 * (the composer's; null without a chat composer to start from).
 */
export interface QuestionsReply {
  responses: QuestionResponses;
  notes: string;
  attachments: MessageAttachment[];
  optimisticResponseId: string;
  target: PromptTarget | null;
}

/** A dismissal: the questions close without answers, and nothing written or
 * attached in the panel goes along. A quiet one tells the agent nothing and
 * runs nowhere; one that tells the agent runs on the composer's model and worker. */
export type QuestionsDismissal = Pick<QuestionsReply, "optimisticResponseId" | "target"> & { mode: DismissMode };

/** How far the answers are: whether each question has one, and the first that has none (null when all have). */
export type QuestionsProgress = { answered: readonly boolean[]; next: number | null };

export interface QuestionsPanelProps {
  questions: AIQuestion[];
  projectId: string;
  sessionId: string;
  toolCallId: string;
  /** The conversation's artifacts folder: new files never replace its files, references to them preview them, and Select artifact offers them. */
  artifacts?: readonly AvailableArtifact[];
  onSubmit: (reply: QuestionsReply) => Promise<void>;
  /** Close the questions without answering them: quietly, or telling the agent only that they were dismissed. */
  onDismiss?: (dismissal: QuestionsDismissal) => Promise<void>;
  /** Fold the dock into its banner. */
  onMinimize?: () => void;
  /** How far the answers are, whenever that changes: the transcript's card and the folded dock show it. */
  onProgress?: (progress: QuestionsProgress) => void;
  /** Changes each time the dock is asked to show these questions (the folded dock's Answer, the transcript's card):
   * the panel opens the first question still unanswered, or the review when every question has an answer. */
  showSignal?: number;
  /** The dock's switch between several open requests, in the panel's head. */
  switcher?: ReactNode;
  disabled?: boolean;
  /** A teammate's reply with the owner's prompt access: its files upload through this
   * team, in the owner's name. */
  team?: string | null;
  /** What the reply's foot says it runs on; by default the composer's model and worker. */
  replyNote?: string;
}

/** The reply's notes; each question's own answer is `answerField(index)`. */
const NOTES_FIELD = "notes";
const answerField = (questionIndex: number) => `answer:${questionIndex}`;
const NO_ARTIFACTS: readonly AvailableArtifact[] = [];
/** How long a picked option shows before the panel moves to the next question. */
const AUTO_ADVANCE_MS = 320;
/** A question's own answer, drawn like a text field. */
const ANSWER_FIELD_CLASS =
  "rounded-md border border-input bg-transparent px-3 py-2 shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30";
/** The panel's compact buttons, as the composer's (composer.tsx). */
export const COMPACT_BUTTON = "h-7 cursor-pointer gap-1.5 rounded-md px-3 text-xs";

/* The dock's panel, as this one and the read-only one a team member reads (read-only-questions-panel.tsx) draw it:
   the frame, its head (where the answers are, the requests switch, Minimize) and a question's foot (Back, Next). */
export const DOCK_PANEL_CLASS =
  "@container/dock flex max-h-[min(36rem,58dvh)] min-h-0 flex-col overflow-hidden rounded-xl border border-sky-500/30 bg-background shadow-[0_-12px_32px_-16px_rgb(15_23_42/0.3)] dark:border-sky-400/30 dark:shadow-[0_-12px_32px_-12px_rgb(0_0_0/0.65)]";
export const DOCK_HEAD_CLASS =
  "flex min-w-0 shrink-0 items-center gap-2 border-b border-sky-500/30 bg-sky-50 py-1 pl-3 pr-1 text-xs text-sky-900 dark:border-sky-400/30 dark:bg-sky-950 dark:text-sky-200";
export const DOCK_FOOT_CLASS = "flex shrink-0 items-center gap-1 border-t border-border px-2 py-1.5";
/** The head's title. */
export const DOCK_TITLE_CLASS = "shrink-0 font-medium text-sky-950 dark:text-sky-100";

function emptyQuestionResponse(): QuestionResponse {
  return { selectedOptionIds: [], customAnswer: "", customAnswerActive: false };
}

function getQuestionResponse(responses: QuestionResponses, questionId: string): QuestionResponse {
  return responses[questionId] ?? emptyQuestionResponse();
}

/** Whether a question has an answer: an option of its own, or a custom answer where it takes one. */
export function questionAnswered(question: AIQuestion, responses: QuestionResponses): boolean {
  const response = getQuestionResponse(responses, question.id);
  const hasSelectedOption = response.selectedOptionIds.some((id) => question.options.some((option) => option.id === id));
  if (question.allowMultiple) {
    return hasSelectedOption || response.customAnswer.trim().length > 0;
  }
  if (response.customAnswerActive) {
    return response.customAnswer.trim().length > 0;
  }
  return hasSelectedOption;
}

/** Whether every question has an answer. */
export function allQuestionsAnswered(questions: AIQuestion[], responses: QuestionResponses): boolean {
  return questions.every((question) => questionAnswered(question, responses));
}

/** Whether the reply can go: every question has an answer, or the notes say something, which then stand in for the
 * answers left open (`replyContent`). */
export function replyReady(questions: AIQuestion[], responses: QuestionResponses, notes: string): boolean {
  return notes.trim().length > 0 || allQuestionsAnswered(questions, responses);
}

/**
 * The answers and notes a reply sends. A single question still open takes the notes as its custom answer: written in
 * the reply's box rather than under Other, they are the answer. With several questions the notes stay notes, and the
 * questions still open go without an answer.
 */
export function replyContent(questions: AIQuestion[], responses: QuestionResponses, notes: string): { responses: QuestionResponses; notes: string } {
  const only = questions.length === 1 ? questions[0] : undefined;
  if (!only || !notes.trim() || questionAnswered(only, responses)) return { responses, notes };
  return { responses: { ...responses, [only.id]: { selectedOptionIds: [], customAnswer: notes, customAnswerActive: true } }, notes: "" };
}

/**
 * Helper to build UserAnswer array from question response state
 */
export function buildUserAnswers(questions: AIQuestion[], responses: QuestionResponses): UserAnswer[] {
  return questions.map((question) => {
    const response = getQuestionResponse(responses, question.id);
    const validOptionIds = new Set(question.options.map((option) => option.id));
    const selectedOptionIds = (question.allowMultiple || !response.customAnswerActive ? response.selectedOptionIds : []).filter((id) =>
      validOptionIds.has(id),
    );
    const customAnswer = question.allowMultiple || response.customAnswerActive ? response.customAnswer.trim() : "";
    return {
      questionId: question.id,
      question: question.question,
      selectedOptionIds,
      selectedLabels: question.options.filter((option) => selectedOptionIds.includes(option.id)).map((option) => option.label),
      ...(customAnswer ? { customAnswer } : {}),
    };
  });
}

/**
 * Helper to handle option selection (supports both single and multi-select)
 */
export function updateOptionSelection(response: QuestionResponse, optionId: string, allowMultiple: boolean): QuestionResponse {
  if (!allowMultiple) {
    return { ...response, selectedOptionIds: [optionId], customAnswerActive: false };
  }
  const selectedOptionIds = response.selectedOptionIds.includes(optionId)
    ? response.selectedOptionIds.filter((id) => id !== optionId)
    : [...response.selectedOptionIds, optionId];
  return { ...response, selectedOptionIds };
}

/** Every custom answer through `update`; the same object when none changes. */
function updateCustomAnswers(responses: QuestionResponses, update: (text: string) => string): QuestionResponses {
  let changed = false;
  const next: QuestionResponses = {};
  for (const [questionId, response] of Object.entries(responses)) {
    const customAnswer = update(response.customAnswer);
    if (customAnswer !== response.customAnswer) changed = true;
    next[questionId] = customAnswer === response.customAnswer ? response : { ...response, customAnswer };
  }
  return changed ? next : responses;
}

/** A question's answer in one line of plain text: its options, then its custom answer in quotes. */
function answerSummary(question: AIQuestion, responses: QuestionResponses): string {
  const [answer] = buildUserAnswers([question], responses);
  const labels = (answer?.selectedLabels ?? []).map(markdownPlainText);
  return [...labels, ...(answer?.customAnswer ? [`“${answer.customAnswer}”`] : [])].join(", ");
}

/** What a failed reply says: a cancelled upload sent nothing. */
function replyFailure(error: unknown, fallback: string): string {
  if (error instanceof Error && error.name === "AbortError") return "The upload was cancelled, and nothing was sent.";
  return apiErrorMessage(error, fallback);
}

/** The step a draft remembers, within this request's steps: a question, or the review (the number of questions). */
function initialStep(step: number | undefined, total: number): number {
  return total > 1 && step !== undefined ? Math.min(Math.max(0, step), total) : 0;
}

/**
 * One choice of a question: a native radio button (a checkbox where several
 * may be chosen) in a card. The card is a label, not a button, so an option's
 * Markdown can hold links and code blocks: following a link or copying
 * code leaves the selection as it is.
 */
function OptionCard({
  type,
  name,
  selected,
  disabled,
  onSelect,
  children,
}: {
  type: "radio" | "checkbox";
  name: string;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(
        choiceCardClass(selected, true),
        "transition-all has-[input:focus-visible]:ring-[3px] has-[input:focus-visible]:ring-ring/50",
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
      )}
    >
      <input type={type} name={name} checked={selected} disabled={disabled} onChange={onSelect} className="sr-only" />
      <ChoiceMark selected={selected} multiple={type === "checkbox"} />
      <div className="min-w-0 flex-1">{children}</div>
    </label>
  );
}

/**
 * The progress bar: a segment per question, filled once it has an answer, then the review's mark (`review`; a team
 * member's read-only panel has no review). Each one opens its step.
 */
export function StepBar({
  questions,
  responses,
  step,
  disabled,
  onGo,
  review = true,
}: {
  questions: AIQuestion[];
  responses: QuestionResponses;
  step: number;
  disabled: boolean;
  onGo: (step: number) => void;
  review?: boolean;
}) {
  const total = questions.length;
  const ready = allQuestionsAnswered(questions, responses);
  return (
    <div role="group" aria-label="Questions" className="flex min-w-14 max-w-44 flex-1 items-center gap-1">
      {questions.map((question, index) => {
        const done = questionAnswered(question, responses);
        const current = index === step;
        return (
          <button
            key={index}
            type="button"
            disabled={disabled}
            onClick={() => onGo(index)}
            aria-label={`Question ${index + 1}${done ? ", answered" : ""}`}
            aria-current={current ? "step" : undefined}
            title={`${index + 1}. ${markdownPlainText(question.question)}`}
            className="flex h-5 min-w-0 flex-1 cursor-pointer items-center disabled:cursor-not-allowed"
          >
            <span
              className={cn(
                "w-full rounded-full transition-[background-color,height]",
                current ? "h-1.5" : "h-1",
                done ? "bg-primary" : current ? "bg-primary/40" : "bg-sky-500/25 dark:bg-sky-400/25",
              )}
            />
          </button>
        );
      })}
      {review ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onGo(total)}
          aria-label="Review your answers"
          aria-current={step === total ? "step" : undefined}
          title="Review your answers"
          className="flex h-5 shrink-0 cursor-pointer items-center pl-0.5 disabled:cursor-not-allowed"
        >
          <span
            className={cn(
              "flex size-3.5 items-center justify-center rounded-full border",
              step === total ? "border-primary bg-primary text-primary-foreground" : ready ? "border-primary text-primary" : "border-sky-500/40 text-transparent dark:border-sky-400/40",
            )}
          >
            <Check aria-hidden="true" className="size-2.5" strokeWidth={3.5} />
          </span>
        </button>
      ) : null}
    </div>
  );
}

/**
 * The head's own clicks: a click anywhere on the head that isn't on one of its controls (Back, the step bar, the
 * requests switch, Use recommended, Minimize) minimizes the dock, as its chevron does. Spread on the head's element.
 */
export function dockHeadMinimizeProps(onMinimize: (() => void) | undefined) {
  if (!onMinimize) return {};
  return {
    title: "Fold the questions into a banner",
    onClick: (event: MouseEvent<HTMLElement>) => {
      if (event.target instanceof Element && event.target.closest("button, a, input, select, textarea, [role='button'], [role='tab'], [role='menuitem']")) return;
      onMinimize();
    },
  };
}

/** The head's Minimize: folds the dock into its banner. */
export function DockMinimizeButton({ onMinimize }: { onMinimize: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className="size-6 shrink-0 cursor-pointer text-sky-800 hover:bg-sky-500/10 dark:text-sky-200"
      onClick={onMinimize}
      aria-label="Minimize the questions"
      title="Fold the questions into a banner"
    >
      <ChevronDown className="size-4" />
    </Button>
  );
}

/**
 * The questions' steps, the dock's body: every one in the same grid cell, so they share the tallest one's height (at
 * most what the dock leaves them) and the dock keeps its height from step to step. Each step scrolls its own content,
 * so a short one never scrolls on into the room a taller one holds. Only the step at `step` shows (and takes focus,
 * `data-active-step`); it slides in from the side it came from.
 */
export function DockSteps({
  ref,
  count,
  step,
  direction,
  render,
}: {
  ref?: Ref<HTMLDivElement>;
  count: number;
  step: number;
  direction: "forward" | "back" | null;
  render: (index: number) => ReactNode;
}) {
  return (
    <div ref={ref} className="grid min-h-0 flex-1 grid-cols-1 grid-rows-1">
      {Array.from({ length: count }, (_, index) => {
        const active = index === step;
        return (
          <div
            key={index}
            data-active-step={active ? "" : undefined}
            tabIndex={active ? -1 : undefined}
            inert={!active}
            aria-hidden={active ? undefined : true}
            className={cn(
              "col-start-1 row-start-1 min-h-0 min-w-0 overflow-y-auto overscroll-contain p-3 outline-none",
              !active && "invisible",
              active && direction === "forward" && "animate-in fade-in-0 slide-in-from-right-4 duration-200",
              active && direction === "back" && "animate-in fade-in-0 slide-in-from-left-4 duration-200",
            )}
          >
            {render(index)}
          </div>
        );
      })}
    </div>
  );
}

export function QuestionsPanel({
  questions,
  projectId,
  sessionId,
  toolCallId,
  artifacts = NO_ARTIFACTS,
  onSubmit,
  onDismiss,
  onMinimize,
  onProgress,
  showSignal = 0,
  switcher,
  disabled = false,
  team = null,
  replyNote = "Sends with the composer's model and worker",
}: QuestionsPanelProps) {
  // Agent-chosen question ids may hold anything: the panel's own ids name its
  // elements and group each question's choices.
  const panelId = useId();
  const storedDraft = useMemo(() => loadQuestionDraft(projectId, sessionId, toolCallId), [projectId, sessionId, toolCallId]);
  const [responses, setResponses] = useState<QuestionResponses>(storedDraft?.responses ?? {});
  const [questionsContext, setQuestionsContext] = useState(storedDraft?.additionalNotes ?? "");
  // Every question has an answer, or the notes stand in for the answers left open.
  const ready = replyReady(questions, responses, questionsContext);
  const [pendingSubmission, setPendingSubmission] = useState<PendingQuestionSubmission | undefined>(storedDraft?.pendingSubmission);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [accepted, setAccepted] = useState<false | "reply" | "quiet">(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // The reply runs on the composer's model and worker: no choice of its own here.
  const targetChoice = usePromptTargetChoice();
  const { defaults: replyDefaults, target: replyTarget } = targetChoice;

  // The steps: a question each, then the review (`total`). A single question has none.
  const total = questions.length;
  const stepped = total > 1;
  const [step, setStep] = useState(() => initialStep(storedDraft?.step, total));
  // Edit from the review: the next pick or Next goes back to it.
  const [fromReview, setFromReview] = useState(false);
  const [direction, setDirection] = useState<"forward" | "back" | null>(null);
  const reviewing = stepped && step >= total;
  const stepRef = useRef(step);
  stepRef.current = step;
  const fromReviewRef = useRef(fromReview);
  fromReviewRef.current = fromReview;
  const bodyRef = useRef<HTMLDivElement>(null);
  const focusStep = useRef(false);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(advanceTimer.current), []);

  // The reply's files: on this device, kept with the draft in a folder
  // of their own, until Continue or Dismiss uploads them to the conversation
  // (a teammate's through the team, with the owner's prompt access).
  const fileScope = useMemo(() => questionDraftFileScope(sessionId, toolCallId), [sessionId, toolCallId]);
  const upload = useArtifactUpload({ draftScope: fileScope, initialStoredFiles: storedDraft?.pendingFiles, team });
  const { pendingFiles, addFiles, removeFile, clearFiles, syncStoredFiles, uploadFiles, isHydratingDraftFiles, isSyncingFiles } = upload;
  const artifactNames = useMemo(() => artifacts.map((artifact) => artifact.filename), [artifacts]);
  const workersQuery = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {}, refetchInterval: 3000 });
  const workers = workersQuery.data?.status === 200 ? promptWorkers(workersQuery.data.payload, workersQuery.dataUpdatedAt) : [];
  // A file this browser could not keep with the draft would not survive an automatic reload.
  useReloadHold(!accepted && pendingFiles.some((file) => !file.persistedInOpfs) && "unsaved");
  // Until the draft's files are back, a file added now would be lost and a reply would leave them out.
  const panelDisabled = disabled || isSubmitting || !!accepted || isHydratingDraftFiles;

  const previewArtifact = useArtifactPreview();
  // Files on this device show in the chat's file viewer, else in a dialog of their own.
  const previewLocal = useLocalFilePreview();
  const [previewPending, setPreviewPending] = useState<PendingFile | null>(null);
  const showPending = (file: PendingFile) => (previewLocal ? previewLocal(file.file, file.filename) : setPreviewPending(file));

  const draft = useCallback(
    (submission: PendingQuestionSubmission | undefined): StoredQuestionDraft => {
      const files = pendingFiles.filter((file) => file.persistedInOpfs).map(toStoredDraftFileMeta);
      return {
        responses,
        additionalNotes: questionsContext,
        ...(files.length ? { pendingFiles: files } : {}),
        ...(submission ? { pendingSubmission: submission } : {}),
        ...(stepped ? { step } : {}),
      };
    },
    [pendingFiles, questionsContext, responses, step, stepped],
  );

  // The reply as the panel last stored it or took it from another tab (questionDraftContentKey).
  const syncedReply = useRef(questionDraftContentKey(storedDraft));
  useEffect(() => {
    if (accepted) {
      saveQuestionDraft(projectId, sessionId, toolCallId, null);
      return;
    }
    // While the stored files load, the draft keeps naming them.
    if (isHydratingDraftFiles || isSyncingFiles) return;
    const next = draft(pendingSubmission);
    saveQuestionDraft(projectId, sessionId, toolCallId, next);
    syncedReply.current = questionDraftContentKey(next);
  }, [accepted, draft, isHydratingDraftFiles, isSyncingFiles, pendingSubmission, projectId, sessionId, toolCallId]);

  // The same chat open in several tabs of this browser: what is
  // answered in one tab shows in the others, so none stores its older answers over another's. Each tab keeps the
  // step it shows. A reply sent or dismissed in another tab leaves this one as it is: the chat closes the questions
  // once it shows the answer.
  const takesOtherTabs = useRef({ accepted, isSubmitting });
  takesOtherTabs.current = { accepted, isSubmitting };
  useEffect(() => {
    const key = questionDraftStorageKey(projectId, sessionId, toolCallId);
    const onStorage = (event: StorageEvent) => {
      if ((event.key !== key && event.key !== null) || takesOtherTabs.current.accepted || takesOtherTabs.current.isSubmitting) return;
      const theirs = loadQuestionDraft(projectId, sessionId, toolCallId);
      if (!theirs || questionDraftContentKey(theirs) === syncedReply.current) return;
      syncedReply.current = questionDraftContentKey(theirs);
      setResponses(theirs.responses);
      setQuestionsContext(theirs.additionalNotes);
      setPendingSubmission(theirs.pendingSubmission);
      syncStoredFiles(theirs.pendingFiles ?? []);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [projectId, sessionId, syncStoredFiles, toolCallId]);

  // How far the answers are, for the transcript's card and the folded dock.
  const answered = useMemo(() => questions.map((question) => questionAnswered(question, responses)), [questions, responses]);
  const firstOpen = answered.indexOf(false);
  const answeredKey = answered.join();
  useEffect(() => {
    onProgress?.({ answered, next: firstOpen === -1 ? null : firstOpen });
    // `answered` is new on every change of the responses; its key says whether it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answeredKey, firstOpen, onProgress]);

  // A new step starts at its top, and takes the focus when the last one had it. The body scrolls the review and a
  // single question; each question's step scrolls itself (DockSteps).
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

  const goTo = useCallback((next: number, toward?: "forward" | "back") => {
    clearTimeout(advanceTimer.current);
    if (next === stepRef.current) return;
    focusStep.current = !!bodyRef.current?.contains(document.activeElement);
    setDirection(toward ?? (next > stepRef.current ? "forward" : "back"));
    setStep(next);
  }, []);

  /** Next, Skip and a pick that moves on: the next question, or the review after the last one or an edit from it. */
  const goNext = useCallback(() => {
    const current = stepRef.current;
    if (fromReviewRef.current || current >= total - 1) {
      setFromReview(false);
      goTo(total, "forward");
    } else goTo(current + 1, "forward");
  }, [goTo, total]);

  const goBack = () => {
    const current = stepRef.current;
    setFromReview(false);
    goTo(current >= total ? total - 1 : Math.max(0, current - 1), "back");
  };

  const goToStep = (next: number) => {
    setFromReview(false);
    goTo(next);
  };

  // The dock was asked to show these questions: the first one still open, or the review.
  const lastShowSignal = useRef(showSignal);
  useEffect(() => {
    if (showSignal === lastShowSignal.current) return;
    lastShowSignal.current = showSignal;
    if (!stepped) return;
    setFromReview(false);
    goTo(firstOpen === -1 ? total : firstOpen);
    // Only a new signal moves the panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSignal]);

  // The editors by field, and the field that last had focus: attached files go there.
  const editors = useRef(new Map<string, PromptEditorHandle>());
  const editorRefs = useRef(new Map<string, (handle: PromptEditorHandle | null) => void>());
  const editorRef = (field: string) => {
    let ref = editorRefs.current.get(field);
    if (!ref) {
      ref = (handle) => {
        if (handle) editors.current.set(field, handle);
        else editors.current.delete(field);
      };
      editorRefs.current.set(field, ref);
    }
    return ref;
  };
  const activeField = useRef(NOTES_FIELD);
  const notesEditor = useRef<PromptEditorHandle>(null);

  /** References to new files at the caret of `field` (the notes when it is gone), as the composer inserts them. */
  const insertReferences = (field: string, files: readonly PendingFile[]) => {
    if (!files.length) return;
    const text = attachmentReferenceText(files);
    const editor = (field === NOTES_FIELD ? null : editors.current.get(field)) ?? notesEditor.current;
    if (editor?.insertTextAtCursor(text)) return;
    setQuestionsContext((current) => `${current}${current && !/\s$/.test(current) ? "\n" : ""}${text}`);
  };

  const attach = async (files: File[], field: string) => {
    if (!files.length || panelDisabled) return;
    const added = await addFiles(files, artifactNames);
    insertReferences(field, added);
  };

  /** A file that left the reply leaves every field's text too. */
  const removeReferences = (filename: string) => {
    const without = (text: string) => removeArtifactReferences(text, filename, sessionId);
    setQuestionsContext(without);
    setResponses((previous) => updateCustomAnswers(previous, without));
  };

  const removePending = (file: PendingFile) => {
    const index = pendingFiles.findIndex((candidate) => candidate.draftId === file.draftId);
    if (index >= 0) removeFile(index);
  };

  // Chips in the text: what each reference names, and its preview and delete.
  // A deleted file's chips leave the chip's own field with it (the editor
  // removes them), then every other field's text.
  const references: ArtifactReferenceActions = {
    describe: (filename) => {
      if (pendingFiles.some((file) => file.filename === filename)) return { state: "pending", title: `${filename}: on this device, uploaded when you send your reply` };
      if (artifactNames.includes(filename)) return { state: "artifact", title: `${filename} in this conversation's artifacts folder` };
      return { state: "unknown", title: `${filename}: not attached and not in this conversation's artifacts folder` };
    },
    preview: (filename) => {
      const pending = pendingFiles.find((file) => file.filename === filename);
      if (pending) return showPending(pending);
      previewArtifact?.(filename);
    },
    deleteFile: async (filename) => {
      const pending = pendingFiles.find((file) => file.filename === filename);
      if (pending) removePending(pending);
      else {
        setSubmitError(null);
        try {
          await deleteArtifactFile(sessionId, filename);
        } catch (deleteError) {
          setSubmitError(apiErrorMessage(deleteError, `Could not delete ${filename}`));
          return false;
        }
      }
      // After the chip's editor has removed its own chips, so its caret stays where it is.
      setTimeout(() => removeReferences(filename), 0);
      return true;
    },
  };

  // The panel is done: the answer carries its files, or a dismissal discarded
  // them. Their copies on this device go, with the draft.
  const finishReply = (kind: "reply" | "quiet" = "reply") => {
    setAccepted(kind);
    saveQuestionDraft(projectId, sessionId, toolCallId, null);
    void clearFiles().then(() => clearDraftFiles(fileScope));
  };

  const submit = async () => {
    // Files another tab added to the reply are still being read: the reply waits for them.
    if (panelDisabled || isSyncingFiles || !ready) return;
    const optimisticResponseId = pendingSubmission?.optimisticResponseId ?? crypto.randomUUID();
    const nextPendingSubmission: PendingQuestionSubmission = {
      optimisticResponseId,
      responses,
      additionalNotes: questionsContext,
    };

    setPendingSubmission(nextPendingSubmission);
    saveQuestionDraft(projectId, sessionId, toolCallId, draft(nextPendingSubmission));
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      // The files upload to the conversation first; a retry resumes the same uploads.
      const attachments = await uploadFiles(sessionId);
      const content = replyContent(questions, responses, questionsContext);
      await onSubmit({ ...content, attachments, optimisticResponseId, target: targetChoice.target });
      finishReply();
    } catch (error) {
      setSubmitError(replyFailure(error, "Failed to submit answers. Please try again."));
    } finally {
      setIsSubmitting(false);
    }
  };

  // A dismissal is a reply too: it uses the pending submission's identity, so
  // a retry after an uncertain send cannot reply twice. It is a cancel:
  // nothing written or attached here goes along, and none of it is kept.
  const dismiss = async (mode: DismissMode) => {
    if (panelDisabled || isSyncingFiles || !onDismiss) return;
    const optimisticResponseId = pendingSubmission?.optimisticResponseId ?? crypto.randomUUID();
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onDismiss({ optimisticResponseId, target: targetChoice.target, mode });
      finishReply(mode === "quiet" ? "quiet" : "reply");
    } catch (error) {
      setSubmitError(apiErrorMessage(error, "Failed to dismiss the questions. Please try again."));
    } finally {
      setIsSubmitting(false);
    }
  };

  // A pick of a question that takes one option moves on once it has shown.
  const onSelectOption = (questionIndex: number, question: AIQuestion, optionId: string) => {
    setResponses((previous) => {
      const response = getQuestionResponse(previous, question.id);
      return { ...previous, [question.id]: updateOptionSelection(response, optionId, question.allowMultiple || false) };
    });
    if (!stepped || question.allowMultiple) return;
    clearTimeout(advanceTimer.current);
    advanceTimer.current = setTimeout(() => {
      if (stepRef.current === questionIndex) goNext();
    }, AUTO_ADVANCE_MS);
  };

  // Picking Other puts the caret in its field once it shows: what follows is typing. The arrow keys pick each choice
  // on their way through a question's choices, so Other picked with them leaves the focus on its choice.
  const pickedWithArrow = useRef(false);
  const focusAnswer = useRef<number | null>(null);
  useEffect(() => {
    const questionIndex = focusAnswer.current;
    if (questionIndex === null) return;
    focusAnswer.current = null;
    const field = answerField(questionIndex);
    editors.current.get(field)?.focus();
    // The editor takes the focus without scrolling: a question taller than the dock may hold its field out of view.
    bodyRef.current?.querySelector(`[data-question-field="${field}"]`)?.scrollIntoView({ block: "nearest" });
  }, [responses]);

  const onSelectCustomAnswer = (questionIndex: number, questionId: string) => {
    clearTimeout(advanceTimer.current);
    if (!pickedWithArrow.current) focusAnswer.current = questionIndex;
    setResponses((previous) => {
      const response = getQuestionResponse(previous, questionId);
      return { ...previous, [questionId]: { ...response, selectedOptionIds: [], customAnswerActive: true } };
    });
  };

  const onChangeCustomAnswer = (questionId: string, customAnswer: string) => {
    setResponses((previous) => {
      const response = getQuestionResponse(previous, questionId);
      return { ...previous, [questionId]: { ...response, customAnswer } };
    });
  };

  // Use recommended: every open question the agent recommends an option of takes it, and the review shows them.
  const recommendable = questions.filter(
    (question, index) => !answered[index] && question.recommendedOptionId && question.options.some((option) => option.id === question.recommendedOptionId),
  );
  const applyRecommended = () => {
    setResponses((previous) => {
      const next = { ...previous };
      for (const question of recommendable) {
        next[question.id] = { ...getQuestionResponse(previous, question.id), selectedOptionIds: [question.recommendedOptionId!], customAnswerActive: false };
      }
      return next;
    });
    setFromReview(false);
    goTo(total, "forward");
  };

  if (questions.length === 0) {
    return null;
  }

  const replyMoveNote =
    replyDefaults && replyTarget && !replyDefaults.workerFixed
      ? workerMoveNote({
          subject: "Your reply",
          target: replyTarget.workerLabel,
          chatWorker: replyDefaults.chatWorkerLabel,
          chatSettled: replyDefaults.chatSettled,
          chatWorkerUsable: chatWorkerUsable(workers, workersQuery.data?.status === 200, replyDefaults.chatWorkerLabel),
        })
      : null;

  const renderQuestion = (q: AIQuestion, questionIndex: number) => {
    const response = getQuestionResponse(responses, q.id);
    const showCustomAnswer = Boolean(q.allowMultiple || response.customAnswerActive);
    const questionKey = `${panelId}-${questionIndex}`;
    const choiceType = q.allowMultiple ? "checkbox" : "radio";
    const field = answerField(questionIndex);
    return (
      <div className="space-y-2">
        <div>
          <div id={`${questionKey}-question`}>
            <RequestMarkdown text={q.question} className="font-medium text-foreground" />
          </div>
          {q.allowMultiple ? <p className="mt-0.5 text-xs text-muted-foreground">Choose any that apply</p> : null}
        </div>
        <div
          role={q.allowMultiple ? "group" : "radiogroup"}
          aria-labelledby={`${questionKey}-question`}
          className="grid gap-2 @xl/dock:grid-cols-2"
          onKeyDown={(event) => {
            pickedWithArrow.current = event.key.startsWith("Arrow");
          }}
          onPointerDown={() => {
            pickedWithArrow.current = false;
          }}
        >
          {q.options.map((opt) => {
            const isSelected = response.selectedOptionIds.includes(opt.id) && (!response.customAnswerActive || Boolean(q.allowMultiple));
            const isRecommended = q.recommendedOptionId === opt.id;
            return (
              <OptionCard
                key={opt.id}
                type={choiceType}
                name={`${questionKey}-choice`}
                selected={isSelected}
                disabled={panelDisabled}
                onSelect={() => onSelectOption(questionIndex, q, opt.id)}
              >
                <OptionText option={opt} recommended={isRecommended} />
              </OptionCard>
            );
          })}
          {!q.allowMultiple && (
            <OptionCard
              type="radio"
              name={`${questionKey}-choice`}
              selected={response.customAnswerActive}
              disabled={panelDisabled}
              onSelect={() => onSelectCustomAnswer(questionIndex, q.id)}
            >
              <p className="font-medium text-sm">Other</p>
              <p className="text-xs text-muted-foreground mt-0.5">Enter a custom answer</p>
            </OptionCard>
          )}
        </div>
        {showCustomAnswer && (
          <>
            <span id={`${questionKey}-custom`} className="sr-only">
              Custom answer for
            </span>
            {/* The composer's text field: pasted files, @-mentions and chips. */}
            <div
              data-question-field={field}
              className={ANSWER_FIELD_CLASS}
              onFocus={() => {
                activeField.current = field;
              }}
            >
              <PromptEditor
                ref={editorRef(field)}
                value={response.customAnswer}
                onValueChange={(value) => onChangeCustomAnswer(q.id, value)}
                variant="embedded"
                disabled={panelDisabled}
                placeholder={q.allowMultiple ? "Custom answer (optional)..." : "Enter your answer..."}
                aria-labelledby={`${questionKey}-custom ${questionKey}-question`}
                mentions
                sessionId={sessionId}
                references={references}
                onPasteFiles={(files) => void attach(files, field)}
              />
            </div>
          </>
        )}
      </div>
    );
  };

  const dismissButton = onDismiss ? (
    <DismissRequestButton
      compact
      disabled={panelDisabled}
      onDismiss={(mode) => void dismiss(mode)}
      quietDescription="The questions close without telling the agent: nothing wakes or starts it. What you wrote and attached here is discarded."
      tellDescription="The agent is told only that you dismissed them: a waiting agent wakes, one that ended its turn starts again. What you wrote and attached here is discarded."
    />
  ) : null;

  // Beside Continue: what it waits for, or with several questions, how many it sends without an answer. Notes stand in
  // for the answers left open: a single question takes them as its answer.
  const openCount = answered.filter((done) => !done).length;
  const hasNotes = questionsContext.trim().length > 0;
  const replyHint =
    openCount === 0
      ? null
      : stepped
        ? hasNotes
          ? { text: `${openCount} unanswered`, title: "They go to the agent without an answer, next to your note" }
          : { text: `${openCount} to go`, title: "Answer them, or write a note to send without their answers" }
        : hasNotes
          ? null
          : { text: "Pick or write an answer", title: undefined };
  const replyHintId = `${panelId}-reply-hint`;
  const continueButton = (
    <Button
      type="button"
      size="sm"
      onClick={() => void submit()}
      className={COMPACT_BUTTON}
      disabled={panelDisabled || isSyncingFiles || !ready}
      aria-describedby={replyHint ? replyHintId : undefined}
    >
      {isSubmitting ? "Submitting..." : "Continue"}
      {isSubmitting ? <Loader2 className="size-3.5 animate-spin" /> : <ArrowRight className="size-3.5" />}
    </Button>
  );

  const status =
    accepted === "quiet" ? "Dismissed without telling the agent." : accepted ? "Your reply is on its way to the agent." : null;
  const statusNote =
    status || submitError ? (
      <>
        {status ? (
          <p role="status" className="text-muted-foreground">
            {status}
          </p>
        ) : null}
        {submitError ? <p className="text-destructive">{submitError}</p> : null}
      </>
    ) : null;

  // The reply is the composer: its files, its notes, then Dismiss / Continue. Files chosen with its paperclip go
  // to the field that last had focus; files dropped on it or pasted into it, to the notes. Its model and worker are the
  // composer's, right below the dock.
  const reply = (
    <div
      data-question-field={NOTES_FIELD}
      onFocus={(event) => {
        if (event.target instanceof Element && event.target.closest(".prompt-editor")) activeField.current = NOTES_FIELD;
      }}
    >
      <Composer
        label="Your reply"
        busy={panelDisabled}
        editorRef={notesEditor}
        text={questionsContext}
        onTextChange={setQuestionsContext}
        textLabel="Additional context"
        placeholder="Additional context (optional)..."
        onKeyDown={(event) => {
          // Enter continues as it sends in the chat input: on a desktop only. On a touch device it adds a line.
          if (!enterSends(event) || !ready || panelDisabled) return false;
          event.preventDefault();
          void submit();
          return true;
        }}
        sessionId={sessionId}
        references={references}
        files={upload}
        onAddFiles={(files, source) => void attach(files, source === "picker" ? activeField.current : NOTES_FIELD)}
        onRemovePending={(file) => {
          removePending(file);
          removeReferences(file.filename);
        }}
        artifacts={artifacts}
        model={null}
        worker={null}
        chips={<span className="min-w-0 truncate px-1 text-[11px] text-muted-foreground">{replyNote}</span>}
        actions={
          <>
            {replyHint ? (
              <span id={replyHintId} title={replyHint.title} className="px-1 text-xs text-muted-foreground tabular-nums">
                {replyHint.text}
              </span>
            ) : null}
            {dismissButton}
            {continueButton}
          </>
        }
      />
      {replyMoveNote ? (
        <p role="status" className="px-1 pt-1 text-[11px] text-muted-foreground [overflow-wrap:anywhere]">
          {replyMoveNote}
        </p>
      ) : null}
    </div>
  );

  const current = reviewing ? undefined : questions[step];
  const nextLabel = fromReview ? "Back to review" : step >= total - 1 ? "Review" : "Next";

  return (
    <section
      aria-label={stepped ? "The agent's questions" : "The agent's question"}
      className={DOCK_PANEL_CLASS}
      // Files dropped on a field go to it; anywhere else in the panel, to the notes.
      onDragOver={(event) => {
        if (!panelDisabled && event.dataTransfer.types.includes("Files")) event.preventDefault();
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        const field = event.target instanceof Element ? event.target.closest("[data-question-field]")?.getAttribute("data-question-field") : null;
        void attach(Array.from(event.dataTransfer.files), field ?? NOTES_FIELD);
      }}
    >
      {/* The head: where the answers are, the requests switch, Use recommended and Minimize. */}
      <div {...dockHeadMinimizeProps(onMinimize)} className={cn(DOCK_HEAD_CLASS, onMinimize && "cursor-pointer")}>
        {reviewing ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="-ml-1.5 size-6 cursor-pointer text-sky-800 hover:bg-sky-500/10 dark:text-sky-200"
            onClick={goBack}
            disabled={panelDisabled}
            aria-label="Back to the last question"
            title="Back to the last question"
          >
            <ArrowLeft className="size-3.5" />
          </Button>
        ) : (
          <MessageCircleQuestion aria-hidden="true" className="size-4 shrink-0 text-sky-700 dark:text-sky-300" />
        )}
        <span className={DOCK_TITLE_CLASS}>
          {!stepped ? (
            "The agent's question"
          ) : reviewing ? (
            "Review your answers"
          ) : (
            <>
              Question <span className="tabular-nums">{step + 1}</span> of {total}
            </>
          )}
        </span>
        {stepped ? <StepBar questions={questions} responses={responses} step={step} disabled={panelDisabled} onGo={goToStep} /> : null}
        {switcher}
        <span className="flex-1" />
        {stepped && recommendable.length > 0 && !panelDisabled ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={applyRecommended}
            className="h-6 shrink-0 cursor-pointer gap-1 px-1.5 text-xs text-sky-800 hover:bg-sky-500/10 dark:text-sky-200"
            // A narrow dock shows only the mark and the count: the name says what it does.
            aria-label={`Use recommended (${recommendable.length})`}
            title="Answer every open question that has a recommendation with it, then review"
          >
            <Sparkles aria-hidden="true" className="size-3.5" />
            <span className="hidden @md/dock:inline">Use recommended</span>
            <span className="tabular-nums opacity-70">({recommendable.length})</span>
          </Button>
        ) : null}
        {onMinimize ? <DockMinimizeButton onMinimize={onMinimize} /> : null}
      </div>

      {stepped && !reviewing ? (
        <>
          {/* Every question in the same cell: the steps share the tallest one's height, and each scrolls its own. */}
          <DockSteps ref={bodyRef} count={total} step={step} direction={direction} render={(index) => renderQuestion(questions[index]!, index)} />
          {/* Under the step, by Dismiss and Next: the step's own scroll never hides it. */}
          {statusNote ? <div className="shrink-0 px-3 pb-2 text-xs">{statusNote}</div> : null}
        </>
      ) : (
        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
          {!stepped ? (
            <div className="space-y-3">
              {renderQuestion(questions[0]!, 0)}
              {reply}
            </div>
          ) : (
            <div className="space-y-3 animate-in fade-in-0 duration-200">
              <ol className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                {questions.map((question, index) => (
                  <li key={index} className="flex min-w-0 items-start gap-2.5 px-3 py-2">
                    <span
                      className={cn(
                        "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums",
                        answered[index] ? "bg-primary text-primary-foreground" : "border border-dashed border-amber-600 text-amber-700 dark:border-amber-400 dark:text-amber-300",
                      )}
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <RequestMarkdown text={question.question} compact className="text-muted-foreground" />
                      {answered[index] ? (
                        <p className="mt-0.5 line-clamp-3 text-sm font-medium text-foreground [overflow-wrap:anywhere]">{answerSummary(question, responses)}</p>
                      ) : (
                        <p className="mt-0.5 text-sm font-medium text-amber-700 dark:text-amber-300">Not answered yet</p>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant={answered[index] ? "ghost" : "outline"}
                      size="sm"
                      className="h-6 shrink-0 cursor-pointer px-2 text-xs"
                      disabled={panelDisabled}
                      onClick={() => {
                        setFromReview(true);
                        goTo(index, "back");
                      }}
                    >
                      {answered[index] ? "Edit" : "Answer"}
                    </Button>
                  </li>
                ))}
              </ol>
              {reply}
            </div>
          )}
          {statusNote ? <div className="pt-2 text-xs">{statusNote}</div> : null}
        </div>
      )}

      {/* A question's step: Back, Dismiss, and Next (Skip while it has no answer). */}
      {stepped && current ? (
        <div className={DOCK_FOOT_CLASS}>
          <Button type="button" variant="ghost" size="sm" className={cn(COMPACT_BUTTON, "px-2")} onClick={goBack} disabled={panelDisabled || step === 0}>
            <ArrowLeft className="size-3.5" />
            Back
          </Button>
          <span className="flex-1" />
          {dismissButton}
          {answered[step] ? (
            <Button type="button" size="sm" className={COMPACT_BUTTON} onClick={goNext} disabled={panelDisabled}>
              {nextLabel}
              <ArrowRight className="size-3.5" />
            </Button>
          ) : (
            <Button type="button" variant="outline" size="sm" className={COMPACT_BUTTON} onClick={goNext} disabled={panelDisabled}>
              {fromReview ? "Back to review" : "Skip"}
            </Button>
          )}
        </div>
      ) : null}
      <LocalFilePreviewDialog file={previewPending} onClose={() => setPreviewPending(null)} />
    </section>
  );
}
