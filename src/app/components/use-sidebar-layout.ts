import { useSyncExternalStore } from "react";

/** Phones get the full-screen sidebar; everything wider the column or the rail. */
export type SidebarLayout = "phone" | "desktop";

/** Below the `md` breakpoint the sidebar covers the screen. */
const PHONE_QUERY = "(max-width: 767px)";

/** One query for the page: every reader shares it, so a render reads a flag instead of asking `matchMedia` anew. */
let phoneQuery: MediaQueryList | null = null;
function query(): MediaQueryList {
  phoneQuery ??= window.matchMedia(PHONE_QUERY);
  return phoneQuery;
}

function subscribe(onChange: () => void) {
  const list = query();
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

/** The current layout, for an event's handler; what renders with it uses `useSidebarLayout`. */
export const sidebarLayout = (): SidebarLayout => (query().matches ? "phone" : "desktop");

/** Which sidebar the app renders: one copy, for the current layout. */
export function useSidebarLayout(): SidebarLayout {
  return useSyncExternalStore(subscribe, sidebarLayout, () => "desktop");
}
