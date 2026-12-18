import { HTTPError, isErrorResponse } from "@richie-rpc/client";
import { apiErrorMessage } from "./api-error";

/**
 * 5xx codes that are a definite refusal: the server recorded and changed
 * nothing (storage did not answer or was busy before anything was written,
 * or r5d was switching releases before the operation started). The server's own
 * list is NOTHING_RECORDED_CODES; r5dctl keeps the same one
 * (DEFINITE_SERVER_REFUSAL_CODES in packages/r5d-api/src/index.ts).
 */
export const DEFINITE_SERVER_REFUSAL_CODES: ReadonlySet<string> = new Set(["storage_unavailable", "storage_busy", "server_handover", "storage_upgrade_required"]);

/** Whether a 5xx answer's body says that nothing was recorded or changed: a
 * definite refusal code, or a refusal before admission. */
export function definiteServerRefusal(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const { code, rejectedBeforeAdmission } = body as { code?: unknown; rejectedBeforeAdmission?: unknown };
  return rejectedBeforeAdmission === true || (typeof code === "string" && DEFINITE_SERVER_REFUSAL_CODES.has(code));
}

/**
 * Whether a failed request's outcome is unknown: its answer was lost, so the
 * operation may have run (or still be running) on the server. That is a
 * network error, a response the client could not read, a 5xx from the edge in
 * front of the server (a 502 or 504, also after its 100 s response limit), or
 * a 5xx from the server whose code does not say that nothing was changed (the
 * operation continues after a release switch, `operation_continues`; it did
 * not finish in the request, `creation_in_progress`; another request runs it,
 * `operation_in_progress`; or no code at all).
 *
 * Workspace operations run in the request and answer their outcome: repeating
 * such a request with the same identity (its requestId) continues the same
 * operation and answers its outcome; it never runs twice. A definite refusal
 * is not repeated: a 4xx, or a 5xx with a code of DEFINITE_SERVER_REFUSAL_CODES
 * or `rejectedBeforeAdmission` (nothing was recorded, so it is shown at once,
 * and a new attempt takes a new identity). A request the client refused to
 * send (its own validation) is definite too.
 */
export function requestOutcomeUnknown(error: unknown): boolean {
  if (isErrorResponse(error)) return error.status >= 500 && !definiteServerRefusal(error.payload);
  if (error instanceof HTTPError) return !(error.status >= 400 && error.status < 500) && !definiteServerRefusal(error.body);
  if (error instanceof Error && error.name === "ClientValidationError") {
    const field = (error as { field?: unknown }).field;
    return typeof field === "string" && field.startsWith("response");
  }
  return true;
}

/** Why an answer was lost, for the line a caller shows while it asks again:
 * the server's reason when it gave one (`operation_continues` and the others
 * say what was recorded), else the error's own message. */
export function lostAnswerReason(error: unknown): string {
  return apiErrorMessage(error, "no answer").replace(/[.\s]+$/, "");
}

/** 5xx codes that say the operation goes on on the server, and a repeat of the
 * request waits for it again: a branch creation that outlasted its request's
 * wait (`creation_in_progress`), one another request runs
 * (`operation_in_progress`), one recorded across a release switch
 * (`operation_continues`). Not a lost answer to report: a caller that shows the
 * operation's progress (a creation's step) keeps showing it and asks again. */
const GOES_ON_CODES: ReadonlySet<string> = new Set(["creation_in_progress", "operation_in_progress", "operation_continues"]);

/** Whether a failed request's answer says its operation goes on on the server (GOES_ON_CODES). */
export function operationGoesOn(error: unknown): boolean {
  if (!requestOutcomeUnknown(error)) return false;
  const code = isErrorResponse(error) ? (error.payload as { code?: unknown } | null)?.code
    : error instanceof HTTPError ? (error.body as { code?: unknown } | null)?.code : undefined;
  return typeof code === "string" && GOES_ON_CODES.has(code);
}

/** The pause before repeat number `attempt` (0-based) of a request whose answer was lost. */
export const repeatDelayMs = (attempt: number) => Math.min(8_000, 1_000 * 2 ** attempt);

/**
 * Sends a request, and sends it again while its answer is lost
 * (requestOutcomeUnknown), up to `repeats` more times with a growing pause.
 * `onRepeat` hears of each repeat before its pause, for the progress a caller
 * shows. Only for a request whose repeat continues the same operation and
 * answers its outcome. Any other error is the answer, at once.
 */
export async function repeatWhileOutcomeUnknown<T>(
  send: () => Promise<T>,
  options: { repeats?: number; wait?: (ms: number) => Promise<void>; onRepeat?: (error: unknown, attempt: number, delayMs: number) => void } = {},
): Promise<T> {
  const repeats = options.repeats ?? 4;
  const wait = options.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let attempt = 0; ; attempt++) {
    try {
      return await send();
    } catch (error) {
      if (!requestOutcomeUnknown(error) || attempt >= repeats) throw error;
      const delayMs = repeatDelayMs(attempt);
      options.onRepeat?.(error, attempt, delayMs);
      await wait(delayMs);
    }
  }
}
