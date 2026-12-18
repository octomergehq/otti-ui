/**
 * The session table's state (shared/session-table.ts): which sessions it shows, whose, its filter's chips and how
 * they combine, its order, its view (Table, Tree, Timeline), the groups opened and the timeline's range, remembered on
 * the device for each page (`r5d:session-table:<project>`, or `:all` for All sessions). The search is not remembered:
 * it is what is typed now. A remembered `kind: "main"` (the switch's Main before the tree) reads as All.
 *
 * A chip is a condition being made until it has what it needs (a value, a period): it shows, and the filter leaves it
 * out until then (`tableFilter`). A chip that names sessions (Sub-agent of, Session and sub-agents) remembers their
 * names; the server answers their current ones (`named`).
 *
 * The groups opened (`open`) are their sessions' IDs, the latest opened last, at most SESSION_TABLE_OPEN_MAX: a
 * search or a filter opens the groups with matches by itself without touching them, and they come back when it is
 * cleared.
 *
 * A link (table-link.ts) sets the state as it says when the page opens with one (`useTableState`) or later
 * (`withTableLink`), and is remembered like any change.
 */
import { useCallback, useState } from "react";
import {
  formatSessionTableFilter,
  SESSION_TABLE_FIRST_DIRECTION,
  SESSION_TABLE_OPEN_MAX,
  SESSION_TABLE_SORTS,
  SESSION_TABLE_VIEWS,
  SESSION_TIMELINE_RANGES,
  sessionTableConditionSchema,
  type SessionTableCondition,
  type SessionTableDirection,
  type SessionTableField,
  type SessionTableFilter,
  type SessionTableJoin,
  type SessionTableKind,
  type SessionTablePeriod,
  type SessionTableSort,
  type SessionTableStatus,
  type SessionTableView,
  type SessionTimelineRange,
} from "../../../shared/session-table";
import type { TableLink } from "./table-link";

/** A chip: a condition, possibly still without its values or period. */
export type ChipCondition =
  | { id: string; field: "status"; not?: boolean; values: SessionTableStatus[] }
  | { id: string; field: "unseen" | "draft" | "archived"; not?: boolean }
  | { id: string; field: "tag" | "project" | "branch" | "parent" | "family"; not?: boolean; values: string[] }
  | { id: string; field: "active" | "created"; not?: boolean; within: SessionTablePeriod | null };

export type TableState = {
  /** All (the tree) or Sub-agents (the flat list): the Table view's switch. */
  kind: SessionTableKind;
  /** `all`, `mine`, or `team:<slug>`, as the sidebar's Whose. */
  whose: string;
  join: SessionTableJoin;
  chips: ChipCondition[];
  sort: SessionTableSort;
  direction: SessionTableDirection;
  /** The names of the sessions chips name (Sub-agent of, Session and sub-agents), by ID. */
  names: Record<string, string>;
  /** The desktop's view; a phone always shows the tree and leaves this as it is. */
  view: SessionTableView;
  /** The groups opened, by their session's ID, the latest last. */
  open: string[];
  /** The timeline's range. */
  range: SessionTimelineRange;
};

export const INITIAL_TABLE_STATE: TableState = { kind: "all", whose: "all", join: "and", chips: [], sort: "activity", direction: "desc", names: {}, view: "table", open: [], range: "2d" };

/** `open` with `ids` opened (the latest last, at most SESSION_TABLE_OPEN_MAX) or closed. */
export function withGroups(open: readonly string[], ids: Iterable<string>, opened: boolean): string[] {
  const changed = new Set(ids);
  const kept = open.filter((id) => !changed.has(id));
  return (opened ? [...kept, ...changed] : kept).slice(-SESSION_TABLE_OPEN_MAX);
}

let chipCount = 0;
/** A chip's own key, for the page's lifetime. */
export const newChipId = () => `chip-${Date.now().toString(36)}-${(chipCount++).toString(36)}`;

/** A chip's condition as the server reads it, or null while it lacks what it needs. */
export function chipCondition(chip: ChipCondition): SessionTableCondition | null {
  const { id: _id, ...condition } = chip;
  const parsed = sessionTableConditionSchema.safeParse(condition);
  return parsed.success ? parsed.data : null;
}

/** The filter of the complete chips; null when none is. */
export function tableFilter(state: Pick<TableState, "join" | "chips">): SessionTableFilter | null {
  const conditions = state.chips.flatMap((chip) => {
    const condition = chipCondition(chip);
    return condition ? [condition] : [];
  });
  return conditions.length ? { join: state.join, conditions } : null;
}

export const tableFilterText = (state: Pick<TableState, "join" | "chips">) => formatSessionTableFilter(tableFilter(state));

/** A new chip of a field, before its values are chosen (Unseen and Draft need none). */
export function emptyChip(field: SessionTableField): ChipCondition {
  const id = newChipId();
  switch (field) {
    case "status":
      return { id, field, values: [] };
    case "unseen":
    case "draft":
    case "archived":
      return { id, field };
    case "tag":
    case "project":
    case "branch":
    case "parent":
    case "family":
      return { id, field, values: [] };
    case "active":
    case "created":
      return { id, field, within: null };
  }
}

const storageKey = (page: string) => `r5d:session-table:${page}`;

function readState(page: string): TableState {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey(page)) ?? "null") as Partial<Record<keyof TableState, unknown>> | null;
    if (!stored || typeof stored !== "object") return INITIAL_TABLE_STATE;
    const sort = SESSION_TABLE_SORTS.includes(stored.sort as SessionTableSort) ? (stored.sort as SessionTableSort) : INITIAL_TABLE_STATE.sort;
    // Only complete chips were remembered; one that no longer reads (another version's) is left out.
    const chips = (Array.isArray(stored.chips) ? stored.chips : []).flatMap((value): ChipCondition[] => {
      const parsed = sessionTableConditionSchema.safeParse(value);
      return parsed.success ? [{ ...parsed.data, id: newChipId() } as ChipCondition] : [];
    });
    const names = stored.names && typeof stored.names === "object" ? Object.fromEntries(Object.entries(stored.names).filter((entry): entry is [string, string] => typeof entry[1] === "string")) : {};
    const open = Array.isArray(stored.open) ? stored.open.filter((id): id is string => typeof id === "string" && id.length > 0).slice(-SESSION_TABLE_OPEN_MAX) : [];
    return {
      // Main, the switch's choice before the tree, reads as All.
      kind: stored.kind === "sub" ? "sub" : "all",
      whose: typeof stored.whose === "string" && (stored.whose === "all" || stored.whose === "mine" || stored.whose.startsWith("team:")) ? stored.whose : "all",
      join: stored.join === "or" ? "or" : "and",
      chips,
      sort,
      direction: stored.direction === "asc" || stored.direction === "desc" ? stored.direction : SESSION_TABLE_FIRST_DIRECTION[sort],
      names,
      view: SESSION_TABLE_VIEWS.includes(stored.view as SessionTableView) ? (stored.view as SessionTableView) : INITIAL_TABLE_STATE.view,
      open,
      range: SESSION_TIMELINE_RANGES.includes(stored.range as SessionTimelineRange) ? (stored.range as SessionTimelineRange) : INITIAL_TABLE_STATE.range,
    };
  } catch {
    return INITIAL_TABLE_STATE;
  }
}

function writeState(page: string, state: TableState) {
  try {
    const chips = state.chips.flatMap((chip) => {
      const condition = chipCondition(chip);
      return condition ? [condition] : [];
    });
    // Only the names its chips still need.
    const named = new Set(chips.flatMap((condition) => (condition.field === "parent" || condition.field === "family" ? condition.values : [])));
    const names = Object.fromEntries(Object.entries(state.names).filter(([id]) => named.has(id)));
    localStorage.setItem(storageKey(page), JSON.stringify({ ...state, chips, names }));
  } catch {
    /* Storage may be unavailable. */
  }
}

/**
 * The state with a link applied (table-link.ts): its filter's chips, which sessions and whose, and its order and view
 * where it names them. The groups opened and the timeline's range stay the device's.
 */
export function withTableLink(state: TableState, link: TableLink): TableState {
  const sort = link.sort ?? state.sort;
  return {
    ...state,
    kind: link.kind,
    whose: link.whose,
    join: link.filter?.join ?? "and",
    chips: (link.filter?.conditions ?? []).map((condition) => ({ ...condition, id: newChipId() }) as ChipCondition),
    sort,
    direction: link.direction ?? (link.sort ? SESSION_TABLE_FIRST_DIRECTION[sort] : state.direction),
    view: link.view ?? state.view,
  };
}

/** The table's state for a page (`page`: a project's ID, or `all`), remembered on the device; the page opens with
 * `link` applied where its address has one. */
export function useTableState(page: string, link: TableLink | null = null) {
  const [state, setState] = useState<TableState>(() => {
    const remembered = readState(page);
    if (!link) return remembered;
    const linked = withTableLink(remembered, link);
    writeState(page, linked);
    return linked;
  });
  const update = useCallback(
    (change: Partial<TableState> | ((state: TableState) => Partial<TableState>)) => {
      setState((current) => {
        const next = { ...current, ...(typeof change === "function" ? change(current) : change) };
        writeState(page, next);
        return next;
      });
    },
    [page],
  );
  return [state, update] as const;
}
