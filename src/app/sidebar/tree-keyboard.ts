/**
 * The keyboard of a list of rows: the list is one stop in the tab order, a tree. Up and
 * Down move through its rows, Home and End to its ends; Right moves into an open row, Left to the row above it.
 * A row opens itself on Right while it is closed and closes on Left while it is open (a project, a session's
 * sub-agents), Enter opens it and the menu key opens its menu: those keys are the row's own (SessionRow,
 * ProjectRow, QuietRow), handled before they reach the list.
 *
 * The rows are the elements with `data-list-row` inside the element that gets `onKeyDown`, in document order. A
 * row names itself with `data-row-key` and the row above it with `data-parent-key`, and says whether it is open
 * with `aria-expanded`. In select mode the keys also work from a row's checkbox, where the focus goes.
 *
 * `tabStopKey` is the row that takes the tab stop: the one the keyboard was last on while it is listed, else
 * `preferred` (the open session's), else the first. A page that lists sessions in the sidebar's rows gives
 * `tabStopKey` and `onRowFocus` to them (`SessionRowsProvider`) and puts `onKeyDown` on their container.
 */
import { useCallback, useState, type KeyboardEvent } from "react";
import { scrollIntoScroller } from "@/lib/scroll";

export function useRowsKeyboard(keys: readonly string[], preferred?: string | null) {
  const [focused, setFocused] = useState<string | null>(null);
  const tabStopKey = focused !== null && keys.includes(focused) ? focused : preferred && keys.includes(preferred) ? preferred : (keys[0] ?? null);
  const onKeyDown = useCallback((event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target as HTMLElement;
    const row = target.closest<HTMLElement>("[data-list-row]");
    // The row itself, or its checkbox in select mode: never a field, a menu or another button inside it.
    if (!row || !event.currentTarget.contains(row) || (target !== row && !target.matches("[role=checkbox], input[type=checkbox]"))) return;
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-list-row]")];
    const index = rows.indexOf(row);
    let next: HTMLElement | undefined;
    switch (event.key) {
      case "ArrowDown":
        next = rows[index + 1];
        break;
      case "ArrowUp":
        next = rows[index - 1];
        break;
      case "Home":
        next = rows[0];
        break;
      case "End":
        next = rows.at(-1);
        break;
      case "ArrowRight":
        if (row.getAttribute("aria-expanded") === "true" && rows[index + 1]?.dataset.parentKey === row.dataset.rowKey) next = rows[index + 1];
        break;
      case "ArrowLeft": {
        const parent = row.dataset.parentKey;
        if (parent) next = rows.find((candidate) => candidate.dataset.rowKey === parent);
        break;
      }
      default:
        return;
    }
    event.preventDefault();
    if (!next) return;
    next.focus();
    scrollIntoScroller(next, "nearest");
  }, []);
  return { tabStopKey, onRowFocus: setFocused, onKeyDown };
}

/** A row's own Right and Left: open it while closed, close it while open. Returns whether it did. */
export function openCloseKeys(event: KeyboardEvent<HTMLElement>, open: boolean, toggle: () => void): boolean {
  if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  if ((event.key === "ArrowRight" && !open) || (event.key === "ArrowLeft" && open)) {
    event.preventDefault();
    toggle();
    return true;
  }
  return false;
}
