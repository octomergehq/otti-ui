/**
 * The list head's state, remembered on the device: the three quick filters, whose sessions the list holds, More's
 * statuses, tags and written filter, and how the list is grouped and sorted. `listFilter` turns it into the filter
 * language (shared/chat-filter.ts) that the server reads: the quick filters any-of, More's statuses any-of, its tags
 * any-of, and the written filter, all of which must match. Whose isn't part of it: the head's counts are of what Whose
 * lets in, whatever the other filters.
 */
import { useCallback, useState } from "react";
import { allOfChatFilters, anyOfChatFilters, formatChatFilter, parseChatFilter, type ChatFilter } from "../../../shared/chat-filter";

export type ListGrouping = "project" | "none" | "branch" | "tag" | "status";
export type ListOrder = "activity" | "created" | "name";
export type QuickFilter = "unseen" | "asking" | "running";
/** More's statuses: the other statuses, and the user's drafts. */
export type MoreStatus = "waiting" | "stopped" | "done" | "draft";

export type HeadState = {
  quick: QuickFilter[];
  /** `all`, `mine`, or `team:<slug>`. */
  whose: string;
  statuses: MoreStatus[];
  tags: string[];
  /** The written filter, as typed; applied while it parses. */
  text: string;
  grouping: ListGrouping;
  order: ListOrder;
};

export const INITIAL_HEAD: HeadState = { quick: [], whose: "all", statuses: [], tags: [], text: "", grouping: "project", order: "activity" };

const STORAGE_KEY = "r5d:list-head";
const QUICK: readonly QuickFilter[] = ["unseen", "asking", "running"];
const STATUSES: readonly MoreStatus[] = ["waiting", "stopped", "done", "draft"];
const GROUPINGS: readonly ListGrouping[] = ["project", "none", "branch", "tag", "status"];
const ORDERS: readonly ListOrder[] = ["activity", "created", "name"];

const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

function readHead(): HeadState {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Record<keyof HeadState, unknown>> | null;
    if (!stored || typeof stored !== "object") return INITIAL_HEAD;
    return {
      quick: strings(stored.quick).filter((item): item is QuickFilter => QUICK.includes(item as QuickFilter)),
      whose: typeof stored.whose === "string" && (stored.whose === "all" || stored.whose === "mine" || stored.whose.startsWith("team:")) ? stored.whose : "all",
      statuses: strings(stored.statuses).filter((item): item is MoreStatus => STATUSES.includes(item as MoreStatus)),
      tags: strings(stored.tags),
      text: typeof stored.text === "string" ? stored.text.slice(0, 300) : "",
      grouping: GROUPINGS.includes(stored.grouping as ListGrouping) ? (stored.grouping as ListGrouping) : "project",
      order: ORDERS.includes(stored.order as ListOrder) ? (stored.order as ListOrder) : "activity",
    };
  } catch {
    return INITIAL_HEAD;
  }
}

/** The head's state, remembered on the device. */
export function useHeadState() {
  const [state, setState] = useState<HeadState>(readHead);
  const update = useCallback((change: Partial<HeadState> | ((state: HeadState) => Partial<HeadState>)) => {
    setState((previous) => {
      const next = { ...previous, ...(typeof change === "function" ? change(previous) : change) };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* Storage may be unavailable. */
      }
      return next;
    });
  }, []);
  return [state, update] as const;
}

const QUICK_TERM: Record<QuickFilter, ChatFilter> = { unseen: { type: "unseen" }, asking: { type: "status", status: "asking" }, running: { type: "status", status: "running" } };
const STATUS_TERM: Record<MoreStatus, ChatFilter> = { waiting: { type: "status", status: "waiting" }, stopped: { type: "status", status: "stopped" }, done: { type: "status", status: "done" }, draft: { type: "draft" } };

/** The written filter as it applies: the last text that parsed (`applied`), with the error of what is typed now. */
export function writtenFilter(text: string): { filter: ChatFilter | null; error: string | null } {
  const parsed = parseChatFilter(text);
  return parsed.ok ? { filter: parsed.filter, error: null } : { filter: null, error: parsed.error };
}

/** The filter the server reads: what the head and More have on, in the language's canonical text. */
export function listFilter(state: Pick<HeadState, "quick" | "statuses" | "tags">, written: ChatFilter | null): ChatFilter | null {
  return allOfChatFilters([
    anyOfChatFilters(state.quick.map((quick) => QUICK_TERM[quick])),
    anyOfChatFilters(state.statuses.map((status) => STATUS_TERM[status])),
    anyOfChatFilters(state.tags.map((name): ChatFilter => ({ type: "tag", name }))),
    written,
  ]);
}

export const listFilterText = (filter: ChatFilter | null) => formatChatFilter(filter);

/** How many of More's filters are on: its chip says it. */
export function moreCount(state: Pick<HeadState, "statuses" | "tags">, written: ChatFilter | null): number {
  return state.statuses.length + state.tags.length + (written ? 1 : 0);
}
