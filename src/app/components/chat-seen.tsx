/**
 * Which chats the user has looked at, told to the server: their devices aren't told of an answer that they have seen. It marks
 * nothing in their lists.
 *
 * A chat is looked at while it is open and on screen: when it opens, when it comes back on screen (the page becomes visible again,
 * or the phone's full-screen sidebar closes over it), and when its agent's turn ends there. While Latest's preview shows a chat,
 * that chat is the one on screen, like an open chat, and the page's open chat, which the preview covers, is not.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { client } from "@/api/client";
import { isChatGone } from "@/app/chat/deleted-chats";
import { useStableCallback } from "@/app/sidebar/list-stability";

type ChatSeen = {
  /** The turn of a chat's agent ended, which the page shows. */
  turnEnded: (sessionId: string) => void;
  /** Latest's preview: open, showing `sessionId` once the user has looked at it (null before), or closed (null). */
  setPreviewChat: (preview: { sessionId: string | null } | null) => void;
};

const ChatSeenContext = createContext<ChatSeen>({ turnEnded: () => {}, setPreviewChat: () => {} });
export const useChatSeen = (): ChatSeen => useContext(ChatSeenContext);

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

export function ChatSeenProvider({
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
  const [preview, setPreviewChat] = useState<{ sessionId: string | null } | null>(null);
  const pageVisible = usePageVisible();
  const onScreen = preview ? (pageVisible ? preview.sessionId : null) : chatOnScreen ? openChatId : null;
  const see = useStableCallback((sessionId: string) => {
    // A chat gone for this tab was deleted, and its page, still open, says so (deleted-chats.ts). Untold, a device says it once more.
    if (enabled && !isChatGone(sessionId)) void client.markChatsSeen({ body: { sessionIds: [sessionId] } }).catch(() => undefined);
  });
  useEffect(() => {
    if (onScreen) see(onScreen);
  }, [enabled, onScreen, see]);
  const turnEnded = useStableCallback((sessionId: string) => {
    if (sessionId === onScreen) see(sessionId);
  });
  const value = useMemo(() => ({ turnEnded, setPreviewChat }), [turnEnded]);
  return <ChatSeenContext.Provider value={value}>{children}</ChatSeenContext.Provider>;
}
