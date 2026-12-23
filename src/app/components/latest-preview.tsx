/**
 * Latest's preview: the chats Latest shows, one at a time, in a
 * dialog with Previous and Next, to read through them without leaving the
 * page. The whole screen on phones, with Previous and Next at the bottom; a
 * large dialog on desktop, where the arrow keys go to the previous and next
 * chat as well.
 *
 * The sidebar's list owns the sequence (list-preview.tsx): the chats it showed
 * when the preview opened, in their order, so marking one read, tagging it or
 * new activity never moves or skips one while the preview is open. Each chat
 * shows its live name, status and tags, and "N new · Update" takes in what the
 * list shows since. The page's route stays as it is until Go to session. The
 * transcript is `ChatPreview`, isolated from the page's chat.
 *
 * `SessionPreview` is the same dialog for one chat, outside Latest's sequence:
 * the session a chip in a prompt editor mentions.
 */
import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useLocation } from "@richie-router/react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ChatPreview, prefetchChatPreview } from "@/app/chat/chat-preview";
import { getChatSessionHref } from "@/app/chat/session-navigation";
import { cn } from "@/lib/utils";
import { getDisplayChatSessionName } from "../../../shared/chat-session-display";
import { ChatSearchProvider, useChatSearchControl } from "@/app/chat/chat-search-state";
import type { SessionTarget } from "../../../shared/session-target";
import type { WorkItem } from "../../../shared/work-items";
import type { ChatMenuChat } from "./ChatActionsMenu";
import { useChatAttention } from "./chat-attention";
import type { SessionExecutionRow } from "./SessionExecutionIndicator";
import type { SessionFamilyRow } from "./session-family";
import { useSidebarLayout } from "./use-sidebar-layout";
import { SessionChatHeader } from "./SessionChatHeader";
import { TOP_BAR_ICON_BUTTON } from "./MobileChatHeader";

export type LatestPreviewChat = ChatMenuChat & SessionExecutionRow & SessionFamilyRow & { workItems?: WorkItem[] };

/** How long a chat shows before it counts as seen, so paging past it quickly doesn't. */
const SEEN_AFTER_MS = 1_000;
/** A press outside this soon after the preview opened is the second of the double click that opened it (a chip's). */
const OPENING_DOUBLE_CLICK_MS = 500;

/**
 * After Open chat: the chat's page takes the focus once it shows (also when it
 * was already open behind the preview), not the sidebar the preview came from.
 * It is focused, not its composer, so a phone's keyboard stays closed.
 */
function focusChatPage(href: string) {
  const target = decodeURIComponent(href);
  let attempts = 0;
  const attempt = () => {
    const page = decodeURIComponent(window.location.pathname) === target ? document.querySelector<HTMLElement>('main[aria-label="Chat"]') : null;
    if (page) {
      if (!page.hasAttribute("tabindex")) page.tabIndex = -1;
      page.focus({ preventScroll: true });
      return;
    }
    if (++attempts < 40) window.setTimeout(attempt, 50);
  };
  window.setTimeout(attempt, 0);
}

/** Previous and Next: 44 px tall on phones; dimmed and inert at the ends. */
const NAV_BUTTON =
  "h-11 min-w-0 px-3 md:h-auto md:min-h-9 md:py-1 aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:bg-transparent";

/** Radix handles Escape in document capture, before the search field's React handler. */
function PreviewDialogContent(props: ComponentProps<typeof DialogPrimitive.Content>) {
  const search = useChatSearchControl();
  return <DialogPrimitive.Content {...props} onEscapeKeyDown={(event) => {
    if (!search.open) return;
    event.preventDefault();
    search.closeSearch();
  }} />;
}

/** What the preview's dialog does around the chat it shows, Latest's sequence or one chat alone. */
type PreviewDialogProps = {
  chat: LatestPreviewChat;
  /** Rows of the chat's family that the header's own lists may not hold. */
  family: readonly LatestPreviewChat[];
  /** The chat open on the page, under the preview. */
  activeSessionId?: string;
  /** What a screen reader hears the dialog is for. */
  description: string;
  /** Where the focus goes when the preview closes, unless it opened a chat, whose page takes it. */
  restoreFocus: () => void;
  onOpenChat: (target: SessionTarget, sessionId: string) => void;
  onClose: () => void;
  /** The chat on screen was deleted from the preview's menu. */
  onDeleted: (chatId: string) => void;
  /** Where the transcript slides in from: the next chat (1) or the previous one (-1). */
  direction?: 1 | -1 | 0;
  /** Left and Right: the previous (-1) or next (1) chat of a sequence. */
  onStep?: (step: 1 | -1) => void;
  /** The chat's transcript shows. */
  onShown?: (chatId: string) => void;
  /** Under the transcript: Latest's Previous and Next. Without it the transcript reaches the bottom edge. */
  footer?: ReactNode;
};

export function LatestPreview({
  chats,
  index,
  onIndexChange,
  added,
  onUpdate,
  activeSessionId,
  family,
  returnFocusTo,
  onOpenChat,
  onClose,
  onDeleted,
}: {
  /** The chats Latest showed when the preview opened, in order (with live data while Latest still lists them). */
  chats: readonly LatestPreviewChat[];
  index: number;
  onIndexChange: (index: number) => void;
  /** Chats Latest shows now that the preview's sequence doesn't have. */
  added: number;
  /** Take in Latest's chats as it shows them now, keeping the chat on screen. */
  onUpdate: () => void;
  /** The chat open on the page, under the preview. */
  activeSessionId?: string;
  /** The sequence's family rows, including subagents not in its carousel. */
  family: readonly LatestPreviewChat[];
  /** What takes the focus back when the preview closes, asked then (the list's row it was opened from). */
  returnFocusTo: () => HTMLElement | null;
  onOpenChat: (target: SessionTarget, sessionId: string) => void;
  onClose: () => void;
  /** The chat on screen was deleted from the preview's menu: the preview leaves it out. */
  onDeleted: (chatId: string) => void;
}) {
  const phone = useSidebarLayout() === "phone";
  const at = Math.min(Math.max(index, 0), chats.length - 1);
  const chat = chats[at]!;
  const previous = chats[at - 1];
  const next = chats[at + 1];
  const name = getDisplayChatSessionName(chat);
  const [direction, setDirection] = useState<1 | -1 | 0>(0);
  // The chat whose transcript shows.
  const [shown, setShown] = useState<string | null>(null);

  const go = (step: 1 | -1) => {
    const destination = at + step;
    if (destination < 0 || destination >= chats.length) return;
    setDirection(step);
    onIndexChange(destination);
  };

  // The neighbours load while this chat is read.
  const nextId = next?.id;
  const previousId = previous?.id;
  useEffect(() => {
    if (shown !== chat.id) return;
    if (nextId) prefetchChatPreview(nextId);
    if (previousId) prefetchChatPreview(previousId);
  }, [shown, chat.id, nextId, previousId]);

  const neighbourName = (neighbour: LatestPreviewChat | undefined) => (neighbour ? getDisplayChatSessionName(neighbour) : null);

  return (
    <PreviewDialog
      chat={chat}
      family={family}
      activeSessionId={activeSessionId}
      description="Read through your latest conversations. Use the menu to go to this session."
      restoreFocus={() => returnFocusTo()?.focus({ preventScroll: true })}
      onOpenChat={onOpenChat}
      onClose={onClose}
      onDeleted={onDeleted}
      direction={direction}
      onStep={go}
      onShown={setShown}
      footer={
        <>
          <footer className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-t border-border/60 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:px-3">
            {/* aria-disabled, not disabled: the button keeps the focus at the ends, so the keys go on working. */}
            <Button
              variant="ghost"
              aria-disabled={!previous || undefined}
              onClick={() => go(-1)}
              aria-label={previous ? `Previous chat: ${neighbourName(previous)}` : "Previous chat"}
              title={previous ? "Previous chat (←)" : "The first chat Latest shows"}
              className={cn(NAV_BUTTON, "justify-self-start")}
            >
              <ChevronLeft className="size-5 md:size-4" />
              <span className="flex min-w-0 flex-col items-start leading-tight">
                <span>Previous</span>
                {previous && !phone ? <span className="max-w-[16rem] truncate text-[11px] font-normal text-muted-foreground">{neighbourName(previous)}</span> : null}
              </span>
            </Button>
            <div className="flex flex-col items-center gap-0.5 text-center">
              <span className="text-xs tabular-nums text-muted-foreground" aria-hidden="true">
                {at + 1} / {chats.length}
              </span>
              {added > 0 ? (
                <button
                  type="button"
                  onClick={onUpdate}
                  className="cursor-pointer rounded px-1 text-[11px] font-medium text-sky-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 dark:text-sky-300"
                  title="Latest lists more chats since the preview opened. Take them in, staying on this chat."
                >
                  {added} new · Update
                </button>
              ) : null}
            </div>
            <Button
              variant="ghost"
              aria-disabled={!next || undefined}
              onClick={() => go(1)}
              aria-label={next ? `Next chat: ${neighbourName(next)}` : "Next chat"}
              title={next ? "Next chat (→)" : "The last chat Latest shows"}
              className={cn(NAV_BUTTON, "justify-self-end")}
            >
              <span className="flex min-w-0 flex-col items-end leading-tight">
                <span>Next</span>
                {next && !phone ? <span className="max-w-[16rem] truncate text-[11px] font-normal text-muted-foreground">{neighbourName(next)}</span> : null}
              </span>
              <ChevronRight className="size-5 md:size-4" />
            </Button>
          </footer>
          <p className="sr-only" aria-live="polite">
            {`Chat ${at + 1} of ${chats.length}: ${name}`}
          </p>
        </>
      }
    />
  );
}

/** No rows beyond what the header's own lists hold. */
const NO_FAMILY: readonly LatestPreviewChat[] = [];

/**
 * One chat in the preview's dialog, outside Latest's sequence: the
 * session a chip in a prompt editor mentions, opened over the page without
 * leaving it. It has the preview's top bar and menu (Go to session, Search,
 * Expand all) and its read-only transcript, without Previous and Next.
 */
export function SessionPreview({
  chat,
  activeSessionId,
  restoreFocus,
  onOpenChat,
  onClose,
  onDeleted,
}: {
  chat: LatestPreviewChat;
  /** The chat open on the page, under the preview. */
  activeSessionId?: string;
  /** Where the focus goes when the preview closes, unless it opened a chat, whose page takes it. */
  restoreFocus: () => void;
  onOpenChat: (target: SessionTarget, sessionId: string) => void;
  onClose: () => void;
  /** The chat was deleted from the preview's menu. */
  onDeleted: (chatId: string) => void;
}) {
  return (
    <PreviewDialog
      chat={chat}
      family={NO_FAMILY}
      activeSessionId={activeSessionId}
      description="Read the conversation the message mentions. Use the menu to go to this session."
      restoreFocus={restoreFocus}
      onOpenChat={onOpenChat}
      onClose={onClose}
      onDeleted={onDeleted}
    />
  );
}

function PreviewDialog({
  chat,
  family,
  activeSessionId,
  description,
  restoreFocus,
  onOpenChat,
  onClose,
  onDeleted,
  direction = 0,
  onStep,
  onShown,
  footer,
}: PreviewDialogProps) {
  const phone = useSidebarLayout() === "phone";
  const name = getDisplayChatSessionName(chat);
  const attention = useChatAttention();
  const contentRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef(true);
  const openedAtTime = useRef(0);
  useEffect(() => {
    openedAtTime.current = performance.now();
  }, []);
  // The chat whose transcript shows.
  const [ready, setReady] = useState<string | null>(null);

  const openSession = (target: SessionTarget, sessionId: string) => {
    // Every session destination (Go to, New, Fork, parent/subagent) leaves the
    // preview/sidebar together and focuses its page, never the covered opener.
    returnFocus.current = false;
    onOpenChat(target, sessionId);
    focusChatPage(getChatSessionHref(target, sessionId));
  };
  const openChat = () => openSession(chat.target, chat.id);

  // Navigating elsewhere (Back, a link in a message, Fork) leaves the preview.
  const location = useLocation();
  const openedAt = useRef(location.pathname);
  useEffect(() => {
    if (location.pathname !== openedAt.current) {
      returnFocus.current = false;
      onClose();
    }
  }, [location.pathname, onClose]);

  // The chat on screen is the preview's (chat-attention.tsx): it is seen once
  // it has shown for a moment, and the page's chat under the preview is not.
  const setPreviewChat = attention.setPreviewChat;
  useEffect(() => {
    setPreviewChat({ sessionId: null });
    return () => setPreviewChat(null);
  }, [setPreviewChat]);
  useEffect(() => {
    if (ready !== chat.id) {
      setPreviewChat({ sessionId: null });
      return;
    }
    const timer = setTimeout(() => setPreviewChat({ sessionId: chat.id }), SEEN_AFTER_MS);
    return () => clearTimeout(timer);
  }, [ready, chat.id, setPreviewChat]);

  const shownRef = useRef(onShown);
  shownRef.current = onShown;
  useEffect(() => {
    if (ready === chat.id) shownRef.current?.(chat.id);
  }, [ready, chat.id]);

  const handleReady = useCallback(() => {
    setReady(chat.id);
    // The transcript takes the focus from the dialog itself, so the keys scroll it.
    const content = contentRef.current;
    const region = content?.querySelector<HTMLElement>('[role="region"]');
    const focused = document.activeElement;
    if (content && region && (!focused || focused === content || focused === document.body || !content.contains(focused))) region.focus({ preventScroll: true });
  }, [chat.id]);

  const closeButton = (
    <DialogPrimitive.Close className={TOP_BAR_ICON_BUTTON} aria-label="Close preview" title="Close (Esc)">
      <X className="size-5" />
    </DialogPrimitive.Close>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <ChatSearchProvider scopeKey={chat.id}>
        <PreviewDialogContent
          ref={contentRef}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            contentRef.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // Opening the chat leaves the focus to its page, not to what opened the preview.
            if (returnFocus.current) restoreFocus();
          }}
          // The second press of a double click that opened the preview lands on its overlay: it doesn't close it.
          onPointerDownOutside={(event) => {
            if (performance.now() - openedAtTime.current < OPENING_DOUBLE_CLICK_MS) event.preventDefault();
          }}
          onKeyDown={(event) => {
            if (!onStep || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            // Keys of the dialog's own controls, not of a menu or a field it opened.
            const target = event.target instanceof Element ? event.target : null;
            if (!target || !contentRef.current?.contains(target) || target.closest("input, textarea, select, [contenteditable='true'], [role='menu'], [role='slider']")) return;
            event.preventDefault();
            onStep(event.key === "ArrowRight" ? 1 : -1);
          }}
          className={cn(
            "fixed z-50 flex flex-col overflow-hidden bg-background outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
            phone
              ? "inset-0 h-[100dvh] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom-8 data-[state=open]:fade-in-0"
              : "left-1/2 top-1/2 h-[min(56rem,calc(100dvh-4rem))] w-[calc(100%-4rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 rounded-2xl border shadow-2xl data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
          )}
        >
          <DialogPrimitive.Title className="sr-only">{name}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">{description}</DialogPrimitive.Description>
          {/* Both menu and transcript use this chat's search state, not the page's. */}
            <header className="shrink-0 pt-[env(safe-area-inset-top)] md:pt-0">
              <SessionChatHeader
                key={chat.id}
                sessionId={chat.id}
                leading={closeButton}
                preview={{ chat, family, isOpenChat: chat.id === activeSessionId, onOpenChat: openSession, onDeleted: () => onDeleted(chat.id) }}
              />
            </header>
            <div
              key={chat.id}
              className={cn(
                "flex min-h-0 flex-1 flex-col duration-200 motion-reduce:animate-none",
                direction !== 0 && "animate-in fade-in-0",
                direction === 1 && "slide-in-from-right-4",
                direction === -1 && "slide-in-from-left-4",
                // Without a bottom bar, a phone's home indicator stays clear of the transcript's end.
                !footer && "pb-[env(safe-area-inset-bottom)]",
              )}
            >
              <ChatPreview sessionId={chat.id} onReady={handleReady} onOpenChat={openChat} />
            </div>
          {footer}
        </PreviewDialogContent>
        </ChatSearchProvider>
      </DialogPrimitive.Portal>
    </Dialog>
  );
}
