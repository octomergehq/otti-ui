/**
 * The questions dock: the agent's open questions
 * wait above the composer, where the requests banner is, instead of in the
 * transcript, so they never scroll away while the agent goes on working.
 * It shows one request at a time (the newest, or the one the user
 * chose) as a panel of steps (questions-panel.tsx), and Minimize folds it into
 * a banner whose Answer opens the first question still unanswered. The
 * transcript keeps a small card where the agent asked (`AskedQuestionsCard`):
 * how far the answers are, and Answer, which shows that request in the dock.
 *
 * A request's questions come from the step that asked them: from the loaded
 * transcript (the window never summarizes ask_user_questions inputs), else
 * loaded on their own by the call (`loadToolCallItem`). A request with a
 * reply in the queue leaves the dock; removing the reply brings it back.
 *
 * A team member reading a shared session gets the dock too, read-only
 * (`readOnly`, the shared session's page): the same steps and bar without
 * anything to choose, write or send (read-only-questions-panel.tsx), a folded
 * banner whose Show unfolds it, and a card whose View shows the request there;
 * both say whose answer the questions wait for.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState, useEffect, type ReactNode } from "react";
import { ArrowDown, ChevronLeft, ChevronRight, ChevronUp, Loader2, MessageCircleQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AIQuestion, ResponseNode } from "../../../shared/conversation";
import { markdownPlainText } from "../../../shared/markdown-text";
import { isQuestionToolCall, toolEntries } from "../../../shared/tool-display-data";
import type { UserRequestSummary } from "../../../shared/user-requests";
import { useChatAccess } from "./chat-access";
import type { AvailableArtifact } from "./composer";
import { requestQuestions } from "./pending-requests";
import { QuestionsPanel, type QuestionsDismissal, type QuestionsProgress, type QuestionsReply } from "./questions-panel";
import { ReadOnlyQuestionsPanel } from "./read-only-questions-panel";

/** What the transcript's cards read of the dock. */
export type QuestionsDockValue = {
  /** The requests the dock answers: the open question requests without a reply in the queue. */
  ids: ReadonlySet<string>;
  /** The request the dock shows, or null. */
  dockedId: string | null;
  /** The dock is folded into its banner. */
  minimized: boolean;
  /** How far the answers to each request are, as its panel last reported. */
  progress: ReadonlyMap<string, QuestionsProgress>;
  /** Show a request in the dock, unfolded, at its first question still unanswered. */
  show: (toolCallId: string) => void;
};

/** Provided by the chat around its transcript and composer, and read-only by a shared session's page; null where
 * nothing shows the questions in a dock (the owner's preview from Latest). */
export const QuestionsDockContext = createContext<QuestionsDockValue | null>(null);

/** The questions ask_user_questions call `toolCallId` of `item` asks, or null. */
export function askedQuestionsOf(item: ResponseNode | null | undefined, toolCallId: string): AIQuestion[] | null {
  if (!item || item.type !== "assistant_message") return null;
  for (const call of toolEntries(item.toolCalls)) if (isQuestionToolCall(call) && call.id === toolCallId) return call.input.questions;
  return null;
}

/** The questions call `toolCallId` asks, from the loaded items, or null when no loaded item holds it. */
export function askedQuestionsIn(items: Readonly<Record<string, ResponseNode>>, toolCallId: string): AIQuestion[] | null {
  for (const item of Object.values(items)) {
    const questions = askedQuestionsOf(item, toolCallId);
    if (questions) return questions;
  }
  return null;
}

function sameProgress(left: QuestionsProgress | undefined, right: QuestionsProgress): boolean {
  return !!left && left.next === right.next && left.answered.length === right.answered.length && left.answered.every((done, index) => done === right.answered[index]);
}

/**
 * The dock's state: which request it shows (the newest open one, until the
 * user chooses another), whether it is folded, and how far each request's
 * answers are. `requests`: the open question requests without a queued
 * reply, oldest first.
 */
export function useQuestionsDockController(requests: readonly UserRequestSummary[]) {
  const [selected, setSelected] = useState<string | null>(null);
  // Folded for one request: a new request shows unfolded.
  const [minimizedId, setMinimizedId] = useState<string | null>(null);
  const [progress, setProgress] = useState<ReadonlyMap<string, QuestionsProgress>>(() => new Map());
  const [showSignal, setShowSignal] = useState(0);
  const ids = useMemo(() => new Set(requests.map((request) => request.toolCallId)), [requests]);
  const dockedId = selected && ids.has(selected) ? selected : (requests.at(-1)?.toolCallId ?? null);
  const minimized = dockedId !== null && minimizedId === dockedId;
  const show = useCallback((toolCallId: string) => {
    setSelected(toolCallId);
    setMinimizedId(null);
    setShowSignal((count) => count + 1);
  }, []);
  const select = useCallback((toolCallId: string) => setSelected(toolCallId), []);
  const minimize = useCallback(() => setMinimizedId(dockedId), [dockedId]);
  const reportProgress = useCallback((toolCallId: string, next: QuestionsProgress) => {
    setProgress((current) => {
      if (sameProgress(current.get(toolCallId), next)) return current;
      const updated = new Map(current);
      updated.set(toolCallId, next);
      return updated;
    });
  }, []);
  const value = useMemo<QuestionsDockValue>(() => ({ ids, dockedId, minimized, progress, show }), [ids, dockedId, minimized, progress, show]);
  return { value, requests, dockedId, minimized, showSignal, select, minimize, reportProgress };
}

export type QuestionsDockController = ReturnType<typeof useQuestionsDockController>;

/**
 * The questions of the docked request: from the loaded items, else loaded by
 * the call. Kept once known, so the transcript unloading the step that asked
 * them takes nothing from the dock.
 */
function useAskedQuestions(toolCallId: string | null, items: Readonly<Record<string, ResponseNode>>, load: (toolCallId: string) => Promise<ResponseNode | null>) {
  const known = useRef(new Map<string, AIQuestion[]>());
  const fromItems = useMemo(() => (toolCallId ? askedQuestionsIn(items, toolCallId) : null), [items, toolCallId]);
  if (toolCallId && fromItems) known.current.set(toolCallId, fromItems);
  const [, setLoaded] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const questions = toolCallId ? (known.current.get(toolCallId) ?? null) : null;
  const missing = !!toolCallId && !questions;
  useEffect(() => {
    if (!missing || !toolCallId) return;
    let cancelled = false;
    setFailed(null);
    load(toolCallId).then(
      (item) => {
        if (cancelled) return;
        const found = askedQuestionsOf(item, toolCallId);
        if (!found) return setFailed(toolCallId);
        known.current.set(toolCallId, found);
        setLoaded((count) => count + 1);
      },
      () => {
        if (!cancelled) setFailed(toolCallId);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, load, missing, toolCallId]);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  return { questions, failed: !!toolCallId && failed === toolCallId, retry };
}

/** The dock's switch between several open question requests, oldest first. */
function RequestSwitcher({ index, count, onSelect }: { index: number; count: number; onSelect: (index: number) => void }) {
  return (
    <span role="group" aria-label="Open questions" className="flex shrink-0 items-center text-[11px] tabular-nums text-sky-800 dark:text-sky-300">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="size-5 cursor-pointer hover:bg-sky-500/10"
        disabled={index === 0}
        onClick={() => onSelect(index - 1)}
        aria-label="Earlier questions"
        title="Earlier questions"
      >
        <ChevronLeft className="size-3.5" />
      </Button>
      <span aria-label={`Questions ${index + 1} of ${count}`}>
        {index + 1}/{count}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="size-5 cursor-pointer hover:bg-sky-500/10"
        disabled={index === count - 1}
        onClick={() => onSelect(index + 1)}
        aria-label="Later questions"
        title="Later questions"
      >
        <ChevronRight className="size-3.5" />
      </Button>
    </span>
  );
}

/**
 * The folded dock: the requests banner's look, the next question to answer, and Answer, which unfolds it there. A team
 * member's read (`readOnly`) names whom the agent asked and shows the first question, with Show.
 */
function FoldedQuestions({
  questions,
  progress,
  others,
  onAnswer,
  readOnly = false,
}: {
  questions: readonly string[];
  progress: QuestionsProgress | undefined;
  others: number;
  onAnswer: () => void;
  readOnly?: boolean;
}) {
  const whom = useAskedWhom();
  const total = questions.length;
  const answered = progress?.answered.filter(Boolean).length ?? 0;
  const next = progress ? progress.next : 0;
  const line =
    next === null
      ? total === 1
        ? "Answered: send your reply"
        : "Every question has an answer: review and send"
      : `${total > 1 ? `${next + 1}. ` : ""}${questions[next] ?? ""}`;
  return (
    <div role="region" aria-label="The agent's questions" className="rounded-lg border border-sky-500/30 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:bg-sky-950 dark:text-sky-200">
      <div className="flex min-w-0 items-start gap-2">
        <MessageCircleQuestion aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-700 dark:text-sky-300" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="font-medium text-sky-950 dark:text-sky-100">
            {total === 1 ? `The agent asked ${whom} a question` : `The agent asked ${whom} ${total} questions`}
            {total > 1 && answered > 0 ? <span className="font-normal text-sky-800/80 dark:text-sky-300/80"> · {answered} answered</span> : null}
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-foreground" title={questions.map((question, index) => `${index + 1}. ${question}`).join("\n")}>
              {line}
            </span>
            {others > 0 ? (
              <span className="hidden shrink-0 text-sky-800/75 sm:inline dark:text-sky-300/80">
                +{others} more {others === 1 ? "request" : "requests"}
              </span>
            ) : null}
            <Button type="button" size="sm" variant="outline" className="h-6 shrink-0 cursor-pointer gap-0.5 px-2 text-xs" onClick={onAnswer}>
              {readOnly ? "Show" : "Answer"}
              <ChevronUp aria-hidden="true" className="size-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Whom the agent asked, as the chat on screen says it: "you", or in a team member's read the session's owner by name
 * ("you" again when the owner reads their own session through the team). */
function useAskedWhom(): string {
  const access = useChatAccess();
  return access.readOnly && access.ownerName ? access.ownerName : "you";
}

/** The dock's props: an answering dock's (the chat's), or a team member's read-only one (`readOnly`). */
type QuestionsDockProps = {
  controller: QuestionsDockController;
  /** The loaded items of the conversation, which hold the questions of the requests the transcript shows. */
  items: Readonly<Record<string, ResponseNode>>;
  loadToolCallItem: (toolCallId: string) => Promise<ResponseNode | null>;
  sessionId: string;
} & (
  | {
      readOnly?: undefined;
      /** The draft scope of the replies (`sessionTargetScopeKey`). */
      projectId: string;
      artifacts?: readonly AvailableArtifact[];
      onSubmit: (toolCallId: string, questions: AIQuestion[], reply: QuestionsReply) => Promise<void>;
      onDismiss?: (toolCallId: string, dismissal: QuestionsDismissal) => Promise<void>;
      /** A teammate's replies with the owner's prompt access: their files upload through this team. */
      team?: string;
      /** What a reply's foot says it runs on. */
      replyNote?: string;
    }
  | {
      /** A team member reads the questions: who answers them, in the panel's foot. */
      readOnly: { note: ReactNode };
    }
);

/**
 * The dock above the composer: the docked request's panel, or its folded
 * banner. The panel stays mounted while folded, so nothing written or
 * attached in it is lost. A team member's dock (`readOnly`) shows the
 * read-only panel instead.
 */
export function QuestionsDock(props: QuestionsDockProps) {
  const { controller, items, loadToolCallItem, sessionId } = props;
  const { requests, dockedId, minimized, showSignal, select, minimize, reportProgress } = controller;
  const asked = useAskedQuestions(dockedId, items, loadToolCallItem);
  const onProgress = useCallback((progress: QuestionsProgress) => {
    if (dockedId) reportProgress(dockedId, progress);
  }, [dockedId, reportProgress]);
  const index = requests.findIndex((request) => request.toolCallId === dockedId);
  const request = requests[index];
  if (!dockedId || !request) return null;
  const questions = asked.questions;
  const switcher = requests.length > 1 ? <RequestSwitcher index={index} count={requests.length} onSelect={(next) => select(requests[next]!.toolCallId)} /> : null;
  return (
    <div className="mb-2">
      {minimized ? (
        <FoldedQuestions
          questions={questions ? questions.map((question) => markdownPlainText(question.question)) : requestQuestions(request)}
          progress={controller.value.progress.get(dockedId)}
          others={requests.length - 1}
          onAnswer={() => controller.value.show(dockedId)}
          readOnly={!!props.readOnly}
        />
      ) : null}
      {questions ? (
        <div hidden={minimized}>
          {props.readOnly ? (
            <ReadOnlyQuestionsPanel key={dockedId} questions={questions} note={props.readOnly.note} onMinimize={minimize} switcher={switcher} />
          ) : (
            <QuestionsPanel
              key={dockedId}
              questions={questions}
              projectId={props.projectId}
              sessionId={sessionId}
              toolCallId={dockedId}
              artifacts={props.artifacts}
              onSubmit={(reply) => props.onSubmit(dockedId, questions, reply)}
              onDismiss={props.onDismiss ? (dismissal) => props.onDismiss!(dockedId, dismissal) : undefined}
              onMinimize={minimize}
              onProgress={onProgress}
              showSignal={showSignal}
              switcher={switcher}
              team={props.team}
              replyNote={props.replyNote}
            />
          )}
        </div>
      ) : minimized ? null : (
        <div
          role="status"
          className="flex min-w-0 items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:bg-sky-950 dark:text-sky-200"
        >
          {asked.failed ? (
            <>
              <MessageCircleQuestion aria-hidden="true" className="size-4 shrink-0 text-sky-700 dark:text-sky-300" />
              <span className="min-w-0 flex-1">The agent's questions could not be loaded.</span>
              <Button type="button" size="sm" variant="outline" className="h-6 shrink-0 cursor-pointer px-2 text-xs" onClick={asked.retry}>
                Try again
              </Button>
            </>
          ) : (
            <>
              <Loader2 aria-hidden="true" className="size-3.5 shrink-0 animate-spin" />
              <span className="min-w-0 flex-1">Loading the agent's questions…</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Where the agent asked, in the transcript: a card with how many questions it
 * asked, how far the answers are, and Answer, which shows them in the dock
 * ("Answering below" while the dock shows them). A team member's card says
 * whose answer they wait for, with View ("Showing below").
 */
export function AskedQuestionsCard({ toolCallId, questions, replied }: { toolCallId: string; questions: AIQuestion[]; replied: false | "reply" | "quiet" }) {
  const dock = useContext(QuestionsDockContext);
  const access = useChatAccess();
  const count = questions.length;
  const progress = dock?.progress.get(toolCallId);
  const answered = progress?.answered.filter(Boolean).length ?? 0;
  const inDock = !!dock && dock.ids.has(toolCallId);
  const showing = inDock && dock.dockedId === toolCallId && !dock.minimized;
  const status = access.readOnly
    ? `waiting for ${access.ownerName ? `${access.ownerName}'s` : "your"} answer`
    : replied === "quiet"
      ? "dismissed without telling the agent"
      : replied
        ? "your reply is on its way to the agent"
        : count > 1 && answered > 0
          ? `${answered} of ${count} answered`
          : null;
  return (
    <div
      role="note"
      className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl border border-border bg-muted/30 px-3 py-2 text-sm"
      title={questions.map((question, index) => `${index + 1}. ${markdownPlainText(question.question)}`).join("\n")}
    >
      <MessageCircleQuestion aria-hidden="true" className="size-4 shrink-0 text-sky-600 dark:text-sky-400" />
      {/* At least this wide: on a phone, the dots and Answer wrap under the text rather than squeeze it. */}
      <span className="min-w-0 flex-1 basis-56">
        <span className="font-medium text-foreground">{count === 1 ? "The agent asked a question" : `The agent asked ${count} questions`}</span>
        {status ? <span className="text-muted-foreground"> · {status}</span> : null}
      </span>
      {!replied && count > 1 && progress ? (
        <span aria-hidden="true" className="flex shrink-0 items-center gap-1">
          {progress.answered.map((done, index) => (
            <span key={index} className={cn("size-1.5 rounded-full", done ? "bg-primary" : "bg-border")} />
          ))}
        </span>
      ) : null}
      {!replied && inDock ? (
        showing ? (
          <button
            type="button"
            onClick={() => dock.show(toolCallId)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-500/10 dark:text-sky-300"
            title={access.readOnly ? "The questions show at the bottom of the page, read-only" : "The questions are in the dock above the composer"}
          >
            {access.readOnly ? "Showing below" : "Answering below"}
            <ArrowDown aria-hidden="true" className="size-3.5" />
          </button>
        ) : (
          <Button type="button" size="sm" variant="outline" className="h-7 shrink-0 cursor-pointer px-2.5 text-xs" onClick={() => dock.show(toolCallId)}>
            {access.readOnly ? "View" : "Answer"}
          </Button>
        )
      ) : null}
    </div>
  );
}
