/** Asks the sidebar's list, from anywhere, to open groups and to bring a row into view: a folder just created, which may be
 * inside others. */
import { useEffect } from "react";
import type { SidebarFolder } from "../../../shared/sidebar-folders";
import { useStableCallback } from "./list-stability";

const REVEAL_EVENT = "r5d:list-reveal";
/** `groups` are opened; `rowKey` is scrolled to once the list has it. `made`: a new folder with nothing in it yet, which the
 * list says was made where it has no row for it. */
export type ListReveal = { groups: readonly string[]; rowKey: string; made?: SidebarFolder };

export const revealInList = (reveal: ListReveal) => void window.dispatchEvent(new CustomEvent<ListReveal>(REVEAL_EVENT, { detail: reveal }));

/** Gives the focus to a row, if the list shows it. */
export const focusInList = (rowKey: string) => document.querySelector<HTMLElement>(`[data-list-surface] [data-row-key="${CSS.escape(rowKey)}"]`)?.focus({ preventScroll: true });

export function useListReveal(onReveal: (reveal: ListReveal) => void) {
  const reveal = useStableCallback(onReveal);
  useEffect(() => {
    const listen = (event: Event) => reveal((event as CustomEvent<ListReveal>).detail);
    window.addEventListener(REVEAL_EVENT, listen);
    return () => window.removeEventListener(REVEAL_EVENT, listen);
  }, [reveal]);
}
