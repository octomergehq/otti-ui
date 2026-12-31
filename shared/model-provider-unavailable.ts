/**
 * A model step the provider refused or never answered, recorded on the
 * transcript when the driver gave up its bounded transport retries.
 *
 * Nothing of the step was committed, so the platform parks the session and
 * retries it later instead of marking the outcome unknown. The server, the CLI
 * and the web UI all read this shape; it stays dependency-free, and so does
 * its one import.
 */

import { isSafetyRefusal, refusesReasoningRequest, safetyRefusalArea, type SafetyRefusal } from "./safety-refusal";

/** Why the provider did not answer. Never carries a response body or header. */
export type ModelProviderRefusalReason =
  /** The request never completed because of a network failure. */
  | "transport"
  /** The bounded model wait expired, independently of network reachability. */
  | "timeout"
  /** HTTP 429 with a quota or usage wording: the account's plan is exhausted for a while. */
  | "usage_limit"
  /** HTTP 429 without a quota wording: too many requests right now. */
  | "rate_limited"
  /** HTTP 401 or 403: the connection's credential was refused. */
  | "auth"
  /** HTTP 5xx or another failure the provider reported itself. */
  | "provider_error"
  /** Any other HTTP rejection (4xx) of a well-formed request. */
  | "rejected"
  /** The provider ran the request, but what it returned is no answer
   * (`ModelProviderFailureNotice.unanswered` says why). Nothing was refused. */
  | "no_answer"
  /** The SDK refused to build the request, so nothing was sent: for
   * example a tool call without a result. Retrying sends the same thing. */
  | "invalid_request"
  /** The provider's safety check stopped the response (`SafetyRefusal`): it
   * answered, and the request, not the connection, is why. The same request
   * is usually refused again. */
  | "safety_refusal";

/** Every refusal reason, for validating recorded notices. */
export const MODEL_PROVIDER_REFUSAL_REASONS: readonly ModelProviderRefusalReason[] = [
  "transport", "timeout", "usage_limit", "rate_limited", "auth", "provider_error", "rejected", "no_answer", "invalid_request", "safety_refusal",
];

/** Why a response is no answer: it held nothing at all, reached its output
 * limit before it was complete, or ended without saying that it was. */
export type UnansweredCause = "empty" | "output_limit" | "unfinished";
const UNANSWERED_CAUSES: readonly UnansweredCause[] = ["empty", "output_limit", "unfinished"];

export type ModelProviderUnavailableNotice = {
  /** Classified from the HTTP status; `transport` when there was no response. */
  reason: ModelProviderRefusalReason;
  /** The HTTP status when the provider answered at all. */
  status?: number;
  /** A short provider error token such as `usage_limit_reached`, when the body carried one. */
  code?: string;
  /** Transport attempts the driver made before parking the session. */
  attempts: number;
  /** How many consecutive parked steps this one is, starting at 1. */
  consecutive: number;
  /** When the platform retries the step, ISO 8601. */
  retryAt: string;
  /** The redacted error message of the final attempt. */
  error: string;
};

/** Why the summary a fresh context starts from could not be written, when a
 * context compaction stopped the chat. */
export type ContextSummaryFailureCause =
  /** The provider refused or failed the requests; `reason`, `status` and `code` say how. */
  | "provider"
  /** Every request timed out. A retry after a timeout gets twice the time
   * limit, at most ten minutes, which is also the default limit. */
  | "timeout"
  /** The model answered, but no answer could be used (`answer` names the last). */
  | "answer"
  /** The provider refused even the shortest request as too long. */
  | "context_limit"
  /** The conversation's model configuration is missing or invalid. */
  | "unavailable"
  /** The conversation's model connection cannot make the request. */
  | "unsupported";
/** How the last unusable answer failed: it called a tool, was empty, was cut
 * off at the output limit, was longer than a summary may be, was not enclosed
 * in its tags, or was stopped by the provider's safety check. */
export type ContextSummaryAnswer = "tool_calls" | "empty" | "truncated" | "oversized" | "unparsable" | "refused";
/** `requested` when someone asked for the compaction (`r5dctl session
 * compact`) and the context window had not filled up. */
export type ContextSummaryFailure = { cause: ContextSummaryFailureCause; answer?: ContextSummaryAnswer; requested?: true };
const CONTEXT_SUMMARY_CAUSES: readonly ContextSummaryFailureCause[] = ["provider", "timeout", "answer", "context_limit", "unavailable", "unsupported"];
const CONTEXT_SUMMARY_ANSWERS: readonly ContextSummaryAnswer[] = ["tool_calls", "empty", "truncated", "oversized", "unparsable", "refused"];

/** Terminal failure: no automatic wake or retry is scheduled. */
export type ModelProviderFailureNotice = {
  reason: ModelProviderRefusalReason;
  attempts: number;
  error: string;
  status?: number;
  code?: string;
  modelId?: string;
  exhaustedBy?: "attempts" | "budget" | "non_retryable";
  /** Set when a context compaction stopped the chat: the context is full, or
   * someone asked for the compaction (`requested`), and the summary its fresh
   * context starts from could not be written. Resume compacts again.
   * `reason` is the provider's refusal for `provider` and `context_limit`,
   * `timeout` for timeouts, else `rejected`. */
  compaction?: ContextSummaryFailure;
  /** What the provider said of the refusal, when `reason` is `safety_refusal`.
   * `discarded`: the response had begun, and what it held was thrown away. */
  safetyRefusal?: SafetyRefusal & { discarded?: true };
  /** Why the response was no answer, when `reason` is `no_answer`. */
  unanswered?: UnansweredCause;
};

/** The title of a stop that left the context full without its summary. */
export const CONTEXT_SUMMARY_FAILURE_TITLE = "Context summary could not be written";

/** A response that is no answer: its title, what happened to it, and what helps. */
const UNANSWERED: Record<UnansweredCause, { title: string; summary: string; action: string }> = {
  empty: {
    title: "The model returned no answer",
    summary: "Its response ended normally, but held no text and no tool call.",
    action: "Resume to ask it again, or choose another model.",
  },
  output_limit: {
    title: "The model's answer was cut off",
    summary: "Its response reached the output limit before it was complete, so none of it was used.",
    action: "Try a lower thinking effort, or a higher output limit for the model in Settings → Models, then resume.",
  },
  unfinished: {
    title: "The model's answer broke off",
    summary: "Its response ended before it was complete, so none of it was used.",
    action: "Resume to ask it again, or choose another model.",
  },
};

/** What a failure with the reason `no_answer` says. */
export function unansweredText(notice: Pick<ModelProviderFailureNotice, "unanswered">): { title: string; summary: string; action: string } {
  return UNANSWERED[notice.unanswered ?? "empty"];
}

/** The code of a team's own chat that works for nobody any more: the member who wrote last left the team, removed the
 * connection or the model it ran on, or had their account disabled. Nothing was sent. */
export const TEAM_MODEL_GONE = "team_model_gone";
const TEAM_MODEL_GONE_TITLE = "This chat needs a model of yours";
const TEAM_MODEL_GONE_DETAIL = "Whoever it worked for left the team, removed the model, or had their account disabled.";
/** Such a chat, as its status line and its Resume say it. */
export const TEAM_MODEL_GONE_STATUS = "Send a message or resume, and the chat goes on with a model of yours.";
export const isTeamModelGoneNotice = (value: unknown): boolean => isModelProviderFailureNotice(value) && value.code === TEAM_MODEL_GONE;

/** The codes with which the server itself refused a step of an agent of Your agents (agent/your-agents/channel.ts,
 * shared/cli-binding.ts): its computer is away, it isn't signed in there, or it can't continue this chat. Nothing
 * reached the agent, and the notice's `error` says what happened and what to do, in whole sentences. */
const AGENT_REFUSAL_CODES: readonly string[] = ["agent_session_host_unavailable", "agent_host_unavailable", "agent_daybreak_unavailable", "cli_session_unavailable"];
export const isAgentRefusalNotice = (value: unknown): value is ModelProviderFailureNotice & { reason: "invalid_request" } =>
  isModelProviderFailureNotice(value) && value.reason === "invalid_request" && value.compaction === undefined && AGENT_REFUSAL_CODES.includes(value.code ?? "");
const AGENT_REFUSAL_TITLE = "The agent couldn't answer";
/** Such a chat, as its status line and its Resume say it: why is in the chat. */
export const AGENT_REFUSAL_STATUS = "The agent couldn't answer. Resume or send a message to try again.";

/** Whether a message continues a chat that this failure stopped, without a Resume. A safety refusal is the model's answer,
 * in a team's own chat that works for nobody any more the message brings a model of its writer's, and an agent whose
 * computer was away reached nobody: people write again once it is back. After any other failure messages wait until
 * someone resumes. */
export const endsWithMessage = (notice: unknown): boolean => isSafetyRefusalNotice(notice) || isTeamModelGoneNotice(notice) || isAgentRefusalNotice(notice);

export function modelProviderFailureTitle(notice: Pick<ModelProviderFailureNotice, "reason" | "unanswered" | "code"> & { compaction?: unknown }): string {
  return notice.code === TEAM_MODEL_GONE ? TEAM_MODEL_GONE_TITLE
    : AGENT_REFUSAL_CODES.includes(notice.code ?? "") ? AGENT_REFUSAL_TITLE
    : notice.compaction ? CONTEXT_SUMMARY_FAILURE_TITLE
    : notice.reason === "no_answer" ? unansweredText(notice).title
    : modelProviderUnavailableTitle(notice);
}

const SUMMARY_ANSWERS: Record<ContextSummaryAnswer, string> = {
  tool_calls: "called a tool instead of answering",
  empty: "was empty",
  truncated: "was cut off at the output limit",
  oversized: "was longer than a summary may be",
  unparsable: "was not enclosed in its <handover> tags",
  refused: "was stopped by the model provider's safety check",
};

/** Why the summary could not be written, as one clause. */
function contextSummaryCause(notice: ModelProviderFailureNotice, failure: ContextSummaryFailure): string {
  const status = modelProviderStatus(notice);
  switch (failure.cause) {
    case "provider":
      return `the model provider refused or failed the requests for it (${modelProviderUnavailableTitle(notice)}${status ? `, ${status}` : ""})`;
    case "timeout":
      return "every request for it timed out";
    case "answer":
      return `the model's answers could not be used; the last one ${SUMMARY_ANSWERS[failure.answer ?? "unparsable"]}`;
    case "context_limit":
      return `the provider refused even the shortest request for it as too long${status ? ` (${status})` : ""}`;
    case "unavailable":
      return "the chat's model configuration is missing or invalid";
    case "unsupported":
      return "the chat's model connection cannot write one";
  }
}

/** A compaction stop's text: the context is full (or someone asked for the
 * compaction), the summary could not be written and why, what to fix, and
 * that Resume tries again. */
function contextSummaryDetail(notice: ModelProviderFailureNotice, failure: ContextSummaryFailure): string {
  const fix = failure.cause === "unavailable" ? " Choose a model in the chat, or fix its connection in Settings → Models."
    : failure.cause === "provider" && notice.reason === "auth" ? " Check the provider connection in Settings."
    : failure.cause === "provider" && notice.reason === "usage_limit" ? " Check the provider quota, or select another provider."
    : failure.answer === "refused" ? " Each model has its own safety checks: choose another model to write it."
    : "";
  const opening = failure.requested
    ? "A compaction of this chat's context was asked for, and the summary its fresh context starts from could not be written"
    : "The chat filled the model's context window, and the summary its fresh context starts from could not be written";
  return `${opening}: ${contextSummaryCause(notice, failure)}. Stopped after ${notice.attempts} attempt${notice.attempts === 1 ? "" : "s"}; no automatic retry is scheduled.${fix} Resume to try the summary again.`;
}

/** The driver records the title itself as the error of most failures, since
 * the exception could carry URLs, headers or credentials. A request that was
 * never sent may have the title of an earlier release recorded. */
function failureErrorIsTitle(notice: ModelProviderFailureNotice): boolean {
  const error = notice.error.trim();
  return error === modelProviderFailureTitle(notice) || (notice.reason === "invalid_request" && error.endsWith("could not be sent to the model"));
}

/** Where the person opens Open LLM Router from, as the cards name it. */
const MANAGE_IN_ROUTER = "(Settings → Models, the connection's menu → Manage in router)";

/** The codes with which Open LLM Router itself refused a request it couldn't
 * run: the cards say only that it failed there and where to check it, never
 * how the router works (the two services stay separate). */
const OPEN_LLM_ROUTER_SERVICE_CODES: readonly string[] = ["upstream_auth_failed", "tunnel_offline", "accounts_out"];
/** The start of the action for those codes, which every card shares. */
const OPEN_LLM_ROUTER_FAILED = `The request failed in Open LLM Router: check it there ${MANAGE_IN_ROUTER}`;

/** What the user can do about a code Open LLM Router answered with, or a
 * managed connection's own refusal: check it in the router, or
 * connect the connection again. Undefined for any other code. */
function openLlmRouterAction(code: string | undefined): string | undefined {
  if (code !== undefined && OPEN_LLM_ROUTER_SERVICE_CODES.includes(code)) return `${OPEN_LLM_ROUTER_FAILED}, or choose another model.`;
  switch (code) {
    case "open_llm_router_reconnect":
      return "Reconnect it from its menu in Settings → Models, or choose another model.";
    case "open_llm_router_unavailable":
      return "Open LLM Router can't be used on this installation right now; choose another model.";
    default:
      return undefined;
  }
}

/** A chat a safety refusal stopped, as its status line and its Resume say it. */
export const SAFETY_REFUSAL_STATUS = "A safety check stopped the last response. Send a message to continue, or resume to try again.";

/** What a person can do about a safety refusal. A message continues the chat
 * by itself; resuming tries the same request again, which helps on another
 * model. */
export function safetyRefusalAction(refusal: SafetyRefusal): string {
  return refusesReasoningRequest(refusal)
    ? "Reword the request, or the instructions that ask the model to write out its reasoning, and send it again."
    : "Send a message that puts the request another way, or resume on another model: each model has its own safety checks.";
}

/** What happened, in the provider's words where it gave any: the policy area, its explanation, and what became of a
 * response that had begun. */
export function safetyRefusalSummary(refusal: SafetyRefusal & { discarded?: true }): string {
  const area = safetyRefusalArea(refusal);
  const explanation = refusal.explanation;
  return [
    `The model provider's safety check stopped this response${area ? ` (${area})` : ""}${explanation ? `: “${explanation}”` : "."}`,
    ...(refusal.discarded ? ["What it had written so far was discarded, and none of its tool calls ran."] : []),
  ].join(" ");
}

function failureOutcome(notice: ModelProviderFailureNotice): string {
  const stopped = `Stopped after ${notice.attempts} attempt${notice.attempts === 1 ? "" : "s"}; no automatic retry is scheduled.`;
  // Nothing reached the provider: resuming sends the same conversation again.
  if (notice.reason === "invalid_request")
    return `${stopped} Nothing was sent to the provider. Continue from an earlier message, or resume once the chat has changed.`;
  if (notice.reason === "no_answer") return `${unansweredText(notice).summary} ${stopped} ${unansweredText(notice).action}`;
  const action = openLlmRouterAction(notice.code)
    ?? (notice.reason === "auth" ? "Check the provider connection in Settings."
    : notice.reason === "timeout" ? "Try a lower thinking effort or inspect the model request diagnostics."
    : notice.reason === "usage_limit" ? "Check the provider quota or select another provider."
    : notice.reason === "rejected" ? "Check the request or select another model or provider."
    : "Check the provider connection or try again later.");
  return `${stopped} ${action} Resume explicitly to continue.`;
}

/** The failure card's text under its title, which it never repeats:
 * the provider's error when it says more than the title, otherwise only the
 * HTTP status or provider token, then what happens next. */
export function modelProviderFailureDetail(notice: ModelProviderFailureNotice): string {
  if (notice.code === TEAM_MODEL_GONE) return TEAM_MODEL_GONE_DETAIL;
  if (isAgentRefusalNotice(notice)) return notice.error;
  if (notice.compaction) return contextSummaryDetail(notice, notice.compaction);
  if (notice.reason === "safety_refusal") return `${safetyRefusalSummary(notice.safetyRefusal ?? {})} ${safetyRefusalAction(notice.safetyRefusal ?? {})}`;
  const status = modelProviderStatus(notice);
  const cause = !failureErrorIsTitle(notice) ? modelProviderUnavailableDetail(notice) : status ? `The provider answered ${status}` : null;
  return cause ? `${cause}. ${failureOutcome(notice)}` : failureOutcome(notice);
}

/** The transcript text: the title once, then the detail. */
export function modelProviderFailureText(notice: ModelProviderFailureNotice): string {
  if (notice.code === TEAM_MODEL_GONE) return `${TEAM_MODEL_GONE_TITLE}. ${TEAM_MODEL_GONE_DETAIL}`;
  if (isAgentRefusalNotice(notice)) return `${AGENT_REFUSAL_TITLE}. ${notice.error}`;
  if (notice.compaction) return `${CONTEXT_SUMMARY_FAILURE_TITLE}: ${contextSummaryDetail(notice, notice.compaction)}`;
  if (notice.reason === "safety_refusal") return modelProviderFailureDetail(notice);
  const cause = modelProviderUnavailableDetail(notice);
  return `${failureErrorIsTitle(notice) ? cause : `${modelProviderFailureTitle(notice)}: ${cause}`}. ${failureOutcome(notice)}`;
}

export function modelProviderFailureNotice(value: ModelProviderFailureNotice): ModelProviderFailureNotice {
  return {
    reason: value.reason,
    attempts: value.attempts,
    error: value.error,
    ...(value.status !== undefined ? { status: value.status } : {}),
    ...(value.code !== undefined ? { code: value.code } : {}),
    ...(value.modelId !== undefined ? { modelId: value.modelId } : {}),
    ...(value.exhaustedBy !== undefined ? { exhaustedBy: value.exhaustedBy } : {}),
    ...(value.compaction !== undefined
      ? { compaction: { cause: value.compaction.cause, ...(value.compaction.answer !== undefined ? { answer: value.compaction.answer } : {}),
          ...(value.compaction.requested === true ? { requested: true as const } : {}) } }
      : {}),
    ...(value.safetyRefusal !== undefined
      ? { safetyRefusal: { ...(value.safetyRefusal.category !== undefined ? { category: value.safetyRefusal.category } : {}),
          ...(value.safetyRefusal.explanation !== undefined ? { explanation: value.safetyRefusal.explanation } : {}),
          ...(value.safetyRefusal.discarded === true ? { discarded: true as const } : {}) } }
      : {}),
    ...(value.unanswered !== undefined ? { unanswered: value.unanswered } : {}),
  };
}

function isContextSummaryFailure(value: unknown): value is ContextSummaryFailure {
  if (!value || typeof value !== "object") return false;
  const failure = value as Record<string, unknown>;
  return (CONTEXT_SUMMARY_CAUSES as readonly string[]).includes(String(failure.cause)) &&
    (failure.answer === undefined || (CONTEXT_SUMMARY_ANSWERS as readonly string[]).includes(String(failure.answer))) &&
    (failure.requested === undefined || failure.requested === true);
}

export function isModelProviderFailureNotice(value: unknown): value is ModelProviderFailureNotice {
  if (!value || typeof value !== "object") return false;
  const notice = value as Record<string, unknown>;
  return (MODEL_PROVIDER_REFUSAL_REASONS as readonly string[]).includes(String(notice.reason)) &&
    Number.isSafeInteger(notice.attempts) && (notice.attempts as number) >= 1 &&
    typeof notice.error === "string" &&
    (notice.status === undefined || Number.isSafeInteger(notice.status)) &&
    (notice.code === undefined || typeof notice.code === "string") &&
    (notice.modelId === undefined || typeof notice.modelId === "string") &&
    (notice.exhaustedBy === undefined || ["attempts", "budget", "non_retryable"].includes(String(notice.exhaustedBy))) &&
    (notice.compaction === undefined || isContextSummaryFailure(notice.compaction)) &&
    (notice.safetyRefusal === undefined || isSafetyRefusal(notice.safetyRefusal)) &&
    (notice.unanswered === undefined || (UNANSWERED_CAUSES as readonly string[]).includes(String(notice.unanswered)));
}

/** Whether a failure is a safety refusal of the conversation itself, not of a
 * context summary: a message then continues the chat by itself, as after an
 * answer, while any other failure holds messages until someone resumes. */
export function isSafetyRefusalNotice(value: unknown): value is ModelProviderFailureNotice & { reason: "safety_refusal" } {
  return isModelProviderFailureNotice(value) && value.reason === "safety_refusal" && value.compaction === undefined;
}

/** Consecutive parked steps after which a plain rejection stops being described
 * as something the next retry might fix on its own. */
export const REPEATED_REJECTION_STEPS = 3;

export function modelProviderUnavailableTitle(notice: Pick<ModelProviderUnavailableNotice, "reason">): string {
  switch (notice.reason) {
    case "timeout":
      return "Model response timed out";
    case "usage_limit":
      return "Model provider usage limit reached";
    case "rate_limited":
      return "Model provider rate limited";
    case "auth":
      return "Model provider refused the credential";
    case "provider_error":
      return "Model provider error";
    case "rejected":
      return "Model provider rejected the request";
    case "no_answer":
      return UNANSWERED.empty.title;
    case "invalid_request":
      return "The chat could not be sent to the model";
    case "safety_refusal":
      return "Response stopped by a safety check";
    default:
      return "Model provider unreachable";
  }
}

/** One sentence naming the refusal, with its HTTP status and provider token when known. */
export function modelProviderUnavailableDetail(notice: Pick<ModelProviderUnavailableNotice, "reason" | "status" | "code" | "error">): string {
  const status = modelProviderStatus(notice);
  return status && !notice.error.includes(status) ? `${notice.error} (${status})` : notice.error;
}

/** `HTTP 401 authentication_error`, `HTTP 503`, or the provider token alone. */
function modelProviderStatus(notice: Pick<ModelProviderUnavailableNotice, "status" | "code">): string | undefined {
  return notice.status ? `HTTP ${notice.status}${notice.code ? ` ${notice.code}` : ""}` : notice.code;
}

/** The transcript text: what happened, what the platform does about it, and what the user can do. */
export function modelProviderUnavailableText(notice: ModelProviderUnavailableNotice): string {
  const retryAt = formatRetryAt(notice.retryAt);
  const action =
    notice.code !== undefined && OPEN_LLM_ROUTER_SERVICE_CODES.includes(notice.code)
      ? `${OPEN_LLM_ROUTER_FAILED}, or choose another model in the chat; it retries automatically.`
      : notice.reason === "auth"
      ? "Check the provider connection in Settings; the chat retries automatically once the credential is accepted."
      : notice.reason === "usage_limit"
        ? "The chat retries automatically and continues once the provider accepts requests again; switching the active provider connection in Settings takes effect on the next retry."
        : // A 4xx rejection is the provider's verdict on this exact request, so a
          // retry sends the same thing again. The platform keeps retrying, since
          // the account or the connection can change underneath it, but once the
          // same verdict has come back several times it says so rather than
          // implying the wait alone will clear it.
          notice.reason === "rejected" && notice.consecutive >= REPEATED_REJECTION_STEPS
          ? "The provider has refused this request the same way every time, so waiting alone is unlikely to clear it; change the active provider connection or the model in Settings, and the next retry uses the new one."
          : "The chat retries automatically and continues where it left off.";
  return `${modelProviderUnavailableTitle(notice)}: ${modelProviderUnavailableDetail(notice)}. ${notice.attempts} attempt${notice.attempts === 1 ? "" : "s"} failed${
    notice.consecutive > 1 ? ` (${notice.consecutive} steps in a row)` : ""
  }; the next retry is at ${retryAt}. ${action}`;
}

/** The status line shown while the session waits for the retry. */
export function modelProviderUnavailableStatus(notice: ModelProviderUnavailableNotice): string {
  return `${modelProviderUnavailableTitle(notice)} (${modelProviderUnavailableDetail(notice)}); retrying automatically`;
}

/** A refusal as someone who isn't the chat's owner reads it: the reason and the HTTP status. The provider's own token
 * and words can name the service the owner's connection goes through, and what to do about it is the owner's. */
export function readerProviderNotice<Notice extends ModelProviderFailureNotice | ModelProviderUnavailableNotice>(notice: Notice): Notice {
  const { code: _code, ...rest } = notice;
  return { ...rest, error: modelProviderFailureTitle(notice) } as Notice;
}

function formatRetryAt(value: string): string {
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : new Date(time).toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** Only the notice fields of a transcript node or receipt that carries one, in a fixed order. */
export function modelProviderUnavailableNotice(value: ModelProviderUnavailableNotice): ModelProviderUnavailableNotice {
  return {
    reason: value.reason,
    ...(value.status !== undefined ? { status: value.status } : {}),
    ...(value.code !== undefined ? { code: value.code } : {}),
    attempts: value.attempts,
    consecutive: value.consecutive,
    retryAt: value.retryAt,
    error: value.error,
  };
}

export function isModelProviderUnavailableNotice(value: unknown): value is ModelProviderUnavailableNotice {
  if (!value || typeof value !== "object") return false;
  const notice = value as Record<string, unknown>;
  return (
    typeof notice.reason === "string" &&
    typeof notice.attempts === "number" &&
    typeof notice.consecutive === "number" &&
    typeof notice.retryAt === "string" &&
    typeof notice.error === "string"
  );
}
