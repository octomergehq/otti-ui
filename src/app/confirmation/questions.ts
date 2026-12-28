/**
 * "Confirm it's you" where the page is (shared/confirmation.ts): a call that the server refuses until the person
 * confirmed it's them waits for the dialog (`ConfirmDialog`), and is sent again once they did. Apart from the dialog so
 * that the API client can open it without loading its components.
 */
import { HTTPError, isErrorResponse } from "@richie-rpc/client";
import { CONFIRMATION_REQUIRED, confirmationRequestSchema, type ConfirmationRequest } from "../../../shared/confirmation";
import { RECENT_SIGN_IN_REQUIRED } from "../../../shared/signup";
import { proofHeaders } from "./proof";

export type OpenQuestion = { request: ConfirmationRequest; settle: (confirmed: boolean) => void };

let open: OpenQuestion | null = null;
let answer: Promise<boolean> | null = null;
const listeners = new Set<() => void>();
const show = (next: OpenQuestion | null) => {
  open = next;
  listeners.forEach((listener) => listener());
};

/** Follows the question on screen (`useSyncExternalStore`). */
export function subscribeToQuestion(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const openQuestion = (): OpenQuestion | null => open;

/** Asks the person: true once they confirmed it's them. A question that is on screen already answers for this call too. */
export function askToConfirm(request: ConfirmationRequest): Promise<boolean> {
  answer ??= new Promise<boolean>((resolve) => {
    const question: OpenQuestion = {
      request,
      settle: (confirmed) => {
        resolve(confirmed);
        // An answer that comes after the person closed the question leaves the next one on screen.
        if (open !== question) return;
        answer = null;
        show(null);
      },
    };
    show(question);
  });
  return answer;
}

/** What a refused answer's body asks to have confirmed; null for any other. */
export function requiredConfirmation(body: unknown): ConfirmationRequest | null {
  const { code, confirmation } = (body ?? {}) as { code?: unknown; confirmation?: unknown };
  return code === CONFIRMATION_REQUIRED ? (confirmationRequestSchema.safeParse(confirmation).data ?? null) : null;
}

/** Whether a refusal's code (`apiErrorCode`) was only for want of a confirmation, which the person was asked for: a page
 * with nothing to add to that says nothing more. */
export const isConfirmationRefusal = (code: string | null | undefined): boolean => code === CONFIRMATION_REQUIRED || code === RECENT_SIGN_IN_REQUIRED;

/** Sends a call, and again once the person confirmed it's them, if it waits for that. */
export async function withConfirmation<T>(send: () => Promise<T>): Promise<T> {
  try {
    return await send();
  } catch (error) {
    const request = requiredConfirmation(isErrorResponse(error) ? error.payload : error instanceof HTTPError ? error.body : null);
    if (!request || !(await askToConfirm(request))) throw error;
    return send();
  }
}

/** The same for a request to one of this server's routes beside the API: the answer that counts, not yet read. `asks`
 * runs before the person is asked. */
export async function confirmedFetch(path: string, options: { method: string; body: unknown; asks?: () => void }): Promise<Response> {
  const send = () =>
    fetch(path, {
      method: options.method,
      credentials: "same-origin",
      headers: { "content-type": "application/json", ...proofHeaders() },
      body: JSON.stringify(options.body),
    });
  const response = await send();
  const request = response.status === 403 ? requiredConfirmation(await response.clone().json().catch(() => null)) : null;
  if (request) options.asks?.();
  return request && (await askToConfirm(request)) ? send() : response;
}
