/**
 * Who is signed in, inside the desktop app. The app signs in through the system browser, where the
 * person authorizes it, and keeps the sign-in itself: the page has no browser session, so the web app's
 * session comes from the app's account instead of `/api/auth/session`. It has no web sign-in and no
 * sign-in methods (those are a browser session's).
 *
 * The app's sign-in is the computer's shared one, which otti, otti-worker and otti-browser there use
 * too, so it may allow less than the chats need: a remote's sign-in (Remote) or a browser's (Browser)
 * reaches none of the web app's API. Such a sign-in is no session here: the page shows the app's
 * sign-in, which explains why and adds access to that same sign-in (src/app/desktop/sign-in.tsx).
 */
import { HTTPError } from "@richie-rpc/client";
import { credentialAllows, isEnrollmentRefusal } from "@ricsam/r5d-api/credential-scopes";
import { desktop, type ServerAccount } from "./bridge";
import { desktopState, startDesktopState } from "./state";

export type DesktopSession = {
  user: { id: string; name: string; email: string; image: string | null; handle: string };
  subject: string;
  signIn: null;
  signInMethods: null;
  /** A credential is never asked for a recent sign-in: what only a browser session may do opens in the browser. */
  recentSignIn: null;
  confirmation: null;
};

/** Whether the app's sign-in can show the chats: the web app's API answers a sign-in that allows otti
 * (read only) or more, and nothing less. */
export function desktopSignInShowsChats(account: ServerAccount | null): boolean {
  return !!account?.signedIn && credentialAllows(account.scopes ?? [], "r5dctl:read");
}

/** The web app's session for the app's account; null when nobody is signed in, or when the sign-in
 * can't show the chats. */
export function desktopSession(account: ServerAccount | null): DesktopSession | null {
  if (!account?.signedIn || !account.user || !desktopSignInShowsChats(account)) return null;
  const { id, name, email, image, handle } = account.user;
  return { user: { id, name: name || email, email, image: image ?? null, handle }, subject: id, signIn: null, signInMethods: null, recentSignIn: null, confirmation: null };
}

/** The server refused the app's sign-in for the chats: its words, and whether the sign-in connects only the
 * worker it was enrolled for, which signing in again in the app can't change. */
export type ChatAccessRefusal = { detail: string | null; enrollment: boolean };

/** The refusal a request failed with when the server refused the app's sign-in for the chats (403
 * `credential_scope_required`), else null. The app's own account may not say so: a sign-in that
 * connects only one worker, or one narrowed since the app last checked it. */
export function chatAccessRefusal(error: unknown): ChatAccessRefusal | null {
  if (!(error instanceof HTTPError) || error.status !== 403) return null;
  const body: unknown = error.body;
  if (!body || typeof body !== "object" || (body as { code?: unknown }).code !== "credential_scope_required") return null;
  const detail = (body as { error?: unknown }).error;
  const text = typeof detail === "string" && detail.trim() ? detail.trim() : null;
  return { detail: text, enrollment: isEnrollmentRefusal(text ?? undefined) };
}

/** Reads the session from the app (the web app's `useSession` inside the desktop app). */
export async function readDesktopSession(): Promise<DesktopSession | null> {
  if (!desktop) return null;
  await startDesktopState();
  return desktopSession(desktopState().account);
}
