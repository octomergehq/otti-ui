import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { isOutsideChatTarget, searchConversationShortcut } from "./chat-sidebar/shortcuts";

type ChatSearchControl = {
  open: boolean;
  openSearch: (trigger: HTMLElement | null) => void;
  closeSearch: () => void;
  /** This provider's search field (its `ChatSearch`): opening the search focuses it, never another provider's. */
  fieldRef: RefObject<HTMLInputElement | null>;
};

const ChatSearchContext = createContext<ChatSearchControl | null>(null);

/**
 * The top-bar menu and transcript share search state; leaving a page closes it.
 * Latest's preview nests a provider of its own (keyed by the previewed
 * chat), so its menu searches the previewed chat and never the page's.
 */
export function ChatSearchProvider({ scopeKey, children }: { scopeKey: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const fieldRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    setOpen(false);
    returnFocus.current = null;
  }, [scopeKey]);
  const openSearch = useCallback((trigger: HTMLElement | null) => {
    returnFocus.current = trigger;
    setOpen(true);
    // Also focus when choosing Search again while its panel is already open.
    requestAnimationFrame(() => fieldRef.current?.focus({ preventScroll: true }));
  }, []);
  const closeSearch = useCallback(() => {
    setOpen(false);
    returnFocus.current?.focus({ preventScroll: true });
  }, []);
  const value = useMemo(() => ({ open, openSearch, closeSearch, fieldRef }), [open, openSearch, closeSearch]);
  return <ChatSearchContext.Provider value={value}>{children}</ChatSearchContext.Provider>;
}

export function useChatSearchControl(): ChatSearchControl {
  const control = useContext(ChatSearchContext);
  if (!control) throw new Error("Chat search requires ChatSearchProvider");
  return control;
}

/**
 * ⌘⇧F (Ctrl+Shift+F) opens Search conversation on the chat's page, at every width: the browser's own ⌘F stays the
 * browser's. From the composer too; not from a terminal or the code editor, whose keys they are, nor from a dialog
 * over the page. The header's menu shows it beside Search conversation.
 */
export function useSearchConversationShortcut() {
  const { openSearch } = useChatSearchControl();
  useEffect(() => {
    const shortcut = searchConversationShortcut();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !shortcut.matches(event) || isOutsideChatTarget(event.target)) return;
      event.preventDefault();
      // Closing the search gives the focus back to where it was.
      openSearch(document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openSearch]);
}
