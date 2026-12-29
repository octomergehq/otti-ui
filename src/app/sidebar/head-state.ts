/**
 * What the sidebar's list shows and how: the name looked for in the field over it, Needs you, and what View holds
 * (ChatsHead.tsx): how the list is grouped and sorted, whose sessions it holds, their statuses and the written filter; and
 * the one folder it shows, if the user chose to see it alone. The device remembers View's; the field starts empty, Needs you
 * off, and the whole list shows, so that the list a person comes back to holds everything. `listFilter` turns it into the
 * filter language (shared/chat-filter.ts) that the server reads: Needs you, the statuses any-of, and the written filter, all
 * of which must match. The name isn't part of it: its words are looked for as they are (`getSessionList`'s `search`). Nor is
 * Whose: the head's counts are of what Whose lets in, whatever the filters.
 */
import { useSyncExternalStore } from "react";
import { allOfChatFilters, anyOfChatFilters, parseChatFilter, type ChatFilter } from "../../../shared/chat-filter";

/** How the list is laid out: by project, by project and branch, or in sections (shared/sidebar-sections.ts), the inbox's or
 * the user's own. */
export type ListGrouping = "project" | "branch" | "inbox" | "own";
export type ListOrder = "activity" | "created" | "name";
/** The statuses a team page and the session table offer as chips beside their list, with how many sessions each has. */
export type QuickFilter = "unseen" | "asking" | "running";
/** The other statuses, and the user's drafts. */
export type MoreStatus = "waiting" | "stopped" | "done" | "draft";
export type ListStatus = QuickFilter | MoreStatus;

export type HeadState = {
  /** Only the sessions that need the user. Not remembered. */
  needsYou: boolean;
  /** Show only this folder of the user's (its ID). Not remembered either. */
  folder: string | null;
  /** The name looked for, as typed. Nor is this. */
  search: string;
  /** `all`, `mine`, or `team:<slug>`. */
  whose: string;
  statuses: ListStatus[];
  /** The written filter, as typed; applied while it parses. */
  text: string;
  grouping: ListGrouping;
  order: ListOrder;
};

export const INITIAL_HEAD: HeadState = { needsYou: false, folder: null, search: "", whose: "all", statuses: [], text: "", grouping: "project", order: "activity" };
/** What Clear turns off: everything that narrows the list, nothing of how it is grouped and sorted. */
export const NOTHING_NARROWS = { needsYou: false, folder: null, search: "", whose: "all", statuses: [], text: "" } satisfies Partial<HeadState>;

const STORAGE_KEY = "r5d:list-head";
const STATUSES: readonly ListStatus[] = ["unseen", "asking", "running", "waiting", "stopped", "done", "draft"];
const GROUPINGS: readonly ListGrouping[] = ["project", "branch", "inbox", "own"];
const ORDERS: readonly ListOrder[] = ["activity", "created", "name"];

const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

function readHead(): HeadState {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Record<keyof HeadState, unknown>> | null;
    if (!stored || typeof stored !== "object") return INITIAL_HEAD;
    return {
      needsYou: false,
      folder: null,
      search: "",
      whose: typeof stored.whose === "string" && (stored.whose === "all" || stored.whose === "mine" || stored.whose.startsWith("team:")) ? stored.whose : "all",
      statuses: strings(stored.statuses).filter((item): item is ListStatus => STATUSES.includes(item as ListStatus)),
      text: typeof stored.text === "string" ? stored.text.slice(0, 300) : "",
      // Until 2026-12-28 the list could be grouped by status, or not at all: the inbox is both.
      grouping: GROUPINGS.includes(stored.grouping as ListGrouping) ? (stored.grouping as ListGrouping) : stored.grouping === "status" || stored.grouping === "none" ? "inbox" : "project",
      order: ORDERS.includes(stored.order as ListOrder) ? (stored.order as ListOrder) : "activity",
    };
  } catch {
    return INITIAL_HEAD;
  }
}

export type HeadChange = Partial<HeadState> | ((state: HeadState) => Partial<HeadState>);

/** Needs you is of every chat, as its number is, and one folder alone is of that folder: turning on one leaves the other. */
const settled = (next: HeadState, change: Partial<HeadState>): HeadState => (change.needsYou && next.folder !== null ? { ...next, folder: null } : change.folder && next.needsYou ? { ...next, needsYou: false } : next);

let state: HeadState | null = null;
const listeners = new Set<() => void>();
const now = (): HeadState => (state ??= readHead());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Changes how the list shows, View's part of it remembered on the device. */
export function changeHead(change: HeadChange) {
  const previous = now();
  const changed = typeof change === "function" ? change(previous) : change;
  state = settled({ ...previous, ...changed }, changed);
  try {
    const { needsYou: _needsYou, folder: _folder, search: _search, ...remembered } = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(remembered));
  } catch {
    /* Storage may be unavailable. */
  }
  for (const listener of listeners) listener();
}

/** The list's state, one for the tab: the sidebar's, and that of the page where its sections are changed. */
export function useHeadState() {
  return [useSyncExternalStore(subscribe, now, now), changeHead] as const;
}

const STATUS_TERM: Record<ListStatus, ChatFilter> = {
  unseen: { type: "unseen" },
  asking: { type: "status", status: "asking" },
  running: { type: "status", status: "running" },
  waiting: { type: "status", status: "waiting" },
  stopped: { type: "status", status: "stopped" },
  done: { type: "status", status: "done" },
  draft: { type: "draft" },
};

/** Any of the statuses; null for none. */
export const statusFilter = (statuses: readonly ListStatus[]): ChatFilter | null => anyOfChatFilters(statuses.map((status) => STATUS_TERM[status]));

/** The written filter as it applies: the last text that parsed (`applied`), with the error of what is typed now. */
export function writtenFilter(text: string): { filter: ChatFilter | null; error: string | null } {
  const parsed = parseChatFilter(text);
  return parsed.ok ? { filter: parsed.filter, error: null } : { filter: null, error: parsed.error };
}

/** The filter the server reads, in the language's canonical text (`formatChatFilter`). */
export function listFilter(state: Pick<HeadState, "needsYou" | "statuses">, written: ChatFilter | null): ChatFilter | null {
  return allOfChatFilters([state.needsYou ? { type: "needs-you" } : null, statusFilter(state.statuses), written]);
}

/** How many of a head's own filters are on, its statuses and its written filter: what its button says. */
export function filterCount(statuses: readonly ListStatus[], written: ChatFilter | null): number {
  return statuses.length + (written ? 1 : 0);
}
