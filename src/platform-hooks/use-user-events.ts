import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createQueryRefresher } from "./query-refresher";
import { UserEventsSubscription, type UserEventsConnectionState } from "./user-events-subscription";
import { hintChatSessionChanges } from "../../shared/chat-session-client";

/** Query families whose invalidation means some chat's execution facts changed. */
const SESSION_LIST_QUERIES = new Set(["getRecentChats", "getProjectChats", "getWorkspaceSessions"]);

export type { UserEventsConnectionState } from "./user-events-subscription";
export interface UseUserEventsReturn {
  /** Transport health of the change feed stream. Never a data-freshness claim:
   * while the stream is down, catalog queries fall back to slow refreshes. */
  isConnected: boolean;
  connectionState: UserEventsConnectionState;
  /** Opens a new stream now; its hello reconciles whatever changed meanwhile. */
  reconnect: () => void;
}

/**
 * Keeps the catalog query cache current from the revisioned user change feed:
 * an EventSource on `/api/events/user` reads again only the queries
 * whose data changed (`query-refresher.ts`), reconnects reconcile precisely, and a slow fallback
 * bounds staleness while the feed is unavailable. Mounted once by the sidebar.
 */
export function useUserEvents(): UseUserEventsReturn {
  const queryClient = useQueryClient();
  const [state, setState] = useState<UserEventsConnectionState>("connecting");
  const subscription = useRef<UserEventsSubscription | null>(null);
  useEffect(() => {
    const refresher = createQueryRefresher(queryClient);
    const instance = new UserEventsSubscription({
      createEventSource: (url) => new EventSource(url),
      invalidate: (keys) => {
        refresher.refresh(keys);
        // An open chat that is backing off its polls checks at once.
        if (keys.some((queryKey) => SESSION_LIST_QUERIES.has(String(queryKey[0])))) hintChatSessionChanges();
      },
      onStateChange: setState,
    });
    subscription.current = instance;
    instance.start();
    // A tab opened in the background starts its hidden grace period now.
    if (document.visibilityState === "hidden") instance.setVisible(false);
    const onFocus = () => instance.resync("focus");
    const onOnline = () => instance.resync("online");
    const onVisibility = () => instance.setVisible(document.visibilityState !== "hidden");
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      instance.stop();
      refresher.stop();
      if (subscription.current === instance) subscription.current = null;
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [queryClient]);
  const reconnect = useCallback(() => subscription.current?.resync("manual"), []);
  return { isConnected: state === "connected", connectionState: state, reconnect };
}
