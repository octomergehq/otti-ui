/**
 * Requests to the user: the agent's questions,
 * its requests for environment values and MCP servers' requests for input.
 * They never pause the agent and stay open until the user answers or
 * dismisses them (quietly, without telling the agent, or telling it), or
 * another agent answers them with r5dctl, whatever the
 * agent does meanwhile: it may go on working, hear from its subagents or end
 * its turn. The agent that asked may also dismiss its own questions and
 * environment requests, for example after the user answered them in
 * a message.
 *
 * `PendingRequestsContext` tells the transcript's forms which requests are
 * open (answerable) and which have a reply on its way, and `PendingRequestsBanner`
 * keeps the environment and MCP requests in sight above the composer, where
 * the transcript may have scrolled them away. The agent's questions wait in
 * the Questions tab instead, with a banner of their own there (open-questions.tsx).
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, KeyRound, Layers, MessageCircleQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { inDesktop } from "@/app/desktop/bridge";
import { TONE } from "@/app/sidebar/tones";
import { markdownPlainText } from "../../../shared/markdown-text";
import { requestQuestionTexts, type UserRequestSummary } from "../../../shared/user-requests";
import type { ChatSession } from "../../../shared/chat-session";
import { useChatAccess } from "./chat-access";
import { ChatBanner } from "./chat-banner";
import { dropEnvDraft } from "./interactive-draft-storage";
import { fetchMcpElicitations } from "./mcp-apps/api";
import type { PromptTarget } from "./prompt-target";
import { RequestMarkdown } from "./request-markdown";

export type PendingRequests = {
  /** Open requests by their call, or null when the server does not report them. */
  open: ReadonlyMap<string, UserRequestSummary> | null;
  /** Calls whose reply is queued: one for the agent (`reply`), or a quiet
   * dismissal (`quiet`), which waits only for a working agent's next step. */
  replied: ReadonlyMap<string, QueuedReplyKind>;
  /** Dismiss a request without answering it: quietly, or telling the agent on
   * the model and worker its panel shows. */
  dismiss?: (options: { toolCallId: string; quiet: boolean; note?: string; target: PromptTarget | null; optimisticResponseId: string }) => Promise<void>;
  /** A teammate's with the owner's prompt access: the model and worker the owner chose for them, locked, which their
   * reply runs on. Absent: the panel offers the choice. */
  replyChips?: ReactNode;
};

/** What a queued reply to a request is. */
export type QueuedReplyKind = "reply" | "quiet";

export const PendingRequestsContext = createContext<PendingRequests>({ open: null, replied: new Map() });

export function usePendingRequests(): PendingRequests {
  return useContext(PendingRequestsContext);
}

/** Whether a request's form takes an answer now: it is open, and no reply is
 * on its way (`replied`), nor a quiet dismissal (`quiet`). */
export function requestState(requests: PendingRequests, toolCallId: string): "open" | "replied" | "quiet" | "closed" {
  const replied = requests.replied.get(toolCallId);
  if (replied) return replied === "quiet" ? "quiet" : "replied";
  // A server that reports no open requests leaves every unanswered form answerable.
  if (!requests.open) return "open";
  return requests.open.has(toolCallId) ? "open" : "closed";
}

/**
 * A request's form starts over when a reply queued for it leaves the queue
 * and the request is still open: the user removed it (Remove from queue),
 * which opens the request again. The returned number changes then; it keys
 * the form, which drops what it held for the reply it sent and reads its
 * draft again, as on a fresh load. A reply the agent receives closes its
 * request in the same update, and the form goes with it.
 */
export function useReopenedRequest(replied: boolean): number {
  const [reopened, setReopened] = useState(0);
  const queued = useRef(replied);
  useEffect(() => {
    if (replied) queued.current = true;
    else if (queued.current) {
      queued.current = false;
      setReopened((count) => count + 1);
    }
  }, [replied]);
  return reopened;
}

/** The calls whose reply waits in the queue, and what each reply is. */
export function queuedReplies(queued: ChatSession["queuedMessages"]): Map<string, QueuedReplyKind> {
  const replies = new Map<string, QueuedReplyKind>();
  for (const entry of queued) {
    const reply = (entry.value as { reply?: { toolCallId?: unknown; dismissed?: unknown; quiet?: unknown } }).reply;
    if (typeof reply?.toolCallId === "string") replies.set(reply.toolCallId, reply.dismissed === true && reply.quiet === true ? "quiet" : "reply");
  }
  return replies;
}

function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function envVarNames(request: UserRequestSummary): string[] {
  return request.summary
    .split(", ")
    .map((name) => name.trim())
    .filter(Boolean);
}

function questionCountOf(request: UserRequestSummary): number {
  return Math.max(1, requestQuestionTexts(request).length);
}

/**
 * Plain-English summary of open requests for the banner and modal heading:
 * counts actual questions and requested environment values rather than the
 * number of tool calls.
 */
export function pendingRequestsHeading(waiting: readonly UserRequestSummary[]): string {
  let questionRequests = 0;
  let totalQuestions = 0;
  let credentialRequests = 0;
  let totalEnvVars = 0;
  let mcpRequests = 0;
  for (const request of waiting) {
    if (request.kind === "question") {
      questionRequests += 1;
      totalQuestions += questionCountOf(request);
    } else if (request.kind === "credentials") {
      credentialRequests += 1;
      totalEnvVars += envVarNames(request).length;
    } else {
      mcpRequests += 1;
    }
  }
  const kinds = Number(questionRequests > 0) + Number(credentialRequests > 0) + Number(mcpRequests > 0);
  if (kinds === 1) {
    if (questionRequests > 0) {
      return totalQuestions === 1 ? "The agent asked a question" : `The agent asked ${totalQuestions} questions`;
    }
    if (credentialRequests > 0) {
      if (totalEnvVars === 1) return "The agent asked for an environment value";
      if (totalEnvVars > 1) return `The agent asked for ${totalEnvVars} environment values`;
      return "The agent asked for environment values";
    }
    return mcpRequests === 1 ? "Waiting for your input" : `Waiting for your input (${mcpRequests} requests)`;
  }
  const parts: string[] = [];
  if (questionRequests > 0) parts.push(totalQuestions === 1 ? "1 question" : `${totalQuestions} questions`);
  if (credentialRequests > 0) {
    parts.push(
      totalEnvVars === 1
        ? "1 environment value"
        : totalEnvVars > 1
          ? `${totalEnvVars} environment values`
          : credentialRequests === 1
            ? "environment values"
            : `${credentialRequests} environment requests`,
    );
  }
  if (mcpRequests > 0) parts.push(mcpRequests === 1 ? "1 input request" : `${mcpRequests} input requests`);
  return `Waiting for your input: ${joinList(parts)}`;
}

/** A request's one-line preview in the banner, its extra-question count, and its full tooltip. */
function requestPreview(request: UserRequestSummary): { label: string; extraQuestions: number; title: string } {
  if (request.kind === "question") {
    const questions = requestQuestions(request);
    const first = questions[0] ?? "";
    return {
      label: first || "Questions",
      extraQuestions: Math.max(0, questions.length - 1),
      title: questions.map((question, index) => `${index + 1}. ${question}`).join("\n"),
    };
  }
  if (request.kind === "credentials") {
    const names = envVarNames(request);
    const prefix = names.length === 1 ? "Environment value" : "Environment values";
    return {
      label: names.length ? `${prefix}: ${names.join(", ")}` : prefix,
      extraQuestions: 0,
      title: request.summary,
    };
  }
  const server = request.summary.trim();
  return {
    label: server ? `${server} asks for your input` : "An MCP server asks for your input",
    extraQuestions: 0,
    title: server || "MCP input request",
  };
}

/**
 * A question request's questions, each as one line of plain text:
 * one entry per question the request records, whatever Markdown each
 * holds, or, for a request recorded without them, its numbered summary split
 * (`requestQuestionTexts`).
 */
export function requestQuestions(request: Pick<UserRequestSummary, "summary" | "questions">): string[] {
  return requestQuestionTexts(request).map(markdownPlainText);
}

/**
 * What showing a call in the transcript did: the banner's Answer, or a
 * transfer's link. `unavailable`: the transcript can't show it, or shows its
 * item without the request's form; `superseded`: a newer one replaced it.
 */
export type RevealOutcome = "shown" | "unavailable" | "superseded";
type RevealToolCall = (toolCallId: string, pulse?: boolean) => Promise<RevealOutcome>;

/** Shows a call in the page's transcript, which gives the way to (`onRevealReady`) while it is mounted. */
export function useToolCallReveal(): { onRevealReady: (reveal: RevealToolCall | null) => void; revealToolCall: RevealToolCall } {
  const current = useRef<RevealToolCall | null>(null);
  const onRevealReady = useCallback((reveal: RevealToolCall | null) => {
    current.current = reveal;
  }, []);
  const revealToolCall = useCallback<RevealToolCall>((toolCallId, pulse) => current.current?.(toolCallId, pulse) ?? Promise.resolve("unavailable"), []);
  return { onRevealReady, revealToolCall };
}

/** Whether an environment request closed while the reader was entering values here: somebody else answered it first, or
 * the agent took it back. */
function useUnsentValues(requests: readonly UserRequestSummary[], draftScope: string, sessionId: string): [boolean, (unsent: boolean) => void] {
  const [unsent, setUnsent] = useState(false);
  const open = useRef<readonly string[]>([]);
  useEffect(() => {
    const closed = open.current.filter((id) => !requests.some((request) => request.toolCallId === id));
    open.current = requests.flatMap((request) => (request.kind === "credentials" ? [request.toolCallId] : []));
    // After the reply this tab gave itself, if that is what closed it, has left its drafts (use-chat.ts).
    queueMicrotask(() => {
      if (closed.filter((id) => dropEnvDraft(draftScope, sessionId, id)).length) setUnsent(true);
    });
  }, [draftScope, requests, sessionId]);
  return [unsent, setUnsent];
}

/**
 * The open requests above the composer. Keeps the banner compact by showing
 * only the latest open request with an Answer button, and when more than one
 * request is open, offers a View all dialog listing every open request and its
 * full questions. When Answer can't show a request's form, that request's card
 * or banner line says what to do instead.
 */
export function PendingRequestsBanner({
  requests,
  replied,
  sessionId,
  draftScope,
  onShow,
}: {
  requests: readonly UserRequestSummary[];
  replied: ReadonlyMap<string, QueuedReplyKind>;
  sessionId: string;
  /** Where this tab keeps what is entered in the requests' forms (`sessionTargetScopeKey`). */
  draftScope: string;
  onShow?: (toolCallId: string) => Promise<RevealOutcome>;
}) {
  // The requests whose form the last Answer could not show.
  const [unshown, setUnshown] = useState<ReadonlySet<string>>(() => new Set());
  const [modalOpen, setModalOpen] = useState(false);
  const pendingReveal = useRef<string | null>(null);
  const waiting = requests.filter((request) => !replied.has(request.toolCallId));
  const latest = waiting[waiting.length - 1];
  const latestIdRef = useRef<string | null>(latest?.toolCallId ?? null);
  latestIdRef.current = latest?.toolCallId ?? null;
  const onShowRef = useRef(onShow);
  onShowRef.current = onShow;
  const [unsent, setUnsent] = useUnsentValues(requests, draftScope, sessionId);

  const answer = useCallback(async (show: (toolCallId: string) => Promise<RevealOutcome>, toolCallId: string): Promise<RevealOutcome> => {
    const outcome = await show(toolCallId);
    if (outcome === "superseded") return outcome;
    setUnshown((current) => {
      if (current.has(toolCallId) === (outcome === "unavailable")) return current;
      const next = new Set(current);
      if (outcome === "unavailable") next.add(toolCallId);
      else next.delete(toolCallId);
      return next;
    });
    return outcome;
  }, []);

  useEffect(() => {
    setModalOpen(false);
    setUnshown(new Set());
    setUnsent(false);
    pendingReveal.current = null;
  }, [sessionId, setUnsent]);

  useEffect(() => {
    if (waiting.length === 0) {
      setModalOpen(false);
      pendingReveal.current = null;
    }
  }, [waiting.length]);

  // Wait until Radix Dialog finishes its close animation and releases body
  // scroll lock (`data-scroll-locked`) before scrolling the transcript.
  useEffect(() => {
    if (modalOpen) {
      pendingReveal.current = null;
      return;
    }
    if (!pendingReveal.current) return;
    const toolCallId = pendingReveal.current;
    const deadline = performance.now() + 400;
    let frame = 0;
    const runWhenUnlocked = () => {
      if (document.body.hasAttribute("data-scroll-locked") && performance.now() < deadline) {
        frame = window.requestAnimationFrame(runWhenUnlocked);
        return;
      }
      frame = window.requestAnimationFrame(() => {
        pendingReveal.current = null;
        const show = onShowRef.current;
        if (!show) return;
        void answer(show, toolCallId).then((outcome) => {
          if (outcome === "unavailable" && toolCallId !== latestIdRef.current) {
            setModalOpen(true);
          }
        });
      });
    };
    frame = window.requestAnimationFrame(runWhenUnlocked);
    return () => window.cancelAnimationFrame(frame);
  }, [modalOpen, answer]);

  const unsentNote = unsent ? (
    <div className="mb-2">
      <ChatBanner type="info" role="status" message="The agent's request is closed. What you entered wasn't saved." onDismiss={() => setUnsent(false)} />
    </div>
  ) : null;
  if (!latest) return unsentNote;

  const heading = pendingRequestsHeading(waiting);
  const { label, extraQuestions, title } = requestPreview(latest);
  const hasMultiple = waiting.length > 1;
  const orderedForDialog = [...waiting].reverse();
  const hasMcp = waiting.some((request) => request.kind === "mcp_elicitation");

  const handleAnswerFromDialog = (toolCallId: string) => {
    pendingReveal.current = toolCallId;
    setModalOpen(false);
  };

  return (
    <>
      {unsentNote}
      {/* Like the composer's other banners: the page's background and a grey border, so it follows the theme; the icon
          has the colour of a question to the user, as the questions banner's has. */}
      <div role="region" aria-label="Open requests" className="mb-2 rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground">
        <div className="flex min-w-0 items-start gap-2">
          <MessageCircleQuestion aria-hidden className={cn("mt-0.5 h-4 w-4 shrink-0", TONE.ask)} />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <div className="font-medium text-foreground">{heading}</div>
              {hasMultiple ? (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={modalOpen}
                  onClick={() => setModalOpen(true)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-md border border-border bg-background px-2 py-0.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-input dark:bg-input/30 dark:hover:bg-input/50"
                >
                  View all
                  <ChevronRight aria-hidden="true" className="size-3.5" />
                </button>
              ) : null}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex min-w-0 items-center gap-2">
                {hasMultiple ? (
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    Latest
                  </span>
                ) : null}
                <span className="min-w-0 flex-1 truncate text-foreground" title={title}>
                  {label}
                </span>
                {extraQuestions > 0 ? (
                  <span className="hidden shrink-0 text-muted-foreground sm:inline">
                    +{extraQuestions} more
                  </span>
                ) : null}
                {onShow ? (
                  <Button type="button" size="sm" variant="outline" className="h-6 shrink-0 cursor-pointer px-2 text-xs" onClick={() => void answer(onShow, latest.toolCallId)}>
                    Answer
                  </Button>
                ) : null}
              </div>
              {unshown.has(latest.toolCallId) ? (
                <UnshownRequestNote
                  request={latest}
                  // r5dctl answers the newest open request of its kind.
                  newest={requests.findLast((candidate) => candidate.kind === latest.kind)?.toolCallId === latest.toolCallId}
                  sessionId={sessionId}
                />
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {hasMultiple || modalOpen ? (
        <Dialog open={modalOpen} onOpenChange={setModalOpen}>
          <DialogContent
            className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
            onCloseAutoFocus={(event) => {
              if (pendingReveal.current) event.preventDefault();
            }}
          >
            <DialogHeader className="shrink-0 gap-1 border-b px-5 py-4 pr-12 text-left">
              <DialogTitle className="flex items-center gap-2 text-base font-semibold sm:text-lg">
                <MessageCircleQuestion aria-hidden="true" className={cn("size-4.5 shrink-0", TONE.ask)} />
                <span>{heading}</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {hasMcp ? "Select Answer on any request to jump to it in the chat." : "Select Answer on any request to jump to its form in the chat."}
              </DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4" tabIndex={0} role="region" aria-label="Open requests">
              <div className="space-y-3">
                {orderedForDialog.map((request, index) => (
                  <PendingRequestCard
                    key={request.toolCallId}
                    request={request}
                    isLatest={index === 0}
                    newestOfKind={requests.findLast((candidate) => candidate.kind === request.kind)?.toolCallId === request.toolCallId}
                    unshown={unshown.has(request.toolCallId)}
                    sessionId={sessionId}
                    onAnswer={onShow ? () => handleAnswerFromDialog(request.toolCallId) : undefined}
                  />
                ))}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

function PendingRequestCard({
  request,
  isLatest,
  newestOfKind,
  unshown,
  sessionId,
  onAnswer,
}: {
  request: UserRequestSummary;
  isLatest: boolean;
  newestOfKind: boolean;
  unshown: boolean;
  sessionId: string;
  onAnswer?: () => void;
}) {
  const rawQuestions = request.kind === "question" ? requestQuestionTexts(request) : [];
  const names = request.kind === "credentials" ? envVarNames(request) : [];
  const KindIcon = request.kind === "question" ? MessageCircleQuestion : request.kind === "credentials" ? KeyRound : Layers;
  const kindIconClass =
    request.kind === "question"
      ? TONE.ask
      : request.kind === "credentials"
        ? "text-amber-600 dark:text-amber-400"
        : "text-violet-600 dark:text-violet-400";
  const kindLabel =
    request.kind === "question"
      ? rawQuestions.length <= 1
        ? "Question"
        : `${rawQuestions.length} questions`
      : request.kind === "credentials"
        ? names.length === 1
          ? "Environment value"
          : names.length > 1
            ? `${names.length} environment values`
            : "Environment values"
        : requestPreview(request).label;

  return (
    <div
      className={cn(
        "rounded-lg border p-3.5 transition-colors",
        isLatest ? "border-foreground/20 bg-card" : "border-border bg-card",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
          <KindIcon aria-hidden="true" className={cn("size-3.5 shrink-0", kindIconClass)} />
          <span className="font-medium text-muted-foreground">{kindLabel}</span>
          {isLatest ? (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Latest
            </span>
          ) : null}
        </div>
        {onAnswer ? (
          <Button type="button" size="sm" variant="outline" className="h-7 shrink-0 cursor-pointer px-2.5 text-xs" onClick={onAnswer}>
            Answer
          </Button>
        ) : null}
      </div>

      <div className="mt-2.5">
        {request.kind === "question" ? (
          rawQuestions.length <= 1 ? (
            <RequestMarkdown text={rawQuestions[0] || "Questions"} className="text-foreground" />
          ) : (
            <ol className="space-y-2">
              {rawQuestions.map((question, index) => (
                <li key={index} className="flex min-w-0 items-baseline gap-2">
                  <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">{index + 1}.</span>
                  <div className="min-w-0 flex-1">
                    <RequestMarkdown text={question || "Question"} className="text-foreground" />
                  </div>
                </li>
              ))}
            </ol>
          )
        ) : request.kind === "credentials" ? (
          names.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {names.map((name, index) => (
                <code
                  key={`${name}-${index}`}
                  className="rounded-md border border-border bg-muted/60 px-2 py-0.5 font-mono text-xs text-foreground [overflow-wrap:anywhere]"
                >
                  {name}
                </code>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Environment values requested.</p>
          )
        ) : (
          <McpRequestText toolCallId={request.toolCallId} sessionId={sessionId} />
        )}
      </div>

      {unshown ? (
        <div className="mt-3 rounded-md border border-border/80 bg-muted/40 px-3 py-2 text-xs">
          <UnshownRequestNote request={request} newest={newestOfKind} sessionId={sessionId} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * What an MCP server's request asks, in the server's words: requests of one server look alike without them. They are
 * loaded, since the conversation's record of the request names only the server: a form's text never enters the model's
 * context.
 */
function McpRequestText({ toolCallId, sessionId }: { toolCallId: string; sessionId: string }) {
  const [asked, setAsked] = useState<{ message: string; host?: string }[]>([]);
  useEffect(() => {
    // The desktop app shows an MCP server's requests only in the browser.
    if (inDesktop) return;
    const abort = new AbortController();
    fetchMcpElicitations(sessionId, toolCallId, abort.signal).then(
      (rounds) => {
        const open = rounds.find((round) => round.state === "pending");
        setAsked(open ? [...open.forms, ...open.requests] : []);
      },
      () => {}, // Without them, the card still names the server.
    );
    return () => abort.abort();
  }, [sessionId, toolCallId]);
  return asked.map(({ message, host }, index) => (
    <div key={index} className="space-y-0.5 text-sm [overflow-wrap:anywhere]">
      <p className="line-clamp-4 whitespace-pre-wrap text-foreground">{message}</p>
      {host ? <p className="text-xs text-muted-foreground">Opens {host}</p> : null}
    </div>
  ));
}

/**
 * What to do when the transcript can't show a request's form: reload
 * the page, or answer it with r5dctl, which answers the newest open request
 * of its kind, for the chat's owner. An MCP server's request is answered only in its card.
 */
function UnshownRequestNote({ request, newest, sessionId }: { request: UserRequestSummary; newest: boolean; sessionId: string }) {
  const { readOnly } = useChatAccess();
  if (request.kind === "mcp_elicitation")
    return <p role="status" className="text-muted-foreground">Its card can't be shown here. Reload the page and select Answer again: an MCP server's request is answered only in its card.</p>;
  const answers = Math.max(1, requestQuestionTexts(request).length);
  const names = request.summary.split(", ").filter(Boolean);
  const command =
    request.kind === "question"
      ? `otti -s ${sessionId} answer-questions ${Array.from({ length: answers }, (_, index) => `-a${index + 1} "<answer>"`).join(" ")}`
      : `otti -s ${sessionId} answer-env-request ${names.map((name) => `-e ${name}=<value>`).join(" ")}`;
  return (
    <div role="status" className="space-y-1 text-muted-foreground">
      <p>Its form can't be shown here. Reload the page and select Answer again{newest && !readOnly ? ", or answer it from a terminal:" : "."}</p>
      {newest && !readOnly ? (
        // On a line of its own, selected whole with one click, and wrapped between its words first.
        <code className="block select-all rounded bg-background/70 px-1.5 py-1 font-mono text-foreground [overflow-wrap:anywhere]">{command}</code>
      ) : null}
    </div>
  );
}
