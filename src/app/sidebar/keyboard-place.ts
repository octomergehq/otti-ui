/**
 * The keyboard's place in the sidebar's list. A row that leaves its place while the keyboard is on it or in its menu (a
 * chat put in a folder, a folder deleted) leaves the place to the row now there: the list's tab stop goes to it, and the
 * focus with it, scrolled into view, so that the next chat can be put away at once. A menu that is still closing gives the
 * focus to that tab stop too (`RowMenu`).
 *
 * After a chat that was archived or deleted only the tab stop goes on: with the focus, the keys typed next would be the
 * next chat's, whose E archives it. A pointer's choice moves no focus either.
 */
import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { scrollIntoScroller } from "@/lib/scroll";
import { focusTaken } from "./menu";

/** What the keyboard's place needs of a row; `chat`: the session of a chat's row. */
export type PlacedRow = { key: string; parentKey?: string; chat?: string };

/** The row in the place of one that left with what is under it: the next one that is where it was, else the one before. */
function inPlaceOf(key: string, before: readonly PlacedRow[], now: ReadonlyMap<string, PlacedRow>): string | null {
  const at = before.findIndex((row) => row.key === key);
  const stays = (row: PlacedRow) => now.has(row.key) && now.get(row.key)!.parentKey === row.parentKey;
  const left = new Set([key]);
  for (const row of before.slice(at + 1)) {
    if (row.parentKey !== undefined && left.has(row.parentKey)) left.add(row.key);
    else if (stays(row)) return row.key;
  }
  return before.slice(0, at).findLast(stays)?.key ?? null;
}

/**
 * `rows`: the list's rows in order; `view`: what decides them (another filter or grouping is another list); `listed`:
 * whether the list holds a chat still, also where none of its rows shows it; `onPlace` moves the tab stop. Returns the
 * handlers of the element around the rows, which hear what happens in the rows' menus as well, and `onRow`, for a row that
 * got the focus, or whose menu did.
 */
export function useKeyboardPlace({ surface, rows, view, listed, onPlace }: { surface: RefObject<HTMLElement | null>; rows: readonly PlacedRow[]; view: string; listed: (chat: string) => boolean; onPlace: (key: string) => void }) {
  const at = useRef<{ key: string | null; inside: boolean; byKeyboard: boolean }>({ key: null, inside: false, byKeyboard: false });
  const before = useRef({ rows, view });
  useLayoutEffect(() => {
    const last = before.current;
    before.current = { rows, view };
    const { key, inside, byKeyboard } = at.current;
    if (last.rows === rows || last.view !== view || key === null) return;
    const now = new Map(rows.map((row) => [row.key, row]));
    const was = last.rows.find((row) => row.key === key);
    if (!was || (now.has(key) && now.get(key)!.parentKey === was.parentKey)) return;
    const next = inPlaceOf(key, last.rows, now);
    if (next === null) return;
    at.current.key = next;
    onPlace(next);
    if (!inside || !byKeyboard || focusTaken() || (was.chat !== undefined && !listed(was.chat))) return;
    const element = surface.current?.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(next)}"]`);
    if (!element) return;
    element.focus({ preventScroll: true });
    scrollIntoScroller(element, "nearest");
  });
  return useMemo(
    () => ({
      onRow: (key: string) => {
        at.current.key = key;
      },
      // A row that is taken away with the focus says nothing: only the focus's own ways out of the list end `inside`.
      handlers: {
        onFocusCapture: () => {
          at.current.inside = true;
        },
        onBlurCapture: () => {
          at.current.inside = false;
        },
        onKeyDownCapture: () => {
          at.current.byKeyboard = true;
        },
        onPointerDownCapture: () => {
          at.current.byKeyboard = false;
        },
      },
    }),
    [],
  );
}
