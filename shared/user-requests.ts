/**
 * Requests to the user: an agent's questions
 * (`ask_user_questions`), its request for environment credentials
 * (`request_env_variables`) and an MCP server's request for the user's input
 * during a tool call. A request never pauses the agent; it stays open in the
 * chat until the user answers or dismisses it, or another agent answers or
 * dismisses a question or an environment request with r5dctl,
 * and only that reply closes it, or until the agent that asked dismisses its
 * own question or environment request (`dismiss_user_requests`), for
 * example after the user answered it in an ordinary message.
 */

export const USER_REQUEST_KINDS = ["question", "credentials", "mcp_elicitation"] as const;
export type UserRequestKind = (typeof USER_REQUEST_KINDS)[number];

/** The tool with which the agent that asked dismisses its own questions and
 * environment requests. */
export const DISMISS_USER_REQUESTS_TOOL = "dismiss_user_requests";

/** An open request on the conversation's selected path. */
export type UserRequestSummary = {
  /** The call that asked; a reply names it. */
  toolCallId: string;
  toolName: string;
  kind: UserRequestKind;
  /** What is asked, bounded: the questions, numbered ("1. …\n2. …"), the
   * variable names or the server. */
  summary: string;
  /** A question request's questions, one entry each, in the agent's Markdown,
   * bounded together like `summary`. Absent from requests recorded
   * before they were: their readers split `summary` (`requestQuestionTexts`). */
  questions?: string[];
};

/**
 * A question request's questions in the agent's Markdown, one entry each:
 * those the request records, or, for one recorded without them, its
 * numbered summary ("1. …\n2. …", each question possibly over several lines)
 * split at each line that carries the next number. That split is a guess: a
 * question with its own numbered list reads as several.
 */
export function requestQuestionTexts(request: Pick<UserRequestSummary, "summary" | "questions">): string[] {
  if (request.questions) return request.questions;
  const questions: string[] = [];
  if (!request.summary) return questions;
  for (const line of request.summary.split("\n")) {
    const numbered = /^(\d+)\. /.exec(line);
    if (numbered && Number(numbered[1]) === questions.length + 1) questions.push(line.slice(numbered[0].length));
    else if (questions.length) questions[questions.length - 1] += `\n${line}`;
    else questions.push(line);
  }
  return questions;
}

/** How a message names the request it replies to. `dismissed` closes the
 * request without an answer; `quiet` with it closes it without telling the
 * agent (a quiet dismissal: nothing wakes or reaches the agent, which can
 * look its requests up with `otti session requests`). The server records
 * the request's tool name. */
export type UserRequestReply = { toolCallId: string; toolName?: string; dismissed?: boolean; quiet?: boolean };

/** On the result the chat shows for a question or an environment request:
 * the agent that asked dismissed it itself, with the reason it gave
 * the user, by its `dismiss_user_requests` call `toolCallId`. */
export type UserRequestAgentDismissal = { reason: string; toolCallId: string };

/** A result's agent dismissal. Persisted display data is untrusted: a
 * malformed value is none. */
export function userRequestAgentDismissal(result: unknown): UserRequestAgentDismissal | undefined {
  const value = result && typeof result === "object" && !Array.isArray(result) ? (result as { agentDismissal?: unknown }).agentDismissal : undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const { reason, toolCallId } = value as Record<string, unknown>;
  return typeof toolCallId === "string" && toolCallId ? { reason: typeof reason === "string" ? reason : "", toolCallId } : undefined;
}
