/**
 * What only a browser session may do (sign-in sessions, deleting the account, connecting some
 * services, approving an app's access…). Inside the desktop app the page has no browser session:
 * the server refuses such a request with 403 `browser_session_required`, and the web app offers to
 * open the page in the system browser, where the person's browser session is. Other sites open there
 * too, while the page stays.
 */
import { toast } from "@/components/ui/toast";
import { desktop, desktopErrorText } from "./bridge";
import { refreshDesktopAccount } from "./state";

/** How long the person may be at something in the browser, such as a sign-in or a checkout, after it opened there. */
const AT_IT_MS = 15 * 60_000;
let openedAt = 0;
const returns = new Set<() => void>();
if (desktop)
  window.addEventListener("focus", () => {
    if (Date.now() - openedAt < AT_IT_MS) for (const listener of returns) listener();
  });

/** Calls `listener` whenever the person is back in this window and may have changed what the page shows in the browser,
 * where something was opened from here a while ago. Returns the function that ends it. */
export function onBackFromBrowser(listener: () => void): () => void {
  returns.add(listener);
  return () => void returns.delete(listener);
}

/** Whether the app opened it in the browser; if it didn't, a notice says why. */
async function opened(opening: Promise<void>): Promise<boolean> {
  try {
    await opening;
  } catch (error) {
    toast.error("Couldn't open the browser", desktopErrorText(error));
    return false;
  }
  openedAt = Date.now();
  return true;
}

/** Opens `path` (the page on screen by default) of this server's web app in the system browser. Answers whether it opened. */
export async function openInBrowser(path = `${window.location.pathname}${window.location.search}`): Promise<boolean> {
  return desktop ? opened(desktop.openWeb(path)) : false;
}

/** Leaves for another site that leads back here, such as a checkout. Answers whether this page is leaving, so that what
 * started it waits until it is gone. Inside the desktop app the site opens in the browser, and the page stays. */
export async function leaveFor(url: string): Promise<boolean> {
  if (desktop) {
    await opened(desktop.openExternal(url));
    return false;
  }
  window.location.assign(url);
  return true;
}

/** The server's code for what only a browser session may do. */
const BROWSER_SESSION_REQUIRED = "browser_session_required";

/** Whether `code` is a refusal that the app's notice says, with a way to the browser (`noticeBrowserOnly`): the page then
 * says nothing more. */
export const isBrowserOnlyRefusal = (code: string | null | undefined): boolean => desktop !== null && code === BROWSER_SESSION_REQUIRED;

/** A refused API answer: says so, with a way to the browser, when it is a browser session's. One notice shows at a time.
 * `response` is a clone the caller doesn't read. */
export async function noticeBrowserOnly(response: Response): Promise<void> {
  if (!desktop || response.status !== 403) return;
  let body: { code?: unknown; error?: unknown } | null = null;
  try {
    body = (await response.json()) as { code?: unknown; error?: unknown };
  } catch {
    return;
  }
  if (body?.code !== BROWSER_SESSION_REQUIRED) return;
  toast("This is done in the browser", {
    tone: "info",
    topic: "browser-only",
    description: typeof body.error === "string" && body.error ? body.error : "Your browser session is needed for this. Open the page in your browser to do it there.",
    actions: [{ label: "Open in browser", primary: true, onClick: () => void openInBrowser() }],
  });
}

let unauthorizedTimer: number | null = null;

/** A 401 inside the desktop app: the app checks its sign-in again by itself (it saw the answer too); this reads what
 * it found a moment later. Never a web sign-out or a page load. */
export function desktopUnauthorized(): void {
  if (!desktop || unauthorizedTimer !== null) return;
  unauthorizedTimer = window.setTimeout(() => {
    unauthorizedTimer = null;
    void refreshDesktopAccount();
  }, 3_000);
}
