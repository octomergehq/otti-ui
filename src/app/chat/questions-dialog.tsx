/**
 * The agent's questions where the chat's sidebar isn't (below a large desktop): the Questions tab
 * (questions-panel.tsx) in a dialog over the page, the whole screen on a phone and, from `sm`, centred and as tall as
 * the questions need, up to min(85dvh, 48rem), like the sidebar's other tabs there (`SidebarTabDialog`).
 *
 * Unlike those, it stays mounted while it is closed, hidden, for as long as the chat has the request: Close hides it,
 * and the answers, the reply and the files attached to it wait in it until it opens again, as they wait in the
 * sidebar's tab while another tab shows. Radix's dialog unmounts what it holds when it closes, so this one is the
 * page's own: modal while open (focus stays in it, the page behind doesn't scroll, the tab's head names it), closed by
 * its Close, Escape or a click beside it. Menus and popovers its controls open (the reply's model, worker and browser,
 * Dismiss, the context) are above it and take the focus and the keys while they are open.
 *
 * On a phone a software keyboard takes the bottom of the screen: while it does, the dialog takes the room above it
 * (`useDialogKeyboardFit`), so the question, the reply and its buttons stay in view.
 */
import { useEffect, useId, useMemo, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { RemoveScroll } from "react-remove-scroll";
import { cn } from "@/lib/utils";
import { ChatSidebarDialogContext } from "./chat-sidebar/chat-sidebar-head";
import { fullScreenOnPhone } from "./chat-sidebar/tab-dialog";
import { useDialogKeyboardFit } from "./use-composer-keyboard-inset";

/** What may hold the focus while the dialog is open besides the dialog: the menus, popovers and dialogs its controls
 * open over it (Radix portals them to the page's end), and the app's notices. */
const LAYERS_ABOVE = "[data-radix-popper-content-wrapper], [role='dialog'], [role='alertdialog'], [data-sonner-toaster]";

/** The elements the Tab key moves between, in order. */
const TABBABLE =
  "a[href], button:not([disabled]), input:not([disabled]):not([type='hidden']), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1']), [contenteditable='true']";

function tabbables(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(TABBABLE)].filter((element) => !element.closest("[inert], [hidden]") && element.getClientRects().length > 0);
}

export function QuestionsDialog({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const contentRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const frame = useMemo(() => ({ close: () => onCloseRef.current(), titleId }), [titleId]);
  useDialogKeyboardFit(contentRef, open);

  // Open: the focus moves into the dialog, and stays in it; Escape closes it, unless what is open above it took the key
  // (a menu closing, the `@` list). Closed: the focus returns to what opened it, while that is still on the page.
  useEffect(() => {
    const content = contentRef.current;
    if (!open || !content) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!content.contains(document.activeElement)) content.focus({ preventScroll: true });
    let lastInside: HTMLElement = content;
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (content.contains(target)) {
        lastInside = target;
        return;
      }
      if (target.closest(LAYERS_ABOVE)) return;
      (lastInside.isConnected ? lastInside : content).focus({ preventScroll: true });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !(event.target instanceof Node) || !content.contains(event.target)) return;
      const order = tabbables(content);
      const first = order[0];
      const last = order.at(-1);
      if (!first || !last) {
        event.preventDefault();
        return;
      }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === content)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown);
      const focus = document.activeElement;
      if (opener?.isConnected && (!focus || focus === document.body || content.contains(focus))) opener.focus({ preventScroll: true });
    };
  }, [open]);

  return createPortal(
    <div hidden={!open} data-questions-dialog="">
      <div aria-hidden="true" className="fixed inset-0 z-50 bg-black/50 animate-in fade-in-0" onClick={() => onCloseRef.current()} />
      <RemoveScroll ref={contentRef} enabled={open} allowPinchZoom forwardProps>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={cn("fixed z-50 bg-background shadow-lg outline-none animate-in fade-in-0 zoom-in-95 duration-200", fullScreenOnPhone("sm:max-w-xl", { contentSized: true }))}
        >
          <ChatSidebarDialogContext.Provider value={frame}>{children}</ChatSidebarDialogContext.Provider>
        </div>
      </RemoveScroll>
    </div>,
    document.body,
  );
}
