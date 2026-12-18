/**
 * The sign-up routes the two pages without a session call: a newcomer's pending sign-up, the handle check,
 * completing or cancelling the sign-up and the waitlist entry. They are
 * cookie-bound auth routes like /api/auth/session, outside the API contract.
 */
import { readJsonResponse } from "../../../shared/http-response";
import type { HandleCheck, PendingSignUpView, SignUpCancellation, SignUpCompletion, WaitlistEntryView } from "../../../shared/signup";
import type { HeardFrom } from "../../../shared/analytics";

export class SignUpRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: "same-origin", ...init });
  const body = await readJsonResponse<T & { error?: string; code?: string }>(response, "The sign-up request failed");
  if (!response.ok) throw new SignUpRequestError(response.status, body.error ?? "The sign-up request failed", body.code);
  return body;
}

export const signUpApi = {
  pending: () => request<PendingSignUpView>("/api/auth/signup"),
  checkHandle: (handle: string, signal?: AbortSignal) => request<HandleCheck>(`/api/auth/signup/handle?handle=${encodeURIComponent(handle)}`, { signal }),
  /** Creates the account with `handle`, and the optional answer to "How did you hear about r5d?". */
  complete: (handle: string, heardFrom: HeardFrom | null = null) =>
    request<SignUpCompletion>("/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(heardFrom ? { handle, heardFrom } : { handle }),
    }),
  /** "Already have an r5d account?": ends the sign-up, freeing its sign-in at r5d's broker, and says where to sign in. */
  cancel: () => request<SignUpCancellation>("/api/auth/signup/cancel", { method: "POST" }),
  waitlist: () => request<WaitlistEntryView>("/api/auth/waitlist"),
};

/** Whether a failed request means there is nothing to show: the sign-up expired, or this browser has no waitlist entry. */
export function isGone(error: unknown) {
  return error instanceof SignUpRequestError && error.status === 404;
}
