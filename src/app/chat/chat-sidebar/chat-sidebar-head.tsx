import { Fragment, createContext, useContext, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronDown, ChevronLeft, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useChatModal } from "../chat-side-panel";
import { PANEL_HEAD_BUTTON } from "../panel-head";

/** A tab shown in a dialog where the chat's sidebar isn't (`SidebarTabDialog`): its head is the dialog's head, its title
 * the dialog's title, with Close at its end. A dialog of its own making rather than Radix's (the questions' dialog,
 * questions-dialog.tsx) names its title by `titleId`. A dialog that only hides what it holds, which stays as it was until
 * it shows again (`minimizes`, the questions' dialog), ends with Minimize, a down chevron, instead of Close. The chat's
 * modal on a phone names itself (`untitled`), and past the first thing opened in it its heads start with the way back
 * (`back`). */
export const ChatSidebarDialogContext = createContext<{ close: () => void; titleId?: string; minimizes?: boolean; untitled?: boolean; back?: (() => void) | null } | null>(null);

/** The way back in the chat's modal, at the start of what it shows: to what it showed before. Nothing elsewhere, nor at the
 * first thing opened. */
export function ChatModalBack({ className }: { className?: string }) {
  const back = useChatModal()?.back;
  if (!back) return null;
  return (
    <Button type="button" variant="ghost" size="icon" className={cn("size-9 shrink-0 text-muted-foreground", className)} data-modal-back="" aria-label="Back" title="Back" onClick={back}>
      <ChevronLeft className="size-5" aria-hidden="true" />
    </Button>
  );
}

/** The chat's modal's Close, at the end of what it shows. */
export function ChatModalClose({ className }: { className?: string }) {
  const modal = useChatModal();
  if (!modal) return null;
  return (
    <Button type="button" variant="ghost" size="icon" className={cn("size-9 shrink-0 text-muted-foreground", className)} aria-label="Close" title="Close" onClick={modal.close}>
      <X className="size-5" aria-hidden="true" />
    </Button>
  );
}

/**
 * A tab's head in the chat's sidebar: 48 px, in line with the app's header beside it, with the tab's title, what it
 * says at a glance (`meta`) and its actions at the end. Every tab renders its own head with it, then its body
 * (`ChatSidebarBody`); the branch's views keep the head they have today (`BranchViewPanel`). In a dialog
 * (`ChatSidebarDialogContext`) the head names the dialog and ends with Close, or Minimize where the dialog only hides
 * what it holds. `metaClassName` lets what it says at a
 * glance take the room between the title and the actions (the Questions tab's progress bar), and `titleClassName` says how
 * much of that room a title takes that may be long (a command's name).
 */
export function ChatSidebarHead({
  title,
  meta,
  actions,
  className,
  titleClassName,
  metaClassName,
}: {
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
  titleClassName?: string;
  metaClassName?: string;
}) {
  const dialog = useContext(ChatSidebarDialogContext);
  const headingClass = cn("flex min-w-0 shrink items-center gap-2 truncate text-[13.5px] font-semibold tracking-tight", titleClassName);
  const heading = dialog?.titleId ? (
    <h2 id={dialog.titleId} className={headingClass}>
      {title}
    </h2>
  ) : dialog && !dialog.untitled ? (
    <DialogPrimitive.Title asChild>
      <h2 className={headingClass}>{title}</h2>
    </DialogPrimitive.Title>
  ) : (
    <h2 className={headingClass}>{title}</h2>
  );
  return (
    <div className={cn("flex h-12 shrink-0 items-center gap-2 border-b border-border/60 pr-2", dialog?.back ? "pl-1" : "pl-3.5", className)}>
      {dialog?.back ? <ChatModalBack className="-mr-1" /> : null}
      {heading}
      {meta ? <div className={cn("flex min-w-0 items-center gap-1.5 truncate text-xs text-muted-foreground tabular-nums", metaClassName)}>{meta}</div> : null}
      {actions || dialog ? (
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          {actions}
          {dialog?.untitled ? (
            <ChatModalClose />
          ) : dialog?.minimizes ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={PANEL_HEAD_BUTTON}
              aria-label="Minimize"
              title="Minimize: nothing here is lost"
              onClick={dialog.close}
            >
              <ChevronDown aria-hidden="true" />
            </Button>
          ) : dialog ? (
            <Button type="button" variant="ghost" size="icon" className={PANEL_HEAD_BUTTON} aria-label="Close" title="Close" onClick={dialog.close}>
              <X aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** A tab's body under its head: it fills the panel and scrolls on its own. */
export function ChatSidebarBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain", className)}>{children}</div>;
}

/** What a tab shows until it is built (the stubs of the first commit). */
export function ChatSidebarPlaceholder({ children }: { children: ReactNode }) {
  return <p className="px-4 py-6 text-sm text-muted-foreground">{children}</p>;
}

/** The pieces of a line of facts, with dots between those there are: an agent · a worker · a state · a time. */
export function Dotted({ children }: { children: ReactNode[] }) {
  const parts = children.filter(Boolean);
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index ? <span aria-hidden="true" className="text-muted-foreground/60">·</span> : null}
          {part}
        </Fragment>
      ))}
    </>
  );
}
