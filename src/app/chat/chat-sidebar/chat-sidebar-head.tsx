import { Fragment, createContext, useContext, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PANEL_HEAD_BUTTON } from "../panel-head";

/** A tab shown in a dialog where the chat's sidebar isn't (`SidebarTabDialog`): its head is the dialog's head, its title
 * the dialog's title, with Close at its end. */
export const ChatSidebarDialogContext = createContext<{ close: () => void } | null>(null);

/**
 * A tab's head in the chat's sidebar: 48 px, in line with the app's header beside it, with the tab's title, what it
 * says at a glance (`meta`) and its actions at the end. Every tab renders its own head with it, then its body
 * (`ChatSidebarBody`); the branch's views keep the head they have today (`BranchViewPanel`). In a dialog
 * (`ChatSidebarDialogContext`) the head names the dialog and ends with Close.
 */
export function ChatSidebarHead({ title, meta, actions, className }: { title: ReactNode; meta?: ReactNode; actions?: ReactNode; className?: string }) {
  const dialog = useContext(ChatSidebarDialogContext);
  const heading = <h2 className="flex min-w-0 shrink items-center gap-2 truncate text-[13.5px] font-semibold tracking-tight">{title}</h2>;
  return (
    <div className={cn("flex h-12 shrink-0 items-center gap-2 border-b border-border/60 pl-3.5 pr-2", className)}>
      {dialog ? <DialogPrimitive.Title asChild>{heading}</DialogPrimitive.Title> : heading}
      {meta ? <div className="flex min-w-0 items-center gap-1.5 truncate text-xs text-muted-foreground tabular-nums">{meta}</div> : null}
      {actions || dialog ? (
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          {actions}
          {dialog ? (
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
