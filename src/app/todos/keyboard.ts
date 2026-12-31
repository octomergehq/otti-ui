/**
 * The keyboard in a list of to-dos: a row that goes while the keyboard is in it, as one ticked off or snoozed does, leaves it to the
 * row now in its place.
 */
import { useLayoutEffect, useRef, type FocusEvent, type RefObject } from "react";

/** Its rows of a kind, by what their `data-row` says. */
const rowsOf = (list: HTMLElement | null, kind: string | undefined) => [...(list?.querySelectorAll<HTMLElement>(`[data-row="${kind}"]`) ?? [])];

/** The list's `onFocus`. Its rows have `data-row`, and one is followed by the next of its kind. `entries` changes as they go.
 * `otherwise`: what takes the keyboard where no such row is left. */
export function useKeyboardStays(list: RefObject<HTMLElement | null>, entries: unknown, otherwise?: RefObject<HTMLElement | null>) {
  const keyboardAt = useRef<{ row: HTMLElement; index: number; link: boolean } | null>(null);
  useLayoutEffect(() => {
    const place = keyboardAt.current;
    if (!place || place.row.isConnected) return;
    const take = () => {
      if (document.activeElement !== document.body) return false;
      const rows = rowsOf(list.current, place.row.dataset.row), next = rows[Math.min(place.index, rows.length - 1)];
      (next?.querySelector<HTMLElement>(place.link ? "[data-list-row]" : "button") ?? otherwise?.current)?.focus();
      return true;
    };
    if (take()) return;
    // From a menu the focus is free only once the menu has closed.
    const timer = setTimeout(take, 300);
    return () => clearTimeout(timer);
  }, [entries, list, otherwise]);
  return ({ target }: FocusEvent<HTMLElement>) => {
    // A row's menu is in the page's body, and its focus comes by here too.
    const row = list.current?.contains(target) ? target.closest<HTMLElement>("[data-row]") : undefined;
    if (row !== undefined) keyboardAt.current = row && target.matches(":focus-visible") ? { row, index: rowsOf(list.current, row.dataset.row).indexOf(row), link: target.matches("[data-list-row]") } : null;
  };
}
