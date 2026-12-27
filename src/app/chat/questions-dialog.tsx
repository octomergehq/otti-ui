/**
 * The agent's questions where the chat's sidebar isn't (below a large desktop): the Questions tab
 * (questions-panel.tsx) in a dialog over the page, the whole screen on a phone and, from `sm`, centred and as tall as
 * the questions need, up to min(85dvh, 48rem), like the sidebar's other tabs there (`SidebarTabDialog`).
 *
 * Unlike those, it stays mounted while it is closed, hidden, for as long as the chat has the request: Minimize (a down
 * chevron in its head) hides it, and the answers, the reply and the files attached to it wait in it until it opens
 * again, as they wait in the sidebar's tab while another tab shows. Radix's dialog unmounts what it holds when it closes,
 * so this one is the page's own: modal while open (focus stays in it, the page behind doesn't scroll, the tab's head
 * names it), minimized by its chevron, Escape or a click beside it. Menus and popovers its controls open (the reply's
 * model, worker and browser, Dismiss, the context) are above it and take the focus and the keys while they are open. So
 * is a file its questions link (worker-file-viewer.tsx): closed, it leads back here.
 *
 * On a phone it is a sheet over the whole screen: it slides up as it opens and back down as it is minimized, and it has
 * no dimmed backdrop, so the browser's bars around the page take its colour. A software keyboard takes the bottom of the
 * screen: while it does, the dialog keeps its place and gives its content the room above it (`useDialogKeyboardFit`), so
 * the question, the reply and its buttons stay in view.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { RemoveScroll } from "react-remove-scroll";
import { cn } from "@/lib/utils";
import { ChatSidebarDialogContext } from "./chat-sidebar/chat-sidebar-head";
import { fullScreenOnPhone } from "./chat-sidebar/tab-dialog";
import { useDialogKeyboardFit } from "./use-composer-keyboard-inset";

/** What may hold the focus while the dialog is open besides the dialog: the menus, popovers and dialogs its controls
 * and links open over it (Radix portals them to the page's end), and the app's notices. */
const LAYERS_ABOVE = "[data-radix-popper-content-wrapper], [role='dialog'], [role='alertdialog'], [data-sonner-toaster]";

/** The elements the Tab key moves between, in order. */
const TABBABLE =
  "a[href], button:not([disabled]), input:not([disabled]):not([type='hidden']), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1']), [contenteditable='true']";

/** How long minimizing animates (`animation-duration-200`); the dialog hides once it has (or a little later, should
 * the animation not run). */
const MINIMIZE_MS = 200;

function tabbables(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(TABBABLE)].filter((element) => !element.closest("[inert], [hidden]") && element.getClientRects().length > 0);
}

export function QuestionsDialog({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const contentRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const frame = useMemo(() => ({ close: () => onCloseRef.current(), titleId, minimizes: true }), [titleId]);
  useDialogKeyboardFit(contentRef, open);

  // Minimized, it stays on screen while it slides away (`minimizing`), then hides, once its animation ends. Where nothing
  // animates it is gone with the next frame: with reduced motion, and after the browser's own step back on a phone, whose
  // gesture has slid it away already (navigation/app-history.ts).
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  const minimizing = shown && !open;
  useLayoutEffect(() => {
    if (!minimizing) return;
    const content = contentRef.current;
    if (!content || getComputedStyle(content).animationName === "none") return setShown(false);
    const timer = window.setTimeout(() => setShown(false), MINIMIZE_MS + 100);
    return () => window.clearTimeout(timer);
  }, [minimizing]);

  // Open: the focus moves into the dialog, and stays in it; Escape minimizes it, unless what is open above it took the
  // key (a menu closing, the `@` list). Minimized: the focus returns to what opened it, while that is still on the page.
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
    <div hidden={!shown} inert={!open} data-questions-dialog="">
      {/* A phone's sheet covers the whole page: no backdrop there. */}
      <div
        aria-hidden="true"
        className={cn("fixed inset-0 z-50 bg-black/50 max-sm:hidden", open ? "animate-in fade-in-0" : "animate-out fade-out-0 fill-mode-forwards")}
        onClick={() => onCloseRef.current()}
      />
      <RemoveScroll ref={contentRef} enabled={open} allowPinchZoom forwardProps>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={cn(
            "fixed z-50 bg-background outline-none sm:shadow-lg",
            fullScreenOnPhone("sm:max-w-xl", { contentSized: true }),
            open
              ? // On a phone the content's room follows the keyboard as it comes and goes (`useDialogKeyboardFit`).
                "transition-[padding-bottom] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] animate-in animation-duration-200 sm:fade-in-0 sm:zoom-in-95 max-sm:slide-in-from-bottom max-sm:animation-duration-300"
              : "animate-out fill-mode-forwards animation-duration-200 sm:fade-out-0 sm:zoom-out-95 max-sm:slide-out-to-bottom",
            "motion-reduce:animate-none motion-reduce:transition-none",
          )}
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget && !open) setShown(false);
          }}
        >
          <ChatSidebarDialogContext.Provider value={frame}>{children}</ChatSidebarDialogContext.Provider>
        </div>
      </RemoveScroll>
    </div>,
    document.body,
  );
}
