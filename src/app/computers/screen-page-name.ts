/**
 * The name this page has for the server, a random one. A page that connects
 * again under its name gets back the screen its user had taken over, as after
 * a phone showed another app. So does one that was loaded again, by the user
 * or by a phone that needed its memory: while the user has the screen, a page
 * that goes away leaves its name in the tab's storage.
 */
const KEY = "otti.computerScreen.page";

export type PageName = { name: string; /** The user had the screen when the page went away. */ had: boolean };

export function takePageName(computer: string): PageName {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { computer?: unknown; name?: unknown } | null;
    // Used once: a copy of the tab doesn't take the screen from this one.
    sessionStorage.removeItem(KEY);
    if (saved?.computer === computer && typeof saved.name === "string") return { name: saved.name, had: true };
  } catch {
    /* No storage: a page loaded again only watches. */
  }
  return { name: crypto.randomUUID(), had: false };
}

/** Leaves the name while the page is away, and takes it back when it shows again. */
export function leavePageName(computer: string, name: string | null): void {
  try {
    if (name) sessionStorage.setItem(KEY, JSON.stringify({ computer, name }));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* As above. */
  }
}
