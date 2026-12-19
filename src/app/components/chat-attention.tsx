/**
 * Seen and unseen chats in the sidebar and the top bar. The server
 * decides what is unseen; this
 * module shows it and records what the user sees.
 *
 * A chat is seen while it is open and on screen: when it opens, when it
 * becomes unseen while on screen (its run ended there), and when it comes
 * back on screen (the page becomes visible again, or the phone's full-screen
 * sidebar closes over it). Mark as unread keeps the open chat unread until
 * one of those happens again. While Latest's preview shows a chat, that
 * chat is the one on screen, like an open chat, and the page's open chat,
 * which the preview covers, is not. Mark all as seen sees everything
 * unseen at once, or a project's.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, client, queryClient } from "@/api/client";
import { isChatGone } from "@/app/chat/deleted-chats";
import { cn } from "@/lib/utils";

const UNSEEN_QUERY_KEY = ["getUnseenChats"] as const;
type UnseenData = { status: 200; payload: { count: number; sessions: Array<{ id: string; at: string | null; projectId: string | null }> } };

export type ChatAttention = {
  /** Whether a main chat shows as unseen. The chat on screen never does, unless the user marked it unread there. */
  isUnseen: (sessionId: string) => boolean;
  /** Whether one of a project's chats shows as unseen (of the 500 newest unseen, which the app holds). */
  hasUnseenIn: (projectId: string) => boolean;
  /** Unseen chats as the Latest tab counts them. */
  count: number;
  /** Unseen chats other than this one, for the phone's sidebar button. */
  countOther: (sessionId: string | undefined) => number;
  markSeen: (sessionIds: readonly string[]) => void;
  markUnseen: (sessionIds: readonly string[]) => void;
  /** Mark all as seen: every unseen chat of the user's, or every one of a project's. */
  markAllSeen: (projectId?: string) => void;
  markAllPending: boolean;
  /**
   * Latest's preview: open, showing `sessionId` once the user has
   * looked at it (null before), or closed (null). The chat it shows is the
   * chat on screen; the open chat it covers is not.
   */
  setPreviewChat: (preview: { sessionId: string | null } | null) => void;
};

const ChatAttentionContext = createContext<ChatAttention | null>(null);

/** Whether the page is visible (another tab or a minimized window is not). */
export function usePageVisible() {
  const [visible, setVisible] = useState(() => typeof document === "undefined" || document.visibilityState !== "hidden");
  useEffect(() => {
    const update = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
}

function patchUnseen(update: (data: UnseenData["payload"]) => UnseenData["payload"]) {
  queryClient.setQueryData<UnseenData>([...UNSEEN_QUERY_KEY], (previous) =>
    previous?.status === 200 ? { ...previous, payload: update(previous.payload) } : previous,
  );
}

/** What is unseen changed: refresh it, and Latest's lists filtered by it (keyed under "seen"). */
function refreshSeen() {
  void queryClient.invalidateQueries({ queryKey: [...UNSEEN_QUERY_KEY] });
  void queryClient.invalidateQueries({ queryKey: ["getRecentChats", "seen"] });
}

export function ChatAttentionProvider({
  enabled,
  openChatId,
  chatOnScreen,
  children,
}: {
  enabled: boolean;
  /** The user's own chat open in the main area, if any (never a team's shared chat). */
  openChatId: string | undefined;
  /** The open chat is visible: the page is visible and nothing covers it. */
  chatOnScreen: boolean;
  children: ReactNode;
}) {
  // The change feed refreshes it when a run ends or another device sees a chat.
  const query = api.getUnseenChats.useQuery({ queryKey: [...UNSEEN_QUERY_KEY], queryData: {}, enabled });
  const payload = query.data?.status === 200 ? query.data.payload : null;
  const unseenIds = useMemo(() => new Set(payload?.sessions.map((session) => session.id) ?? []), [payload]);
  // The chat on screen: the one Latest's preview shows while it is open (it
  // covers the page, phone sidebar included), otherwise the open chat.
  const [preview, setPreview] = useState<{ sessionId: string | null } | null>(null);
  const pageVisible = usePageVisible();
  const shownChatId = preview ? (preview.sessionId ?? undefined) : openChatId;
  const shownOnScreen = preview ? pageVisible : chatOnScreen;
  // Chats the user marked unread while they were on screen: shown as unseen
  // and not marked seen again until they open or come back on screen.
  const [keptUnread, setKeptUnread] = useState<ReadonlySet<string>>(new Set());
  const inFlight = useRef(new Set<string>());

  const send = useCallback(async (sessionIds: readonly string[], seen: boolean) => {
    // A chat gone for this tab is marked nothing: it was deleted, and its page, still open, says so (deleted-chats.ts).
    const ids = [...new Set(sessionIds)].filter((id) => !isChatGone(id));
    if (!ids.length) return;
    await queryClient.cancelQueries({ queryKey: [...UNSEEN_QUERY_KEY] });
    patchUnseen((data) => {
      const listed = new Set(data.sessions.map((session) => session.id));
      if (seen) {
        const removed = ids.filter((id) => listed.has(id)).length;
        return { count: Math.max(0, data.count - removed), sessions: data.sessions.filter((session) => !ids.includes(session.id)) };
      }
      const added = ids.filter((id) => !listed.has(id));
      return { count: data.count + added.length, sessions: [...added.map((id) => ({ id, at: new Date().toISOString(), projectId: null })), ...data.sessions] };
    });
    try {
      await client.updateChatsSeen({ body: { sessionIds: ids, seen } });
    } finally {
      refreshSeen();
    }
  }, []);

  const markSeenOnScreen = useCallback(
    (sessionId: string) => {
      if (inFlight.current.has(sessionId)) return;
      inFlight.current.add(sessionId);
      void send([sessionId], true)
        .catch(() => undefined)
        .finally(() => inFlight.current.delete(sessionId));
    },
    [send],
  );

  // Opening the chat, or its coming back on screen, sees it.
  useEffect(() => {
    if (!enabled || !shownChatId || !shownOnScreen) return;
    setKeptUnread((previous) => {
      if (!previous.has(shownChatId)) return previous;
      const next = new Set(previous);
      next.delete(shownChatId);
      return next;
    });
    markSeenOnScreen(shownChatId);
  }, [enabled, shownChatId, shownOnScreen, markSeenOnScreen]);

  // A run that ends while the chat is on screen is seen at once.
  const shownChatUnseen = !!shownChatId && unseenIds.has(shownChatId);
  const shownChatKeptUnread = !!shownChatId && keptUnread.has(shownChatId);
  useEffect(() => {
    if (enabled && shownChatId && shownOnScreen && shownChatUnseen && !shownChatKeptUnread) markSeenOnScreen(shownChatId);
  }, [enabled, shownChatId, shownOnScreen, shownChatUnseen, shownChatKeptUnread, markSeenOnScreen, payload]);

  const markAllMutation = api.markAllChatsSeen.useMutation();
  const markAllMutate = markAllMutation.mutate;
  // Mark all as seen: what shows as unseen goes at once (of the project's chats the app holds, for a project); the
  // server sees what is unseen when the request reaches it, and a run that ends after that stays unseen.
  const markAllSeen = useCallback(
    async (projectId?: string) => {
      const listed = queryClient.getQueryData<UnseenData>([...UNSEEN_QUERY_KEY]);
      const ids = projectId ? new Set(listed?.status === 200 ? listed.payload.sessions.filter((session) => session.projectId === projectId).map((session) => session.id) : []) : null;
      setKeptUnread((previous) => (!ids ? (previous.size ? new Set() : previous) : [...previous].some((id) => ids.has(id)) ? new Set([...previous].filter((id) => !ids.has(id))) : previous));
      // A read already under way would bring back what this hides.
      await queryClient.cancelQueries({ queryKey: [...UNSEEN_QUERY_KEY] });
      patchUnseen((data) => {
        if (!ids) return { count: 0, sessions: [] };
        const sessions = data.sessions.filter((session) => !ids.has(session.id));
        return { count: Math.max(0, data.count - (data.sessions.length - sessions.length)), sessions };
      });
      markAllMutate({ body: projectId ? { projectId } : {} }, { onSettled: refreshSeen });
    },
    [markAllMutate],
  );
  const value = useMemo<ChatAttention>(() => {
    const hidden = (sessionId: string) => sessionId === shownChatId && shownOnScreen && !keptUnread.has(sessionId);
    const total = payload?.count ?? 0;
    const shownTotal = shownChatId && unseenIds.has(shownChatId) && hidden(shownChatId) ? total - 1 : total;
    return {
      isUnseen: (sessionId) => unseenIds.has(sessionId) && !hidden(sessionId),
      hasUnseenIn: (projectId) => !!payload?.sessions.some((session) => session.projectId === projectId && !hidden(session.id)),
      count: Math.max(0, shownTotal),
      countOther: (sessionId) => Math.max(0, total - (sessionId && unseenIds.has(sessionId) ? 1 : 0)),
      markSeen: (sessionIds) => {
        setKeptUnread((previous) => (sessionIds.some((id) => previous.has(id)) ? new Set([...previous].filter((id) => !sessionIds.includes(id))) : previous));
        void send(sessionIds, true).catch(() => undefined);
      },
      markUnseen: (sessionIds) => {
        const kept = [openChatId, shownChatId].filter((id): id is string => !!id && sessionIds.includes(id));
        if (kept.length) setKeptUnread((previous) => new Set([...previous, ...kept]));
        void send(sessionIds, false).catch(() => undefined);
      },
      markAllSeen: (projectId) => void markAllSeen(projectId),
      markAllPending: markAllMutation.isPending,
      setPreviewChat: setPreview,
    };
  }, [payload, unseenIds, openChatId, shownChatId, shownOnScreen, keptUnread, send, markAllSeen, markAllMutation.isPending]);

  return <ChatAttentionContext.Provider value={value}>{children}</ChatAttentionContext.Provider>;
}

const NO_ATTENTION: ChatAttention = {
  isUnseen: () => false,
  hasUnseenIn: () => false,
  count: 0,
  countOther: () => 0,
  markSeen: () => {},
  markUnseen: () => {},
  markAllSeen: () => {},
  markAllPending: false,
  setPreviewChat: () => {},
};

export function useChatAttention(): ChatAttention {
  return useContext(ChatAttentionContext) ?? NO_ATTENTION;
}

/** The unseen mark at a chat row's left edge. */
export function UnseenDot({ className }: { className?: string }) {
  return (
    <span className={cn("size-2 shrink-0 rounded-full bg-sky-500 dark:bg-sky-400", className)} role="img" aria-label="Unseen" title="Unseen: the agent finished or asked you something since you last looked" />
  );
}

/** The count on the Latest tab's bell, or a dot on the phone's sidebar button. */
export function UnseenCountBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-500 px-1 text-[10px] font-semibold leading-none text-white tabular-nums ring-2 ring-background dark:bg-sky-400 dark:text-sky-950",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
