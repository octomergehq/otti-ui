/** React's side of the app's history (app-history.ts): its marks, and what Back closes on a phone. */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { appHasSidebar, appKeepsWholeEdge, inPhoneApp, isAppSidebar } from "@/app/phone/bridge";
import { appSidebarCovers, canStepForward, entryMark, hasAppHistory, openLayer, pageCovered, sidebarShown, subscribeEntry, type EntryMark } from "./app-history";

const FIRST_ENTRY: EntryMark = { step: 0 };

/** The mark of the entry shown. */
export function useEntryMark(): EntryMark {
  return useSyncExternalStore(subscribeEntry, entryMark, () => FIRST_ENTRY);
}

/** Whether there is a page of the app to go back to, and one to go forward to again: for the desktop app's buttons. */
export function useSteps(): { back: boolean; forward: boolean } {
  const back = useEntryMark().step > 0;
  const forward = useSyncExternalStore(subscribeEntry, canStepForward, () => false);
  return { back, forward };
}

/** Whether the phone's sidebar is the screen, or on its way there. On a wide window the sidebar is a column, and this
 * says nothing of it. */
export function useSidebarScreen(): boolean {
  return useSyncExternalStore(subscribeEntry, sidebarShown, () => false);
}

/** Whether the iPhone app's own sidebar covers the page (phone/sidebar-view.ts). */
export function useAppSidebarCovers(): boolean {
  return useSyncExternalStore(subscribeEntry, appSidebarCovers, () => false);
}

/** In that sidebar: whether a dialog or a sheet is open over it. */
export function usePageCovered(): boolean {
  return useSyncExternalStore(subscribeEntry, pageCovered, () => false);
}

/**
 * Whether the page itself pulls the phone's sidebar in, with the finger that swipes from the screen's left edge
 * (sidebar/sidebar-edge.tsx): where the sidebar is what Back leads to, and the browser's own gesture stays out of it. From
 * any other page that gesture goes one step back.
 *
 * Both would follow the finger, the page's sidebar over a page that slides away: Safari's gesture also starts where the page
 * keeps the finger's moves. So in a browser the page pulls only while nothing at all lies beneath it, on the first page. The
 * iPhone app keeps the web view's gesture away, on the first page and on those opened from the sidebar; an older app does
 * that only for the first page. A newer one has a sidebar of its own, and the page pulls nothing.
 */
export function usePullsSidebar(): boolean {
  const phone = useSidebarLayout() === "phone";
  const { step, alone, fromSidebar } = useEntryMark();
  if (!phone || appHasSidebar || isAppSidebar) return false;
  return step === 0 ? alone === true || inPhoneApp : fromSidebar === true && appKeepsWholeEdge;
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
