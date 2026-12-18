/**
 * ⌘K (Ctrl+K elsewhere) opens Search from anywhere in the app, and on the search page puts the focus in its box with
 * the search selected. From a field or the composer too, as search
 * shortcuts do; not from a terminal or the code editor, whose keys they are, nor from a dialog over the page. On a Mac
 * only ⌘K: Control+K deletes to the end of the line in its text fields.
 */
import { useEffect } from "react";
import { useNavigate } from "@richie-router/react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { isApplePlatform, isOutsideChatTarget, type PageShortcut } from "@/app/chat/chat-sidebar/shortcuts";

/** Asks the search page to put the focus in its box. */
export const FOCUS_SEARCH_EVENT = "r5d:focus-search";

/** ⌘K / Ctrl+K: Search. */
export function searchShortcut(): PageShortcut {
  const apple = isApplePlatform();
  return {
    label: apple ? "⌘K" : "Ctrl+K",
    aria: apple ? "Meta+K" : "Control+K",
    matches: (event) =>
      event.key.toLowerCase() === "k" && !event.shiftKey && !event.altKey && (apple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey),
  };
}

/** Listens for ⌘K while `enabled` (a signed-in page). */
export function useSearchShortcut(enabled: boolean) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!enabled) return;
    const shortcut = searchShortcut();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || !shortcut.matches(event) || isOutsideChatTarget(event.target)) return;
      event.preventDefault();
      if (window.location.pathname === APP_ROUTE_PATHS.search) window.dispatchEvent(new Event(FOCUS_SEARCH_EVENT));
      else void navigate({ to: APP_ROUTE_PATHS.search });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, navigate]);
}
