/**
 * What only a browser session may do (sign-in sessions, deleting the account, connecting some
 * services, approving an app's access…). Inside the desktop app the page has no browser session:
 * the server refuses such a request with 403 `browser_session_required`, and the web app offers to
 * open the page in the system browser, where the person's browser session is.
 */
import { toast } from "@/components/ui/toast";
import { desktop, desktopErrorText } from "./bridge";
import { refreshDesktopAccount } from "./state";

/** Opens `path` (the page on screen by default) of this server's web app in the system browser. */
export async function openInBrowser(path = `${window.location.pathname}${window.location.search}`): Promise<void> {
  if (!desktop) return;
  try {
    await desktop.openWeb(path);
  } catch (error) {
    toast.error("Couldn't open the browser", desktopErrorText(error));
  }
}

/** The page (path) the notice was last shown on: it is shown once per page, however many of its requests are refused. */
let noticedOn: string | null = null;

/** A refused API answer: says so, once per page shown, when it is a browser session's. `response` is a clone the
 * caller doesn't read. */
export async function noticeBrowserOnly(response: Response): Promise<void> {
  if (!desktop || response.status !== 403) return;
  let body: { code?: unknown; error?: unknown } | null = null;
  try {
    body = (await response.json()) as { code?: unknown; error?: unknown };
  } catch {
    return;
  }
  if (body?.code !== "browser_session_required") return;
  const page = window.location.pathname;
  if (noticedOn === page) return;
  noticedOn = page;
  toast("This is done in the browser", {
    tone: "info",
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
