/**
 * The chat's sidebar on a phone: a modal over the chat, with the same tabs along its bottom, a finger wide. What a wide
 * window shows beside the chat (a file a message links, Code, Git, the plan, the commands) opens here, and the chat
 * stays under it as it was: closing the modal is being where one was.
 *
 * It is open while the chat's address names one of its tabs (`?view=`), and everything opened in it is a step
 * (navigation/app-history.ts): Back, the phone's gesture for it, and the way back at the start of the tab's head go to
 * what it showed before, and from the first thing opened to the chat. Its tabs change in place. Close goes past all of
 * it at once.
 *
 * As the sidebar (`ChatSidebar`), it leaves the tabs their places: the page renders the branch's (`branchView`), the
 * chat the bar with its badges and the conversation's tabs (`ChatSidebarTabs`), the chat's file viewer its file. Every tab
 * has its own head, which ends with Close.
 *
 * While a software keyboard is up (a commit's message, the shell, the editor), the modal keeps above it, and the bar
 * leaves its room to what is written.
 */
import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { toastsAbove } from "@/components/ui/toast";
import { roomUnder, scrollIntoScroller } from "@/lib/scroll";
import { cn } from "@/lib/utils";
import { isBranchPanelView, useChatSidePanel, type BranchPanelView, type ChatModalControl } from "../chat-side-panel";
import { useDialogKeyboardFit } from "../use-composer-keyboard-inset";
import { CHAT_SIDEBAR_PANEL_ID, chatSidebarTabId } from "./chat-sidebar";
import { CHAT_SIDEBAR_TAB_NAMES } from "./types";

/** A terminal and an editor: they keep the Escape key to themselves (a terminal needs it, an editor closes its own
 * widgets with it), and their own cursor in view. */
const KEEPS_ITS_OWN = ".xterm, .monaco-editor";

/** A keyboard takes at least this much of the screen; a browser's bars that come and go take less. */
const KEYBOARD_HEIGHT = 120;

/** Whether a software keyboard covers the bottom of the screen: it leaves the page its height and shrinks what of it
 * shows. */
function useKeyboardUp(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => setUp(Math.abs(viewport.scale - 1) <= 0.01 && document.documentElement.clientHeight - viewport.height >= KEYBOARD_HEIGHT);
    update();
    viewport.addEventListener("resize", update);
    return () => viewport.removeEventListener("resize", update);
  }, []);
  return up;
}

/** Whether `focused` is something in the modal, rather than the modal itself, which takes the focus as it opens. */
const isInside = (modal: HTMLElement, focused: EventTarget | null) => focused instanceof Node && focused !== modal && modal.contains(focused);

/** Whether `target` is a field to write in, other than a terminal's or an editor's. */
const isField = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement && target.matches("textarea, input:not([type='checkbox'], [type='radio'], [type='file'])") && !target.closest(KEEPS_ITS_OWN);

/** A field a finger lands on has the focus before the tap gives it. For that focus Safari would slide the whole modal up
 * with the keyboard, its head out of view and the chat into view under it; this one leaves everything where it is, and
 * the field is brought into view once the modal has its new height (`useFieldInView`). */
function focusInPlace({ target }: MouseEvent) {
  if (isField(target) && target !== document.activeElement) target.focus({ preventScroll: true });
}

/** Room under a field for what goes with it: a commit's message has its button there. */
const ROOM_UNDER_FIELD = 96;

/** The field being written in stays in view with what stands around it while the modal gives its content less room, as it
 * does for a keyboard (`useDialogKeyboardFit`), or has less itself: some browsers shrink the page for a keyboard. A field
 * with little left under it goes to the middle of what scrolls it, and rises with the keyboard from there. */
function useFieldInView(modal: RefObject<HTMLElement | null>, writing: boolean) {
  useEffect(() => {
    const element = modal.current;
    if (!writing || !element) return;
    let room = 0;
    let rising = false;
    const observer = new ResizeObserver(([entry]) => {
      const height = entry?.contentRect.height ?? 0;
      const shrunk = height < room;
      room = height;
      const field = document.activeElement;
      if (!isField(field) || !element.contains(field)) return;
      rising = shrunk && (rising || roomUnder(field) < ROOM_UNDER_FIELD);
      if (rising) scrollIntoScroller(field, "center");
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [writing, modal]);
}

export function ChatSidebarModal({ branchView }: { branchView?: (view: BranchPanelView) => ReactNode }) {
  const { modal } = useChatSidePanel();
  return modal?.open ? <OpenModal modal={modal} branchView={branchView} /> : null;
}

function OpenModal({ modal, branchView }: { modal: ChatModalControl; branchView?: (view: BranchPanelView) => ReactNode }) {
  const { setFilePanel } = useChatSidePanel();
  const { tab, closing } = modal;
  const content = useRef<HTMLDivElement>(null);
  // The keyboard of the chat's message field, up as the modal opens, is on its way out: the modal makes room only for
  // what is written in it.
  const [writing, setWriting] = useState(false);
  const keyboard = useKeyboardUp() && writing;
  useDialogKeyboardFit(content, writing);
  useFieldInView(content, writing);
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && modal.close()}>
      <DialogPrimitive.Portal>
        {/* It dims nothing: over the edge of the page that still shows is a phone's status bar, in the page's own colour,
            where a dimmed page would end in a hard line. */}
        <DialogPrimitive.Overlay className="fixed inset-0 z-50" />
        <DialogPrimitive.Content
          ref={content}
          tabIndex={-1}
          aria-describedby={undefined}
          data-chat-modal=""
          onOpenAutoFocus={(event) => {
            // The modal itself, not its first control: no ring, no tooltip, no keyboard over what was opened to read.
            event.preventDefault();
            content.current?.focus({ preventScroll: true });
          }}
          onEscapeKeyDown={(event) => {
            if (event.target instanceof Element && event.target.closest(KEEPS_ITS_OWN)) event.preventDefault();
          }}
          onMouseDownCapture={focusInPlace}
          onFocus={(event) => setWriting(isInside(event.currentTarget, event.target))}
          onBlur={(event) => setWriting(isInside(event.currentTarget, event.relatedTarget))}
          className={cn(
            "fixed inset-x-0 bottom-0 top-[calc(env(safe-area-inset-top)+0.625rem)] z-50 flex flex-col overflow-hidden rounded-t-2xl border-t border-border/60 bg-background dark:border-border pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] text-foreground shadow-2xl outline-none fill-mode-forwards",
            closing
              ? "animate-out slide-out-to-bottom duration-[180ms] ease-in"
              : // Its content's room follows the keyboard as it comes and goes (`useDialogKeyboardFit`).
                "transition-[padding-bottom] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] animate-in slide-in-from-bottom animation-duration-[260ms] motion-reduce:transition-none",
          )}
        >
          <DialogPrimitive.Title className="sr-only">{CHAT_SIDEBAR_TAB_NAMES[tab]}</DialogPrimitive.Title>
          <section id={CHAT_SIDEBAR_PANEL_ID} role="tabpanel" aria-labelledby={chatSidebarTabId(tab)} className="flex min-h-0 min-w-0 flex-1 flex-col">
            {isBranchPanelView(tab) ? (
              (branchView?.(tab) ?? null)
            ) : (
              // The File tab's body is the file viewer's; the others' the chat's.
              <div key={tab === "file" ? "file" : "chat"} ref={tab === "file" ? setFilePanel : modal.setTabPanel} className="flex min-h-0 min-w-0 flex-1 flex-col" />
            )}
          </section>
          {/* Its foot: the tabs, which the chat renders here with their badges (`ChatSidebarStrip`). Toasts stand above it. */}
          <div ref={toastsAbove} className="shrink-0">
            <div ref={modal.setStrip} className={cn("min-h-14 border-t border-border bg-background pb-[env(safe-area-inset-bottom)]", keyboard && "hidden")} />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
