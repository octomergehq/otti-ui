/**
 * Who is signed in, inside the desktop app. The app signs in with a device code approved in the
 * system browser and keeps the sign-in itself: the page has no browser session, so the web app's
 * session comes from the app's account instead of `/api/auth/session`. It has no web sign-in and no
 * sign-in methods (those are a browser session's).
 */
import { desktop, type ServerAccount } from "./bridge";
import { desktopState, startDesktopState } from "./state";

export type DesktopSession = {
  user: { id: string; name: string; email: string; image: string | null; handle: string };
  subject: string;
  signIn: null;
  signInMethods: null;
};

/** The web app's session for the app's account; null when nobody is signed in. */
export function desktopSession(account: ServerAccount | null): DesktopSession | null {
  if (!account?.signedIn || !account.user) return null;
  const { id, name, email, image, handle } = account.user;
  return { user: { id, name: name || email, email, image: image ?? null, handle }, subject: id, signIn: null, signInMethods: null };
}

/** Reads the session from the app (the web app's `useSession` inside the desktop app). */
export async function readDesktopSession(): Promise<DesktopSession | null> {
  if (!desktop) return null;
  await startDesktopState();
  return desktopSession(desktopState().account);
}
