/**
 * Links to a computer's screen: the address of the page that shows it live,
 * `https://<this app>/computers/<name>`, where its owner watches it and takes
 * it over (src/app/computers). Agents write it for the user in their messages,
 * and a worker's row leads there. The name is the computer's: a macOS VM's is
 * its worker's label.
 */
export const COMPUTER_SCREEN_PATH = "/computers/";

/** The address of that page. `from` is where it leads back to. */
export function computerScreenPath(name: string, from?: string): string {
  return `${COMPUTER_SCREEN_PATH}${name}${from ? `?from=${encodeURIComponent(from)}` : ""}`;
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/;

/** The computer a link names: an address on `origin`, written in full or from its root. Null for anything else. */
export function computerScreenLinkName(href: string, origin: string): string | null {
  if (!href.startsWith(COMPUTER_SCREEN_PATH) && !href.startsWith(`${origin}${COMPUTER_SCREEN_PATH}`)) return null;
  try {
    const url = new URL(href, origin), name = /^\/computers\/([^/]+)\/?$/.exec(url.pathname)?.[1];
    return url.origin === origin && name && NAME.test(name) ? name : null;
  } catch {
    return null;
  }
}
