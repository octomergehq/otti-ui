/**
 * One of the chat sidebar's tabs where the sidebar isn't (below a large desktop): a dialog over the page, the whole
 * screen on a phone, that shows the tab as the sidebar does. The tab's own head is the dialog's
 * (`ChatSidebarDialogContext`): its title names the dialog, and its Close ends it.
 */
import { useMemo, type ReactNode } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { ChatSidebarDialogContext } from "./chat-sidebar-head";

/**
 * Over the whole screen on a phone, inside its safe area; a centred dialog from `sm`, `width` wide at most, as tall as
 * the sidebar's tabs want (`min(85dvh, 48rem)`), or with `contentSized` as tall as its content up to that.
 *
 * On a phone it fills the layout viewport, where fixed boxes are placed (`inset-0`), rather than a viewport unit: the
 * browser keeps it exactly there as its toolbars come and go, with no `dvh` to catch up with them.
 */
export function fullScreenOnPhone(width: string, { contentSized = false }: { contentSized?: boolean } = {}): string {
  return cn(
    "inset-0 flex max-h-none max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
    "sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-full sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:border",
    contentSized ? "sm:h-auto sm:max-h-[min(85dvh,48rem)]" : "sm:h-[min(85dvh,48rem)]",
    width,
  );
}

export function SidebarTabDialog({
  onClose,
  onCloseAutoFocus,
  width = "sm:max-w-xl",
  contentSized = false,
  children,
}: {
  onClose: () => void;
  /** Where the focus goes as it closes: the menu that opened it, unless what it opened took the page. */
  onCloseAutoFocus?: (event: Event) => void;
  width?: string;
  /** From `sm`, as tall as the tab's content up to the dialog's height, rather than that height. */
  contentSized?: boolean;
  children: ReactNode;
}) {
  const frame = useMemo(() => ({ close: onClose }), [onClose]);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} aria-describedby={undefined} onCloseAutoFocus={onCloseAutoFocus} className={fullScreenOnPhone(width, { contentSized })}>
        <ChatSidebarDialogContext.Provider value={frame}>{children}</ChatSidebarDialogContext.Provider>
      </DialogContent>
    </Dialog>
  );
}
