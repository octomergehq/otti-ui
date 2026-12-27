/**
 * The web app inside the iPhone app. The app shows this server's web app in a web view and exposes its bridge as
 * `window.ottiPhone` to the page's main frame, before the page's scripts run; in a browser there is none, and nothing
 * of this folder changes what the web app does there.
 *
 * Inside the app the page has an ordinary browser session, its cookie: the app signs in at a sign-in provider in the
 * system's sign-in sheet (or with a code that the person approves on another device), and that sign-in carries a
 * one-time code that the app redeems in its web view for this browser session (`POST /api/auth/app-session`). The app
 * keeps a sign-in of its own, read only, for its notifications and its badge. The bridge is for what only the app can
 * do: signing in and out, the server it shows, links that leave the server, and notification taps.
 */
// The bridge's contract. The iPhone app implements the same calls and events: change both together.

/** What the app is. */
export interface PhoneInfo {
  bridgeVersion: number;
  /** The app's version and build. */
  appVersion: string;
  build: string;
  platform: "ios";
  /** The server's origin the web view shows. */
  server: string;
}

/** Where the app's sign-in is. `approved`: the app now redeems the session in the web view, and the page goes away.
 * `elsewhere`: a sign-in with a code, waiting until `expiresAt` for an approval made on another device, with the address
 * and the code the approval page asks for. */
export type PhoneSignIn =
  | { state: "approved" }
  | { state: "cancelled" }
  | { state: "failed"; error: string }
  | { state: "elsewhere"; verificationUri: string; verificationUriComplete: string; userCode: string; expiresAt: string };

/** Events from the app. */
export type PhoneEvent =
  /** A notification was tapped: show this path of the server (with its search and hash). */
  | { type: "navigate"; path: string }
  /** The sign-in that `signIn` started changed, after it answered `elsewhere`. */
  | { type: "sign-in"; signIn: PhoneSignIn | { state: "expired" } }
  /** A swipe from the screen's left edge that the page keeps (`keepEdge`), where it starts beside the page: where the
   * finger is, in pixels from the page's own left edge (below 0 while it is still beside the page), and when, in
   * milliseconds. `end`: it let go there. `cancel`: it is no swipe after all. */
  | { type: "edge"; phase: "move" | "end" | "cancel"; x: number; time: number };

/** How the app signs in: at a sign-in provider in the system's sign-in sheet, which closes by itself signed in (the
 * provider and method the sign-in pages offer; neither: the installation's own choice), or with a code that the person
 * approves on another device (`code`). `confirm` (bridge version 2): the person signs in again at the provider to
 * confirm it's them before one of the riskiest actions, which the server records on this web view's session (a
 * recent sign-in); the sign-in must be the app's own account's. */
export type PhoneSignInOptions = { provider?: string; method?: string | null; code?: boolean; confirm?: boolean };

/** The bridge version whose `signIn` takes `confirm`. */
export const PHONE_CONFIRM_BRIDGE_VERSION = 2;

export interface OttiPhoneBridge {
  info(): Promise<PhoneInfo>;
  /** Starts the app's sign-in. It answers when the sign-in sheet closes, or at once with `elsewhere` for a code. */
  signIn(options?: PhoneSignInOptions): Promise<PhoneSignIn>;
  /** Stops waiting for an approval made elsewhere. */
  cancelSignIn(): Promise<void>;
  /** Signs this phone out: its sign-in is revoked, which ends this browser session too, and the web view forgets
   * this site's data. `signedOut` is false when the person cancelled. */
  signOut(): Promise<{ signedOut: boolean }>;
  /** The app's prompt for another server's address; the web view then shows that server. */
  chooseServer(): Promise<void>;
  /** Opens an http(s) address in the phone's browser. */
  openExternal(url: string): Promise<void>;
  /** Whether the page keeps the swipe from the screen's left edge to itself. Until it says so the swipe is the web view's:
   * one step back in its history. On a phone held sideways, whose page ends clear of the notch, the swipe starts beside
   * the page, which gets no touches there: one that it keeps comes as `edge` events. Since bridge version 3; an app before
   * it does nothing at such a swipe. */
  keepEdge?(keep: boolean): Promise<void>;
  /** As `keepEdge`, and the app keeps the web view's own swipe away also where it starts in the page, which follows it by its
   * touches. With `keepEdge` alone the page has to do that itself. Since bridge version 4. */
  keepWholeEdge?(keep: boolean): Promise<void>;
  /** Subscribes to events; returns the unsubscribe function. */
  on(listener: (event: PhoneEvent) => void): () => void;
}

declare global {
  interface Window {
    ottiPhone?: OttiPhoneBridge;
  }
}

/** The iPhone app's bridge, or null in a browser. Read once: the app exposes it before the page's scripts run, and it
 * never comes or goes while the page lives. */
export const phone: OttiPhoneBridge | null = typeof window !== "undefined" && window.ottiPhone && typeof window.ottiPhone === "object" ? window.ottiPhone : null;

/** Whether the web app runs inside the iPhone app. */
export const inPhoneApp = phone !== null;

/** Whether the app keeps the web view's own swipe away from the page's (`keepWholeEdge`). */
export const appKeepsWholeEdge = phone?.keepWholeEdge !== undefined;

/** A bridge call's failure in words. */
export function phoneErrorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
