/**
 * The windows of a tab's takeover: the tab, and those that it opened, such as
 * a sign-in's pop-up. The picture goes to a new one and back by itself. With
 * more than one open, this menu lists them, to go back to the tab meanwhile or
 * to close one that doesn't close itself.
 */
import type { ReactNode } from "react";
import { Check, Loader2, X } from "lucide-react";
import type { TakeoverWindows } from "@ricsam/r5d-api/browser-takeover-protocol";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";

/** What the page calls a tab's site: its host, or the address where it has none. */
export function siteOf(address: string): string {
  try {
    return address ? new URL(address).host || address : "";
  } catch {
    return address;
  }
}

/** A tab's title, or nothing where the page gave none: Chrome then names it by its whole address, which during a sign-in
 * is long and says things that belong on no screen. */
export function titleOf(title: string | null | undefined, address: string): string {
  const bare = (title ?? "").replace(/^(https?:\/\/)?(www\.)?/i, ""), site = siteOf(address).replace(/^www\./, "");
  return title === address || (site && bare.startsWith(site) && /^([/?#]|$)/.test(bare.slice(site.length))) ? "" : (title ?? "");
}
/** What a window is called until its page has a title. */
export const UNTITLED_WINDOW = "New window";

export function WindowsMenu({
  tabId,
  windows: { open, shown },
  onShow,
  onCloseWindow,
  onCloseAutoFocus,
}: {
  /** The tab that was taken over, which an agent may need: it can't be closed here. */
  tabId: string;
  windows: TakeoverWindows;
  onShow: (tabId: string) => void;
  onCloseWindow: (tabId: string) => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  if (open.length < 2) return null;
  const label = `${open.length} windows are open`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" className="text-neutral-200 hover:bg-white/10 hover:text-white" aria-label={label} title={label}>
          <span aria-hidden className="flex h-4 min-w-4 items-center justify-center rounded-[5px] border-[1.5px] border-current px-0.5 text-[10px] leading-none font-semibold tabular-nums">
            {open.length}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-1rem)]" onCloseAutoFocus={onCloseAutoFocus}>
        {open.map((window) => (
          <DropdownMenuItem key={window.tabId} role="menuitemradio" aria-checked={window.tabId === shown} onSelect={() => onShow(window.tabId)}>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate">{titleOf(window.title, window.url) || UNTITLED_WINDOW}</span>
              <span className="truncate text-xs text-muted-foreground">{siteOf(window.url)}</span>
            </span>
            {window.tabId === shown ? <Check aria-hidden /> : null}
          </DropdownMenuItem>
        ))}
        {shown !== tabId ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onCloseWindow(shown)}>
              <X aria-hidden /> Close this window
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Something that goes on by itself, over the picture: it takes no taps from it. */
export function StageProgress({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="pointer-events-none absolute inset-x-3 top-3 flex justify-center">
      <span className="flex items-center gap-2 rounded-full bg-neutral-900/95 px-4 py-2 text-sm shadow-xl ring-1 ring-white/20">
        <Loader2 aria-hidden className="size-4 animate-spin opacity-70" /> {children}
      </span>
    </div>
  );
}

/**
 * Which window the picture showed: the stream is asked to go on there. It is kept for as long as the page's tab lasts,
 * since a phone loads a page again that it unloaded meanwhile, for example while a password manager was in front.
 */
const SHOWN_STORAGE_KEY = "otti.browserTakeover.shown";

export function recallShown(tabId: string): string | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(SHOWN_STORAGE_KEY) ?? "null") as { tabId?: unknown; shown?: unknown } | null;
    return kept?.tabId === tabId && typeof kept.shown === "string" ? kept.shown : null;
  } catch {
    // No storage: a page that is loaded again starts with the tab.
    return null;
  }
}
/** `shown`: null, or the tab itself, forgets it. */
export function keepShown(tabId: string, shown: string | null): void {
  try {
    if (shown && shown !== tabId) sessionStorage.setItem(SHOWN_STORAGE_KEY, JSON.stringify({ tabId, shown }));
    else sessionStorage.removeItem(SHOWN_STORAGE_KEY);
  } catch {
    /* As above. */
  }
}
