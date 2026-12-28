/**
 * Inside the desktop app the page acts with the computer's own sign-in, which every program there could use, so what gives
 * lasting access waits for the account's owner as an agent's request does. The person is at the window: the request
 * opens there at once (`ApprovalDialog`), and once they approved it the page's call goes on by itself. Apart from the
 * dialog so that the API client can open it without loading its components.
 */
import { HTTPError, isErrorResponse } from "@richie-rpc/client";
import { desktop } from "@/app/desktop/bridge";
import { APPROVAL_REQUIRED, approvalReferenceSchema, type ApprovalReference } from "../../../shared/approvals";

export type OpenApproval = { approval: ApprovalReference; settle: (approved: boolean) => void };

let open: OpenApproval | null = null;
const listeners = new Set<() => void>();
const show = (next: OpenApproval | null) => {
  open = next;
  listeners.forEach((listener) => listener());
};

/** Follows the request on screen (`useSyncExternalStore`). */
export function subscribeToApproval(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const openApproval = (): OpenApproval | null => open;

/** Asks the person at the window: true once they approved the request. */
function askForApproval(approval: ApprovalReference): Promise<boolean> {
  open?.settle(false);
  return new Promise((resolve) => {
    const settle = (approved: boolean) => {
      if (open?.settle === settle) show(null);
      resolve(approved);
    };
    show({ approval, settle });
  });
}

const bodyOf = (error: unknown): unknown => (isErrorResponse(error) ? error.payload : error instanceof HTTPError ? error.body : null);

/** The request that a refused call waits for, or null for any other failure. */
function requiredApproval(error: unknown): ApprovalReference | null {
  const { code, approval } = (bodyOf(error) ?? {}) as { code?: unknown; approval?: unknown };
  return code === APPROVAL_REQUIRED ? (approvalReferenceSchema.safeParse(approval).data ?? null) : null;
}

/** Sends a call, and again once the person approved what it waits for. When they didn't, the refusal stands, in words for
 * the person: the server's own are for a program, which sends the call again later. */
export async function withApproval<T>(send: () => Promise<T>): Promise<T> {
  if (!desktop) return send();
  try {
    return await send();
  } catch (error) {
    const approval = requiredApproval(error);
    if (!approval) throw error;
    if (await askForApproval(approval)) return send();
    Object.assign(bodyOf(error) as object, { error: "You didn't approve it, so nothing changed." });
    throw error;
  }
}
