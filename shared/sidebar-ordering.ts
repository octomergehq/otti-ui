export type SidebarManualPosition = { id: string; index: number };
export type SidebarManualPositions = Record<string, SidebarManualPosition[]>;

// First valid entry wins for duplicate IDs or slots. Never mutate persisted data.
function validPositions(positions: readonly SidebarManualPosition[] | null | undefined, ids: ReadonlySet<string>): SidebarManualPosition[] {
  const seenIds = new Set<string>();
  const seenSlots = new Set<number>();
  return (positions ?? [])
    .filter((entry) => {
      if (
        !entry ||
        typeof entry.id !== "string" ||
        !ids.has(entry.id) ||
        !Number.isSafeInteger(entry.index) ||
        entry.index < 0 ||
        seenIds.has(entry.id) ||
        seenSlots.has(entry.index)
      )
        return false;
      seenIds.add(entry.id);
      seenSlots.add(entry.index);
      return true;
    })
    .map(({ id, index }) => ({ id, index }));
}

function activityTime(value: string | number | null | undefined): number {
  const time = typeof value === "number" ? value : typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : -Infinity;
}

export function sortSidebarItems<T>(
  items: readonly T[],
  positions: readonly SidebarManualPosition[] | null | undefined,
  getId: (item: T) => string,
  getActivity: (item: T) => string | number | null | undefined,
): T[] {
  const entries = items.map((item, index) => ({ item, id: getId(item), time: activityTime(getActivity(item)), index }));
  const anchors = validPositions(positions, new Set(entries.map((entry) => entry.id))).sort((a, b) => a.index - b.index);
  const anchored = new Map(anchors.map((anchor) => [anchor.id, entries.find((entry) => entry.id === anchor.id)!]));
  const result = entries
    .filter((entry) => anchored.get(entry.id) !== entry)
    .sort((a, b) => {
      if (a.time !== b.time) return a.time > b.time ? -1 : 1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : a.index - b.index;
    });
  // Ascending insertion preserves distinct saved slots, including adjacent anchors.
  for (const anchor of anchors) result.splice(Math.min(anchor.index, result.length), 0, anchored.get(anchor.id)!);
  return result.map((entry) => entry.item);
}

export function updateSidebarManualPositions(
  positions: readonly SidebarManualPosition[] | undefined,
  beforeIds: readonly string[],
  afterIds: readonly string[],
  movedId: string,
): SidebarManualPosition[] {
  const anchors = validPositions(positions, new Set(afterIds));
  const before = beforeIds.indexOf(movedId);
  const after = afterIds.indexOf(movedId);
  const beforeRest = beforeIds.filter((id) => id !== movedId);
  const afterRest = afterIds.filter((id) => id !== movedId);
  // Reject stale/ambiguous inputs rather than freezing unrelated automatic items.
  if (
    before < 0 ||
    after < 0 ||
    before === after ||
    new Set(beforeIds).size !== beforeIds.length ||
    new Set(afterIds).size !== afterIds.length ||
    beforeRest.length !== afterRest.length ||
    beforeRest.some((id, index) => id !== afterRest[index])
  )
    return anchors;
  const result = anchors
    .filter((anchor) => anchor.id !== movedId)
    .map((anchor) => {
      const oldIndex = beforeIds.indexOf(anchor.id);
      const newIndex = afterIds.indexOf(anchor.id);
      return { id: anchor.id, index: oldIndex !== newIndex ? newIndex : anchor.index };
    });
  result.push({ id: movedId, index: after });
  return result.sort((a, b) => a.index - b.index);
}

export function reorderSidebarIds(ids: readonly string[], movedId: string, target: { id: string; position: "before" | "after" }): string[] {
  const result = [...ids];
  const from = ids.indexOf(movedId);
  if (from < 0 || target.id === movedId || !ids.includes(target.id)) return result;
  result.splice(from, 1);
  result.splice(result.indexOf(target.id) + (target.position === "after" ? 1 : 0), 0, movedId);
  return result;
}

export function moveSidebarId(ids: readonly string[], id: string, direction: "up" | "down"): string[] {
  const index = ids.indexOf(id);
  const target = index + (direction === "up" ? -1 : 1);
  if (index < 0 || target < 0 || target >= ids.length) return [...ids];
  return reorderSidebarIds(ids, id, { id: ids[target]!, position: direction === "up" ? "before" : "after" });
}
