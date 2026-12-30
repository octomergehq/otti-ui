import { HTTPError, isErrorResponse } from "@richie-rpc/client";
import { shownMessage } from "@/app/billing/plan-offers";

function reason(body: unknown): string | undefined {
  const error = (body as { error?: unknown } | null | undefined)?.error;
  return typeof error === "string" && error ? error : undefined;
}

/**
 * The one wording rule for an API failure shown to the user: the server's
 * reason (`{ error }`) when it gave one, otherwise the error's own message,
 * otherwise `fallback`. A status the API contract does not declare (such as an
 * upload's 409 name conflict or 413 size limit) still carries the server's
 * reason in its body. Inside the iPhone app the reason offers no plan
 * (`shownMessage`).
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (isErrorResponse(error)) return shownMessage(reason(error.payload) ?? fallback);
  if (error instanceof HTTPError) return shownMessage(reason(error.body) ?? fallback);
  return error instanceof Error && error.message ? shownMessage(error.message) : fallback;
}

/** Whether the server answered at all: otherwise the error has the browser's own words for a lost connection. */
export const apiAnswered = (error: unknown): boolean => isErrorResponse(error) || error instanceof HTTPError;
/** Nobody answered, or the server couldn't for now (a 5xx): asked again, it may. */
export const apiUnavailable = (error: unknown): boolean => (isErrorResponse(error) || error instanceof HTTPError ? error.status >= 500 : true);

/** The machine-readable `code` of an API error response, if any: also of a status the contract does not declare. */
export function apiErrorCode(error: unknown): string | null {
  const body = isErrorResponse(error) ? error.payload : error instanceof HTTPError ? error.body : null;
  const code = (body as { code?: unknown } | null | undefined)?.code;
  return typeof code === "string" ? code : null;
}
