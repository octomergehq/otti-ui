/**
 * The chat being opened from the list. Drawing a chat takes a moment, in one piece, and the browser shows nothing new
 * before that is done: a click on a chat seemed to do nothing. So its row shows as the open one first, and the chat is
 * drawn once that is on the screen. The open chat stays until the clicked one has loaded, a moment at most, instead of
 * giving way to an empty page. What the user does next counts: another chat, page or Back opens instead.
 */
import { useCallback, useSyncExternalStore, type MouseEvent } from "react";
import { useRouter } from "@richie-router/react";
import { chatLoading, type ChatPlace } from "@/app/chat/chat-prefetch";
import { sidebarLayout } from "@/app/components/use-sidebar-layout";

/** How long the open chat stays while the clicked one loads. After that the page shows that it does. */
const LOADS_WITHIN_MS = 300;

type Opening = { sessionId: string; forget: () => void };
let opening: Opening | null = null;
const listeners = new Set<() => void>();

function setOpening(next: Opening | null) {
  opening?.forget();
  opening = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether a chat's row shows as the open one: `open` says whether it is, but while another one is being opened, that one's does. */
export function useShownOpen(sessionId: string, open: boolean): boolean {
  const shown = () => (opening ? opening.sessionId === sessionId : open);
  return useSyncExternalStore(subscribe, shown, shown);
}

/** Runs `then` once a frame has shown the page as it is now; at once in a hidden tab, which draws none. */
function afterPaint(then: () => void) {
  let ran = false;
  const run = () => {
    if (ran) return;
    ran = true;
    clearTimeout(timer);
    then();
  };
  const hidden = document.visibilityState === "hidden";
  const timer = setTimeout(run, hidden ? 0 : 500);
  if (!hidden) requestAnimationFrame(() => setTimeout(run));
}

/** Runs `then` once `loading` is over, whatever came of it, or once the clicked chat has taken too long. */
function afterLoading(loading: Promise<unknown> | null, then: () => void) {
  if (!loading) return then();
  const timer = setTimeout(then, LOADS_WITHIN_MS);
  void loading
    .catch(() => {})
    .then(() => {
      clearTimeout(timer);
      then();
    });
}

/**
 * What a click on a chat's row does (its link's `onClick`): the row shows as the open one, then the chat opens. Left to
 * the link: a click on the open chat's own row, and one that opens a tab or a window (a modifier key). `place`: where
 * one of the user's own chats works, whose page waits for what it loads (chat-prefetch.ts).
 */
export function useOpenRow(sessionId: string, open: boolean) {
  const router = useRouter();
  return useCallback(
    (event: MouseEvent, destination: { to: string; params: Record<string, string | undefined> }, place?: ChatPlace) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (open) return setOpening(null);
      event.preventDefault();
      // A page opened meanwhile stays: another one (New chat, a link, Back), or this one again (New chat on New chat).
      // Only a change of this page's own state in its address, such as the panel it shows, opens nothing.
      const from = router.getSnapshot().location;
      const unsubscribe = router.subscribe(() => {
        const { location } = router.getSnapshot();
        const stays = location === from || (location.pathname === from.pathname && location.href !== from.href);
        if (opening === mine && !stays) setOpening(null);
      });
      const mine: Opening = { sessionId, forget: unsubscribe };
      setOpening(mine);
      let opened = false;
      const show = () => {
        if (opened || opening !== mine) return;
        opened = true;
        unsubscribe();
        // The link's own address, which its types have checked.
        void router.navigate(destination as unknown as Parameters<typeof router.navigate>[0]).finally(() => {
          if (opening === mine) setOpening(null);
        });
      };
      // A phone's list covers the page: no chat stays beside it, and the next page opens at once.
      const waits = place && sidebarLayout() === "desktop";
      afterPaint(() => afterLoading(waits ? chatLoading(sessionId, place) : null, show));
    },
    [open, router, sessionId],
  );
}
