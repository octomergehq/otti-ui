/**
 * The ways to a computer's live screen (computer-screen.tsx): the link an
 * agent writes in its message when the user has to do something there,
 * `https://<this app>/computers/<name>`, and the mark on the row of the worker
 * that reaches the computer. Both open the page in a window of its own, named
 * for the computer, so a second click shows the same one; on a phone it opens
 * over the page that led there, and one step back leaves it.
 */
import type { MouseEvent, ReactNode } from "react";
import { MousePointerClick } from "lucide-react";
import type { ComputerScreenLinkProps } from "@/components/ui/chat-links-context";
import { useChatAccess } from "@/app/chat/chat-access";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { inDesktop } from "@/app/desktop/bridge";
import { openInBrowser } from "@/app/desktop/browser-only";
import { cn } from "@/lib/utils";
import { computerScreenPath } from "../../../shared/computer-screen-link";

/** The page's address and its click. `asked`: an agent sent the user there, who goes back to the chat when they are done. */
function useScreenPage(computer: string, asked: boolean, onNavigate?: () => void) {
  const phone = useSidebarLayout() === "phone";
  const from = typeof window === "undefined" ? "/" : `${window.location.pathname}${window.location.search}`;
  const href = `${computerScreenPath(computer, from)}${asked ? "&asked" : ""}`;
  const onClick = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    onNavigate?.();
    // On a phone the app opens it over this page (navigation/use-page-links.ts).
    if (phone && !inDesktop) return;
    event.preventDefault();
    // The picture needs the browser session, which the desktop app's window doesn't have.
    if (inDesktop) return void openInBrowser(href);
    if (!window.open(href, `otti-computer-${computer}`)) window.location.assign(href);
  };
  return { href, target: "_blank", rel: "noopener", onClick };
}

const ICON = "mr-1 inline size-[1.05em] -translate-y-px align-middle";

/** The link in a message. Only the computer's owner opens it: a reader sees it, without effect. */
export function ComputerScreenLink(props: ComputerScreenLinkProps) {
  return useChatAccess().readOnly ? (
    <span className="wrap-anywhere text-left font-medium text-muted-foreground" title="The screen of one of the chat owner's computers. Only the owner can see it and take it over.">
      <MousePointerClick aria-hidden className={ICON} />
      {props.children}
    </span>
  ) : (
    <OwnerLink {...props} />
  );
}
function OwnerLink({ computer, children }: ComputerScreenLinkProps) {
  return (
    <a {...useScreenPage(computer, true)} className="wrap-anywhere text-left font-medium text-primary underline" title={`Watch ${computer}’s screen, and take it over`}>
      <MousePointerClick aria-hidden className={ICON} />
      {children}
    </a>
  );
}

/** The mark of a worker whose screen agents can use, as the way to it. */
export function ComputerScreenMark({ computer, className, onNavigate, children }: { computer: string; className?: string; onNavigate?: () => void; children: ReactNode }) {
  const name = `Watch ${computer}’s screen, and take it over`;
  return (
    <a {...useScreenPage(computer, false, onNavigate)} aria-label={name} title={`${name}. Agents can use it too.`} className={cn(className)}>
      {children}
    </a>
  );
}
