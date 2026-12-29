import type { AskUserQuestionsToolCall, RequestEnvVariablesToolCall } from "./conversation";
import type { RequestAnswerer } from "./agent-tool-results";
import { parseRequestedEnvVariables } from "./env-requests";
import { messageSentBy, normalizeMessageOrigin, type MessageSentBy } from "./message-origin";
import { userRequestAgentDismissal } from "./user-requests";

export function isToolRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Preserve invalid entries for the generic display fallback, including non-array lists. */
export function toolEntries<T>(value: T[] | undefined): T[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value as T];
}

/** Only checks data consumed by the question panel; never repairs authored data. */
export function isQuestionToolCall(value: unknown): value is AskUserQuestionsToolCall {
  if (!isToolRecord(value) || value.name !== "ask_user_questions" || typeof value.id !== "string" || !isToolRecord(value.input)) return false;
  const questions = value.input.questions;
  return Array.isArray(questions) && questions.length > 0 && questions.every((q) =>
    isToolRecord(q) && typeof q.id === "string" && typeof q.question === "string" &&
    (q.allowMultiple === undefined || typeof q.allowMultiple === "boolean") &&
    (q.recommendedOptionId === undefined || typeof q.recommendedOptionId === "string") &&
    Array.isArray(q.options) && q.options.every((o) => isToolRecord(o) && typeof o.id === "string" && typeof o.label === "string" &&
      (o.description === undefined || typeof o.description === "string")));
}

/** The execution parser throws on invalid environment requests; display discovery must not. */
export function isEnvToolCall(value: unknown): value is RequestEnvVariablesToolCall {
  if (!isToolRecord(value) || value.name !== "request_env_variables" || typeof value.id !== "string" || !isToolRecord(value.input)) return false;
  try {
    return parseRequestedEnvVariables(value.input).length > 0;
  } catch {
    return false;
  }
}

type DisplayAnswers = { type: "ask_user_questions"; toolCallId: string; content?: string; dismissed?: boolean;
  answers: Array<{ question: string; selectedLabels: string[]; customAnswer?: string }> };

/** The user's reply to questions: answers, or a dismissal without them. */
export function isQuestionToolResult<T>(value: T): value is T & DisplayAnswers {
  return isToolRecord(value) && value.type === "ask_user_questions" && typeof value.toolCallId === "string" &&
    (value.content === undefined || typeof value.content === "string") && (value.dismissed === undefined || typeof value.dismissed === "boolean") &&
    Array.isArray(value.answers) && (value.answers.length > 0 || value.dismissed === true) &&
    value.answers.every((a) => isToolRecord(a) && typeof a.question === "string" && Array.isArray(a.selectedLabels) &&
      a.selectedLabels.every((label) => typeof label === "string") && (a.customAnswer === undefined || typeof a.customAnswer === "string"));
}

/** A reply to questions, the user's or another agent's with r5dctl: not the
 * dismissal of the agent that asked them, which answers nothing and
 * shows on the questions themselves. */
export function isQuestionReplyResult<T>(value: T): value is T & DisplayAnswers {
  return isQuestionToolResult(value) && !userRequestAgentDismissal(value);
}

/** A reply's `answeredBy`, when it names an agent session that answered a
 * request to the user with r5dctl; anything else, absent or
 * malformed, reads as the user's reply. */
export function requestAnswerer(value: unknown): RequestAnswerer | undefined {
  if (!isToolRecord(value) || typeof value.sessionId !== "string" || !value.sessionId || typeof value.workerLabel !== "string") return undefined;
  return { sessionId: value.sessionId, workerLabel: value.workerLabel, ...(typeof value.sessionName === "string" && value.sessionName ? { sessionName: value.sessionName } : {}) };
}

/** A reply's `sentBy`: the teammate who answered or dismissed the agent's questions with the user's prompt access, or the
 * member who replied in a team's own chat; anything else, absent or malformed, reads as the user's own reply. */
export function replySentBy(value: unknown): MessageSentBy | undefined {
  return messageSentBy({ origin: normalizeMessageOrigin({ kind: "user", sentBy: value }) });
}

/** One line of at most `limit` characters: stored display data never opens
 * a new line or a heading where it is shown. */
function inlineText(value: string, limit: number): string {
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

/** How a card or the overview names the agent that answered: its name and
 * short ID, and its worker, each on one line. Without `workers` (a teammate's
 * read of a shared session) the worker is left out. */
export function describeRequestAnswerer(answerer: RequestAnswerer, options: { workers?: boolean } = {}): string {
  const id = inlineText(answerer.sessionId, 64).slice(0, 8);
  const name = answerer.sessionName ? inlineText(answerer.sessionName, 80) : "";
  return `agent ${name ? `${name} (${id})` : id}${options.workers === false ? "" : ` on ${inlineText(answerer.workerLabel, 64)}`}`;
}
