/**
 * The agent's open questions: where they wait while the agent goes on working, out of the transcript's way and never
 * taller than the page.
 *
 * - The Questions tab (questions-panel.tsx) shows one request at a time, the newest or the one the user chose: on a
 *   large desktop in the chat's sidebar, where Questions heads the strip while the agent asks, shows as a chat with
 *   open requests opens, and a new request opens it over the conversation's tabs (chat-side-panel.tsx, which also opens a
 *   folded sidebar for requests not seen before), and below a large desktop in a dialog (questions-dialog.tsx),
 *   the whole screen on a phone, which Answer opens and Minimize hides. The panel stays mounted while it is hidden, in the
 *   sidebar as in the dialog, so nothing written or attached in it is lost: on a large desktop it renders into an
 *   element of its own that moves into the sidebar's tab while the tab shows.
 * - While the tab doesn't show, a banner above the composer says the next question to answer (`QuestionsBanner`): one
 *   line in the other banners' look, with the question tone's mark. The whole banner is its Answer.
 * - The transcript keeps a small card where the agent asked (`AskedQuestionsCard`): how far the answers are, and
 *   Answer, which shows that request.
 *
 * A request's questions come from the step that asked them: from the loaded
 * transcript (the window never summarizes ask_user_questions inputs), else
 * loaded on their own by the call (`loadToolCallItem`). A request with a
 * reply in the queue leaves them; removing the reply brings it back. The files
 * the questions link are that step's, as a message's are: read on its worker,
 * from its working directory (`askedFrom`).
 *
 * A team member reading a shared session gets them too, read-only
 * (`readOnly`, the shared session's page): the same steps and bar without
 * anything to choose, write or send (read-only-questions-panel.tsx), a banner
 * whose Show shows them, and a card whose View does; both say whose answer the
 * questions wait for. One with the owner's prompt access answers them, and gets
 * the panel, the banner and the card as the owner does.
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, ChevronLeft, ChevronRight, Loader2, MessageCircleQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WorkerFileOriginContext } from "@/components/ui/worker-file-link-context";
import { TONE } from "@/app/sidebar/tones";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { cn } from "@/lib/utils";
import type { AIQuestion, ResponseNode } from "../../../shared/conversation";
import { markdownPlainText } from "../../../shared/markdown-text";
import { isQuestionToolCall, toolEntries } from "../../../shared/tool-display-data";
import type { UserRequestSummary } from "../../../shared/user-requests";
import type { WorkerFileOrigin } from "../../../shared/worker-file-reference";
import { readsRequestsOnly, useChatAccess } from "./chat-access";
import { useChatSidebar, useOptionalChatSidePanel } from "./chat-side-panel";
import { ChatSidebarBody, ChatSidebarHead } from "./chat-sidebar/chat-sidebar-head";
import type { QuestionsBadge } from "./chat-sidebar/types";
import type { AvailableArtifact } from "./composer";
import { requestQuestions } from "./pending-requests";
import { QuestionsDialog } from "./questions-dialog";
import {
  QUESTIONS_TAB_CLASS,
  QuestionsPanel,
  QuestionsTitle,
  type QuestionsDismissal,
  type QuestionsPlacement,
  type QuestionsProgress,
  type QuestionsReply,
  type QuestionsReplyChips,
} from "./questions-panel";
import { ReadOnlyQuestionsPanel } from "./read-only-questions-panel";

/** What the transcript's cards read of the open questions. */
export type OpenQuestionsValue = {
  /** The requests the questions answer: the open question requests without a reply in the queue. */
  ids: ReadonlySet<string>;
  /** The request the Questions tab shows, or null. */
  shownId: string | null;
  /** The Questions tab is on screen: the sidebar's, or the dialog open. */
  showing: boolean;
  /** The page has the chat's sidebar (a large desktop), where the Questions tab is a tab of it. */
  inSidebar: boolean;
  /** How far the answers to each request are, as its panel last reported. */
  progress: ReadonlyMap<string, QuestionsProgress>;
  /** Show a request in the Questions tab, at its first question still unanswered: the sidebar's tab, unfolding the
   * sidebar, or the dialog. */
  show: (toolCallId: string) => void;
};

/** Provided by the chat around its transcript and composer, and read-only by a shared session's page; null where
 * nothing shows the open questions (the owner's preview from Latest). */
export const OpenQuestionsContext = createContext<OpenQuestionsValue | null>(null);

/** The questions a call asks, and the step that asked them (null when it recorded no worker). */
type AskedQuestions = { questions: AIQuestion[]; askedFrom: WorkerFileOrigin | null };

/** The questions ask_user_questions call `toolCallId` of `item` asks, or null. */
function askedQuestionsOf(item: ResponseNode | null | undefined, toolCallId: string): AskedQuestions | null {
  if (!item || item.type !== "assistant_message") return null;
  for (const call of toolEntries(item.toolCalls))
    if (isQuestionToolCall(call) && call.id === toolCallId) return { questions: call.input.questions, askedFrom: item.fileOrigin ?? null };
  return null;
}

/** The questions call `toolCallId` asks, from the loaded items, or null when no loaded item holds it. */
function askedQuestionsIn(items: Readonly<Record<string, ResponseNode>>, toolCallId: string): AskedQuestions | null {
  for (const item of Object.values(items)) {
    const asked = askedQuestionsOf(item, toolCallId);
    if (asked) return asked;
  }
  return null;
}

function sameProgress(left: QuestionsProgress | undefined, right: QuestionsProgress): boolean {
  return !!left && left.next === right.next && left.answered.length === right.answered.length && left.answered.every((done, index) => done === right.answered[index]);
}

/** What the sidebar strip's Questions says: how many of the open requests' questions have no answer yet, as their
 * panels last reported (all of a request's when it hasn't shown yet); null without open requests. */
function questionsBadge(requests: readonly UserRequestSummary[], progress: ReadonlyMap<string, QuestionsProgress>): QuestionsBadge {
  if (!requests.length) return null;
  let total = 0;
  let remaining = 0;
  for (const request of requests) {
    const count = requestQuestions(request).length;
    const known = progress.get(request.toolCallId);
    total += count;
    remaining += known ? known.answered.filter((done) => !done).length : count;
  }
  return { remaining, total, requests: requests.length };
}

/**
 * The open questions' state: which request the Questions tab shows (the newest open one, until the user chooses
 * another), whether the dialog is open where the sidebar isn't, and how far each request's answers are. `requests`: the
 * open question requests without a queued reply, oldest first; `caughtUp`: the chat has read them since it was opened.
 * It tells the chat's side panel which are open, which puts Questions in the sidebar's strip.
 */
export function useOpenQuestions(requests: readonly UserRequestSummary[], caughtUp: boolean) {
  const sidePanel = useOptionalChatSidePanel();
  const sidebar = sidePanel?.sidebar ?? null;
  const openPanel = sidePanel?.openPanel;
  const reportQuestions = sidePanel?.reportQuestions;
  const [selected, setSelected] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [progress, setProgress] = useState<ReadonlyMap<string, QuestionsProgress>>(() => new Map());
  const [showSignal, setShowSignal] = useState(0);
  const ids = useMemo(() => new Set(requests.map((request) => request.toolCallId)), [requests]);
  const shownId = selected && ids.has(selected) ? selected : (requests.at(-1)?.toolCallId ?? null);
  // The sidebar's Questions tab shows, unfolded.
  const inTab = sidebar !== null && sidebar.tab === "questions" && !sidebar.folded;
  const showing = shownId !== null && (sidebar ? inTab : dialogOpen);
  const besideSidebar = useRef(sidebar !== null);
  besideSidebar.current = sidebar !== null;

  // The side panel learns which requests are open (null once this chat is gone).
  const idsKey = requests.map((request) => request.toolCallId).join("\n");
  useEffect(() => {
    reportQuestions?.(idsKey ? idsKey.split("\n") : [], caughtUp);
  }, [caughtUp, idsKey, reportQuestions]);
  useEffect(() => () => reportQuestions?.(null), [reportQuestions]);
  // The dialog closes with the last request.
  useEffect(() => {
    if (!shownId) setDialogOpen(false);
  }, [shownId]);

  const show = useCallback(
    (toolCallId: string) => {
      setSelected(toolCallId);
      setShowSignal((count) => count + 1);
      if (besideSidebar.current) openPanel?.("questions");
      else setDialogOpen(true);
    },
    [openPanel],
  );
  const hide = useCallback(() => setDialogOpen(false), []);
  // The dialog is the page's own (questions-dialog.tsx), so it says itself that Back closes it on a phone, and so does a
  // link to a message of this chat, which shows under it.
  useBackCloses(dialogOpen && shownId !== null, hide, { covers: true });
  const select = useCallback((toolCallId: string) => setSelected(toolCallId), []);
  const reportProgress = useCallback((toolCallId: string, next: QuestionsProgress) => {
    setProgress((current) => {
      if (sameProgress(current.get(toolCallId), next)) return current;
      const updated = new Map(current);
      updated.set(toolCallId, next);
      return updated;
    });
  }, []);
  const badge = useMemo(() => questionsBadge(requests, progress), [requests, progress]);
  const value = useMemo<OpenQuestionsValue>(
    () => ({ ids, shownId, showing, inSidebar: sidebar !== null, progress, show }),
    [ids, shownId, showing, sidebar, progress, show],
  );
  return { value, requests, shownId, dialogOpen, inTab, showSignal, badge, select, hide, reportProgress };
}

export type OpenQuestionsController = ReturnType<typeof useOpenQuestions>;

/**
 * The questions of the request shown: from the loaded items, else loaded by
 * the call. Kept once known, so the transcript unloading the step that asked
 * them takes nothing from the panel.
 */
function useAskedQuestions(toolCallId: string | null, items: Readonly<Record<string, ResponseNode>>, load: (toolCallId: string) => Promise<ResponseNode | null>) {
  const known = useRef(new Map<string, AskedQuestions>());
  const fromItems = useMemo(() => (toolCallId ? askedQuestionsIn(items, toolCallId) : null), [items, toolCallId]);
  if (toolCallId && fromItems) known.current.set(toolCallId, fromItems);
  const [, setLoaded] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const asked = toolCallId ? (known.current.get(toolCallId) ?? null) : null;
  const missing = !!toolCallId && !asked;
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
  return { questions: asked?.questions ?? null, askedFrom: asked?.askedFrom ?? null, failed: !!toolCallId && failed === toolCallId, retry };
}

/** The switch between several open question requests, oldest first, in the tab's head. */
function RequestSwitcher({ index, count, onSelect }: { index: number; count: number; onSelect: (index: number) => void }) {
  return (
    <span role="group" aria-label="Open questions" className="mr-1 flex shrink-0 items-center text-[11px] tabular-nums text-muted-foreground">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="size-6 cursor-pointer"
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
        className="size-6 cursor-pointer"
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

/** The answers' progress in the banner, where the plan banner has its progress line: a segment per question, filled
 * once it has an answer. */
function Segments({ answered }: { answered: readonly boolean[] }) {
  return (
    <span aria-hidden="true" className="flex h-1 min-w-0 gap-1">
      {answered.map((done, index) => (
        <span key={index} className={cn("h-1 min-w-0 flex-1 rounded-full", done ? "bg-primary" : "bg-muted")} />
      ))}
    </span>
  );
}

/**
 * The banner above the composer while the Questions tab doesn't show: one line, the plan banner's height and look, with
 * the question tone's mark. It names the next question to answer (\"Question 2/3\" and a segment per question where
 * there are several), says when every question has an answer, counts the other open requests, and the whole banner is
 * its Answer. A team member's read (`readOnly`) names whom the agent asked and the first question, with Show.
 */
export function QuestionsBanner({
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
  const several = total > 1;
  const answered = progress?.answered.length === total ? progress.answered : questions.map(() => false);
  const next = readOnly ? 0 : progress ? progress.next : 0;
  const heading = readOnly ? `Asked ${whom}` : next !== null && several ? `Question ${next + 1}/${total}` : several ? "Questions" : "Question";
  const text = next === null ? (several ? `All ${total} answered: review and send` : "Answered: review and send") : (questions[next] ?? "");
  const action = readOnly ? "Show" : next === null ? "Review" : "Answer";
  return (
    <button
      type="button"
      onClick={onAnswer}
      title={questions.map((question, index) => `${index + 1}. ${question}`).join("\n")}
      // The hover tint is opaque: the transcript scrolls under the banner.
      className="flex w-full min-w-0 max-w-full cursor-pointer items-center gap-2 overflow-hidden rounded-lg border border-border bg-background px-3 py-2 text-left text-xs transition-colors hover:bg-[color-mix(in_oklab,var(--muted)_40%,var(--background))] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <MessageCircleQuestion aria-hidden="true" className={cn("size-4 shrink-0", TONE.ask)} />
      <span className="min-w-0 flex-1 space-y-1 overflow-hidden">
        <span className="flex min-w-0 items-center gap-1.5 overflow-hidden">
          <span className="shrink-0 tabular-nums text-muted-foreground">{heading}</span>
          <span className="min-w-0 truncate font-semibold text-foreground">{text}</span>
          {others > 0 ? <span className="shrink-0 text-muted-foreground">+{others} more</span> : null}
        </span>
        {several && !readOnly ? <Segments answered={answered} /> : null}
      </span>
      <span className="inline-flex h-6 shrink-0 items-center rounded-md border border-border bg-background px-2 font-medium text-foreground shadow-xs dark:border-input dark:bg-input/30">
        {action}
      </span>
    </button>
  );
}

/** Whom the agent asked, as the chat on screen says it: "you", or in a team member's read the session's owner by name
 * ("you" again when the owner reads their own session through the team). */
function useAskedWhom(): string {
  const access = useChatAccess();
  return access.readOnly && access.ownerName ? access.ownerName : "you";
}

/** The Questions tab while the request's questions load, or when they couldn't be: its head, and what happens. */
function QuestionsLoading({ several, failed, onRetry }: { several: boolean; failed: boolean; onRetry: () => void }) {
  return (
    <section aria-label="The agent's questions" className={QUESTIONS_TAB_CLASS}>
      <ChatSidebarHead title={<QuestionsTitle several={several} />} />
      <ChatSidebarBody>
        <div role="status" className="flex min-w-0 items-center gap-2 px-3.5 py-3 text-xs text-muted-foreground">
          {failed ? (
            <>
              <span className="min-w-0 flex-1">The agent's questions could not be loaded.</span>
              <Button type="button" size="sm" variant="outline" className="h-6 shrink-0 cursor-pointer px-2 text-xs" onClick={onRetry}>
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
      </ChatSidebarBody>
    </section>
  );
}

/** The element the panel renders into on a large desktop, which moves into the sidebar's tab while it shows. */
function createPanelHost(): HTMLDivElement {
  const host = document.createElement("div");
  host.className = "flex min-h-0 min-w-0 flex-1 flex-col";
  return host;
}

/** The open questions' props: an answering chat's (the owner's, or a teammate's with prompt access), or a team
 * member's read-only one (`readOnly`). */
type OpenQuestionsProps = {
  controller: OpenQuestionsController;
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
      /** The reply's chips where they aren't the owner's composer's: a teammate's, locked. */
      replyChips?: QuestionsReplyChips;
    }
  | {
      /** A team member reads the questions: who answers them, in the panel's foot. */
      readOnly: { note: ReactNode };
    }
);

/**
 * The open questions above the composer and in the Questions tab: the banner while the tab doesn't show, and the
 * request's panel in the sidebar's tab on a large desktop or in the dialog below it, mounted while hidden. A team
 * member's (`readOnly`) shows the read-only panel instead.
 */
export function OpenQuestions(props: OpenQuestionsProps) {
  const { controller, items, loadToolCallItem, sessionId } = props;
  const { requests, shownId, dialogOpen, inTab, showSignal, select, hide, reportProgress } = controller;
  const sidebar = useChatSidebar();
  const asked = useAskedQuestions(shownId, items, loadToolCallItem);
  const onProgress = useCallback(
    (progress: QuestionsProgress) => {
      if (shownId) reportProgress(shownId, progress);
    },
    [reportProgress, shownId],
  );

  // On a large desktop the panel renders into an element of its own, which is in the sidebar's tab while it shows and
  // out of the page while another tab shows or the sidebar is folded: the panel stays mounted all the while.
  const [panelHost] = useState(() => (typeof document === "undefined" ? null : createPanelHost()));
  const tabPanel = inTab ? (sidebar?.tabPanel ?? null) : null;
  useLayoutEffect(() => {
    if (!panelHost || !tabPanel) return;
    tabPanel.append(panelHost);
    return () => panelHost.remove();
  }, [panelHost, tabPanel]);
  // Shown from the banner or a card (a person's Answer), the tab takes the focus once it shows; a request that opens
  // it by itself leaves the focus where it is.
  const focusedSignal = useRef(showSignal);
  useEffect(() => {
    if (!tabPanel || !panelHost || showSignal === focusedSignal.current) return;
    focusedSignal.current = showSignal;
    panelHost.querySelector<HTMLElement>("[data-questions-panel]")?.focus({ preventScroll: true });
  }, [panelHost, showSignal, tabPanel]);

  const index = requests.findIndex((request) => request.toolCallId === shownId);
  const request = requests[index];
  if (!shownId || !request) return null;
  const questions = asked.questions;
  const plain = questions ? questions.map((question) => markdownPlainText(question.question)) : requestQuestions(request);
  const switcher = requests.length > 1 ? <RequestSwitcher index={index} count={requests.length} onSelect={(next) => select(requests[next]!.toolCallId)} /> : null;
  const placement: QuestionsPlacement = sidebar ? "sidebar" : "dialog";
  const shownPanel = !questions ? (
    <QuestionsLoading key={shownId} several={plain.length > 1} failed={asked.failed} onRetry={asked.retry} />
  ) : props.readOnly ? (
    <ReadOnlyQuestionsPanel key={shownId} questions={questions} note={props.readOnly.note} switcher={switcher} placement={placement} />
  ) : (
    <QuestionsPanel
      key={shownId}
      questions={questions}
      projectId={props.projectId}
      sessionId={sessionId}
      toolCallId={shownId}
      artifacts={props.artifacts}
      onSubmit={(reply) => props.onSubmit(shownId, questions, reply)}
      onDismiss={props.onDismiss ? (dismissal) => props.onDismiss!(shownId, dismissal) : undefined}
      onProgress={onProgress}
      showSignal={showSignal}
      switcher={switcher}
      placement={placement}
      team={props.team}
      replyChips={props.replyChips}
    />
  );
  const panel = <WorkerFileOriginContext.Provider value={asked.askedFrom}>{shownPanel}</WorkerFileOriginContext.Provider>;

  return (
    <>
      {sidebar && inTab ? null : (
        <div className="mb-2">
          <QuestionsBanner
            questions={plain}
            progress={controller.value.progress.get(shownId)}
            others={requests.length - 1}
            onAnswer={() => controller.value.show(shownId)}
            readOnly={!!props.readOnly}
          />
        </div>
      )}
      {sidebar ? (
        panelHost ? createPortal(panel, panelHost) : null
      ) : (
        <QuestionsDialog open={dialogOpen} onClose={hide}>
          {panel}
        </QuestionsDialog>
      )}
    </>
  );
}

/**
 * Where the agent asked, in the transcript: a card with how many questions it asked, how far the answers are, and
 * Answer, which shows them in the Questions tab (\"Answering in the sidebar\" while the sidebar's tab shows them). A
 * team member's card says whose answer they wait for, with View, unless they answer with the owner's prompt access.
 */
export function AskedQuestionsCard({ toolCallId, questions, replied }: { toolCallId: string; questions: AIQuestion[]; replied: false | "reply" | "quiet" }) {
  const open = useContext(OpenQuestionsContext);
  const access = useChatAccess();
  const readOnly = readsRequestsOnly(access);
  const ownerName = access.readOnly ? access.ownerName : null;
  const count = questions.length;
  const progress = open?.progress.get(toolCallId);
  const answered = progress?.answered.filter(Boolean).length ?? 0;
  const waiting = !!open && open.ids.has(toolCallId);
  const inSidebar = waiting && open.inSidebar && open.showing && open.shownId === toolCallId;
  const status = readOnly
    ? `waiting for ${ownerName ? `${ownerName}'s` : "your"} answer`
    : replied === "quiet"
      ? "dismissed without telling the agent"
      : replied
        ? `${access.readOnly ? "a" : "your"} reply is on its way to the agent`
        : count > 1 && answered > 0
          ? `${answered} of ${count} answered`
          : null;
  return (
    <div
      role="note"
      className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl border border-border bg-muted/30 px-3 py-2 text-sm"
      title={questions.map((question, index) => `${index + 1}. ${markdownPlainText(question.question)}`).join("\n")}
    >
      <MessageCircleQuestion aria-hidden="true" className={cn("size-4 shrink-0", TONE.ask)} />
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
      {!replied && waiting ? (
        inSidebar ? (
          <button
            type="button"
            onClick={() => open.show(toolCallId)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-violet-700 transition-colors hover:bg-violet-500/10 dark:text-violet-300"
            title={readOnly ? "The questions show in the sidebar's Questions tab, read-only" : "The questions are in the sidebar's Questions tab"}
          >
            {readOnly ? "Showing in the sidebar" : "Answering in the sidebar"}
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </button>
        ) : (
          <Button type="button" size="sm" variant="outline" className="h-7 shrink-0 cursor-pointer px-2.5 text-xs" onClick={() => open.show(toolCallId)}>
            {readOnly ? "View" : "Answer"}
          </Button>
        )
      ) : null}
    </div>
  );
}
