export type SidebarPinnedItem = { type: "project"; id: string } | { type: "session"; id: string; projectId: string };

/** Apply one pin state to the entire selection without duplicating existing pins. */
export function setSidebarSessionPins(
  items: readonly SidebarPinnedItem[],
  sessions: readonly { sessionId: string; projectId: string }[],
  pinned: boolean,
): SidebarPinnedItem[] {
  const ids = new Set(sessions.map((session) => session.sessionId));
  if (!pinned) return items.filter((item) => item.type !== "session" || !ids.has(item.id));
  const existingIds = new Set(items.filter((item) => item.type === "session").map((item) => item.id));
  const next = [...items];
  for (const session of sessions) {
    if (existingIds.has(session.sessionId)) continue;
    existingIds.add(session.sessionId);
    next.push({ type: "session", id: session.sessionId, projectId: session.projectId });
  }
  return next;
}

/** Adds the item to the pin list, or removes it when already pinned. */
export function togglePinnedItem(items: readonly SidebarPinnedItem[], item: SidebarPinnedItem): SidebarPinnedItem[] {
  const isPinned = items.some((existing) => existing.type === item.type && existing.id === item.id);
  if (isPinned) {
    return items.filter((existing) => !(existing.type === item.type && existing.id === item.id));
  }
  return [...items, item];
}
