/**
 * Tab links: an r5d address that names one r5d-browser tab,
 * `https://<r5d origin>/browser/tabs/<tabId>`. In a chat, a click offers to
 * bring the tab to the front or to take it over remotely; opened anywhere
 * else, the address is a page with both for the signed-in owner. The link
 * names only the tab: tab IDs are random UUIDs, and the server finds which
 * browser has it.
 */
export const BROWSER_TAB_LINK_PATH = "/browser/tabs/";

/** What the app calls the computer a browser runs on, by its client's
 * `platform`: "Mac" (macOS), "PC" (Windows), else "computer", also when
 * the platform is unknown. */
export function browserComputer(platform: string | null | undefined): "Mac" | "PC" | "computer" {
  return platform === "darwin" ? "Mac" : platform === "win32" ? "PC" : "computer";
}

const TAB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether a value has a tab ID's shape: a random UUID, as otti-browser
 * gives every tab. Tool calls and results are untrusted display data, so the
 * chat links only what has it. */
export function isBrowserTabId(value: unknown): value is string {
  return typeof value === "string" && TAB_ID.test(value);
}

/** The address of a tab's link on this r5d origin. */
export function browserTabLinkUrl(origin: string, tabId: string): string {
  return `${origin}${BROWSER_TAB_LINK_PATH}${tabId}`;
}

/** The page that takes the tab over remotely:
 * its live picture, clicked and typed in from any device. `from` is where
 * Back goes after Done, when the page's window cannot close itself. */
export function browserTakeoverPath(tabId: string, from?: string): string {
  return `${BROWSER_TAB_LINK_PATH}${encodeURIComponent(tabId)}/takeover${from ? `?from=${encodeURIComponent(from)}` : ""}`;
}

/** A takeover page fills its window: the app shows it without its navigation. */
export function isBrowserTakeoverPath(pathname: string): boolean {
  return /^\/browser\/tabs\/[^/]+\/takeover\/?$/.test(pathname);
}

/** The tab a link names: an address on `origin`, written in full or from its
 * root, whose path is exactly /browser/tabs/<tabId>. Null for anything else,
 * including another origin's tab link. */
export function browserTabLinkId(href: string, origin: string): string | null {
  if (!href.startsWith(BROWSER_TAB_LINK_PATH) && !href.startsWith(`${origin}${BROWSER_TAB_LINK_PATH}`)) return null;
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  const tabId = /^\/browser\/tabs\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  return isBrowserTabId(tabId) ? tabId : null;
}
