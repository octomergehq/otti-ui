/** React's side of the app's history (app-history.ts): its marks, and what Back closes on a phone. */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { entryMark, hasAppHistory, openLayer, sidebarShown, subscribeEntry, type EntryMark } from "./app-history";

const FIRST_ENTRY: EntryMark = { step: 0 };

/** The mark of the entry shown. */
export function useEntryMark(): EntryMark {
  return useSyncExternalStore(subscribeEntry, entryMark, () => FIRST_ENTRY);
}

/** Whether the phone's sidebar is the screen, or on its way there. On a wide window the sidebar is a column, and this
 * says nothing of it. */
export function useSidebarScreen(): boolean {
  return useSyncExternalStore(subscribeEntry, sidebarShown, () => false);
}

/** Whether Back leads to `href` on a phone, where every page has the way back at its top: a page's own link up to it would
 * be a second one. */
export function useBackLeadsTo(href: string): boolean {
  const phone = useSidebarLayout() === "phone";
  const { from } = useEntryMark();
  return phone && from === href;
}

/**
 * While `open`, Back closes what lies over the page on a phone (a dialog, a sheet, a view within a view), or a form that
 * opened in it, with `close`, and the page stays: the browser's Back button and its gesture otherwise take the page away
 * under it. A `close` that does nothing, while a save is under way, leaves it open. Wide windows keep what they do.
 * `covers`: it covers the page, so a link followed in it closes it too (`uncoverPage`).
 */
export function useBackCloses(open: boolean, close: () => void, { covers = false }: { covers?: boolean } = {}) {
  const phone = useSidebarLayout() === "phone";
  const latest = useRef(close);
  latest.current = close;
  const active = open && phone;
  useEffect(() => {
    if (!active || !hasAppHistory()) return;
    // Open until it closes, or leaves the page with what showed it.
    let isOpen = true;
    const closed = openLayer({ close: () => latest.current(), isOpen: () => isOpen, covers });
    return () => {
      isOpen = false;
      closed();
    };
  }, [active, covers]);
}

/**
 * Whether a dialog, a sheet or a confirmation is open, controlled or not, as Radix's roots take it, with Back closing it
 * on a phone (`useBackCloses`). The shared components (src/components/ui) read it, so everything made of them has it.
 */
export function useOverlayOpen({ open: controlled, defaultOpen = false, onOpenChange }: { open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void }) {
  const [own, setOwn] = useState(defaultOpen);
  const open = controlled ?? own;
  const change = useCallback(
    (next: boolean) => {
      if (controlled === undefined) setOwn(next);
      onOpenChange?.(next);
    },
    [controlled, onOpenChange],
  );
  useBackCloses(open, () => change(false), { covers: true });
  return { open, onOpenChange: change };
}
