/**
 * Which to-dos were on screen in this browser, over a chat's message box or in its sidebar: a chat that opens with others opens a
 * sidebar that its reader keeps folded (chat-side-panel.tsx). One that is snoozed is new again once it is back.
 */
const KEY = "r5d:chat-sidebar-seen-todos";
/** How many are kept, the latest. */
const KEPT = 500;
/** How long they are on screen until they are seen. */
export const SEEN_AFTER_MS = 1_000;

function read(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(stored) ? stored : [];
  } catch {
    // Storage refused (a private window), or nothing that this app wrote.
    return [];
  }
}
function write(ids: readonly string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids.slice(-KEPT)));
  } catch {
    // Storage refused: they stay new.
  }
}

/** Whether one of these was on no screen yet. */
export function someUnseen(ids: readonly string[]): boolean {
  const seen = new Set(read());
  return ids.some((id) => !seen.has(id));
}
export const markSeen = (ids: readonly string[]) => write([...read().filter((id) => !ids.includes(id)), ...ids]);
export const markUnseen = (id: string) => write(read().filter((other) => other !== id));
