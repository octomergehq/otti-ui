/**
 * Who asks for a recent sign-in, and when (src/app/recent-sign-in.tsx): the open request of the "Confirm it's you"
 * dialog, and the API answers that open it. Apart from the dialog so that the API client can open it without loading
 * the dialog's components.
 */
import { desktop } from "@/app/desktop/bridge";
import { RECENT_SIGN_IN_REQUIRED } from "../../shared/signup";

/** What the person is asked to confirm for: the action in words ("show this secret's value"), what the page runs
 * again once they are back on it (a key the page recognizes, `useResumeAfterRecentSignIn`), and whether the page holds
 * changes that aren't saved, which signing in again in this browser loses (it leaves the page). */
export type RecentSignInRequest = { what?: string; resume?: string; unsaved?: boolean };

let asking: RecentSignInRequest | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** Follows the open request (`useSyncExternalStore`). */
export function subscribeToRecentSignInRequests(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The open request; null while the dialog is closed. */
export const recentSignInRequest = (): RecentSignInRequest | null => asking;

/** Opens "Confirm it's you" (`RecentSignInDialog`, which the app's layout renders once). Never inside the desktop app,
 * whose window has no browser session to confirm. */
export function askForRecentSignIn(request: RecentSignInRequest = {}): void {
  if (desktop) return;
  asking = request;
  emit();
}

/** Closes the dialog. */
export function stopAskingForRecentSignIn(): void {
  asking = null;
  emit();
}

/** Whether an API refusal's code (`apiErrorCode`) was for want of a recent sign-in: the dialog asks then, so the page
 * shows nothing else for it. */
export const isRecentSignInRefusal = (code: string | null | undefined): boolean => code === RECENT_SIGN_IN_REQUIRED;

/** A refused API answer (a clone that the caller doesn't read): one for want of a recent sign-in opens the dialog,
 * unless it is open already (a page may have asked with more to say). True when it was such a refusal. */
export async function noticeRecentSignInRefusal(response: Response): Promise<boolean> {
  if (desktop || response.status !== 403) return false;
  let body: { code?: unknown } | null = null;
  try {
    body = (await response.json()) as { code?: unknown } | null;
  } catch {
    return false;
  }
  if (body?.code !== RECENT_SIGN_IN_REQUIRED) return false;
  if (!asking) askForRecentSignIn();
  return true;
}
