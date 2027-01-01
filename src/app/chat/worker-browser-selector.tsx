/**
 * Where the agent works, as the composer shows it: the worker and the chat's browser.
 *
 * A box wide enough shows two chips side by side, each with its own menu (worker-selector.tsx,
 * browser-selector.tsx). A narrow one (below 400px, as on a phone) shows one chip: the worker's name, without its
 * machine icon or chevron, then the browser's icon with its state's dot. It opens one menu with a section for each,
 * the worker first, as on the chip: the worker's rows, the remotes and Add worker or remote, then the browser the
 * chat uses, the other browsers with Use, and Connect a browser. Each section does what its own menu does, and the menu
 * scrolls as a whole. Which of the two shows follows the composer's width (its `composer` container), as its other
 * short chips do; a menu whose chip goes away as the width crosses 400px, such as a phone turned with it open,
 * closes.
 *
 * While the worker can't change (the composer sends, the chat moves to another worker, its worker is being repaired),
 * the one chip still opens its menu for the browser: the worker section then lists the machines without choosing one,
 * and says so, with why where the caller knows it (`lockedReason`).
 */
import { useEffect, useId, useState, type ReactNode } from "react";
import { AppWindow, Loader2, Monitor, type LucideIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { BrowserChipIcon, BrowserMenuPopover, useBrowserMenu, type BrowserMenuOptions } from "./browser-selector";
import { usePopoverRoom } from "./popover-room";
import { focusWorker, WORKER_LOCKED_TITLE, WorkerChipDot, WorkerMenuPopover, useWorkerMenu, type WorkerMenuLock, type WorkerMenuOptions } from "./worker-selector";

/** Which menu is open: the worker's or the browser's (two chips), or the one for both (one chip). */
type OpenMenu = "worker" | "browser" | "both" | null;

/** A section of the menu for both: a heading with its icon, and `hint` after it. */
function MenuSection({ label, icon: Icon, hint, children }: { label: string; icon: LucideIcon; hint?: string | null; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex shrink-0 flex-col">
      <h3 id={id} className="flex min-w-0 items-center gap-1 px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
        <Icon aria-hidden className="size-3 shrink-0" />
        {label}
        {hint ? <span className="min-w-0 truncate text-[10.5px] font-normal normal-case tracking-normal">· {hint}</span> : null}
      </h3>
      {children}
    </div>
  );
}

export function WorkerBrowserSelector({
  worker,
  browser,
  className,
}: {
  worker: WorkerMenuOptions & WorkerMenuLock;
  browser: BrowserMenuOptions & { disabled?: boolean };
  className?: string;
}) {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const close = () => setOpenMenu(null);
  const workerMenu = useWorkerMenu(worker, openMenu === "worker" || openMenu === "both", close);
  const browserMenu = useBrowserMenu(browser, openMenu === "browser" || openMenu === "both", close);
  const room = usePopoverRoom(openMenu === "both");
  const workerDisabled = worker.disabled;
  const workerLockedReason = workerDisabled ? (worker.lockedReason ?? null) : null;
  const browserDisabled = browser.disabled ?? false;
  /** A menu's open state, as its popover changes it: closing one that isn't open (another chip took over) changes nothing. */
  const toggle = (menu: Exclude<OpenMenu, null>) => (next: boolean) => setOpenMenu((current) => (next ? menu : current === menu ? null : current));

  // The one chip shows only in a narrow box, the two chips otherwise: when the box's width crosses 400px with a menu
  // open, the menu's chip goes away, so the menu closes rather than stay open at nothing.
  useEffect(() => {
    const chip = room.anchorRef.current;
    if (!openMenu || !chip) return;
    const observer = new ResizeObserver(() => {
      const narrow = chip.offsetWidth > 0;
      if ((openMenu === "both") !== narrow) setOpenMenu(null);
    });
    observer.observe(chip);
    return () => observer.disconnect();
  }, [openMenu, room.anchorRef]);

  const { chip: workerChip } = workerMenu;
  const { chip: browserChip } = browserMenu;
  return (
    <div className={cn("flex items-center gap-1", className)}>
      {/* A box wide enough: two chips, each with its own menu. */}
      <WorkerMenuPopover
        menu={workerMenu}
        open={openMenu === "worker"}
        onOpenChange={toggle("worker")}
        disabled={workerDisabled}
        lockedReason={workerLockedReason}
        className="min-w-0 max-w-full @max-[400px]/composer:hidden"
      />
      <BrowserMenuPopover menu={browserMenu} open={openMenu === "browser"} onOpenChange={toggle("browser")} disabled={browserDisabled} className="@max-[400px]/composer:hidden" />

      {/* A narrow box: one chip and one menu for both. */}
      <Popover
        open={openMenu === "both"}
        onOpenChange={(next) => {
          toggle("both")(next);
          if (next) workerMenu.refresh();
        }}
      >
        <PopoverTrigger asChild ref={room.anchorRef}>
          <button
            type="button"
            disabled={workerDisabled && browserDisabled}
            aria-label={`Worker and browser: ${workerChip.ariaLabel}; browser ${browserChip.name ? `${browserChip.name}, ` : ""}${browserChip.statusText}`}
            title={workerDisabled && browserDisabled ? (workerLockedReason ?? WORKER_LOCKED_TITLE) : `${workerChip.title} · Browser: ${browserChip.title}`}
            className={cn(
              "hidden h-6 min-w-0 max-w-full items-center gap-1 rounded-md pl-2 text-xs font-medium text-muted-foreground transition-colors @max-[400px]/composer:inline-flex",
              "hover:bg-muted/50 hover:text-foreground data-[state=open]:bg-muted/60 data-[state=open]:text-foreground disabled:cursor-not-allowed disabled:opacity-50",
            )}
          >
            {workerChip.icon ? null : <Loader2 aria-hidden className="h-3.5 w-3.5 shrink-0 animate-spin" />}
            <span className="truncate">{workerChip.label}</span>
            <WorkerChipDot dot={workerChip.dot} />
            <BrowserChipIcon state={browserChip.state} />
          </button>
        </PopoverTrigger>
        {/* Never taller than the room on its side (popover-room.ts); it scrolls as a whole. */}
        <PopoverContent
          align="start"
          side="top"
          collisionPadding={room.collisionPadding}
          aria-label="Worker and browser"
          onOpenAutoFocus={focusWorker}
          className="flex max-h-[var(--radix-popover-content-available-height)] w-[324px] max-w-[calc(100vw-1rem)] flex-col overflow-y-auto overscroll-contain p-1"
        >
          <MenuSection label="Worker" icon={Monitor} hint={workerDisabled ? "can't change right now" : null}>
            {workerLockedReason ? <p className="px-2.5 pb-1 text-[11px] leading-[15px] text-muted-foreground">{workerLockedReason}</p> : null}
            {workerMenu.content("section", { readOnly: workerDisabled })}
          </MenuSection>
          <div className="-mx-1 my-1 h-px shrink-0 bg-border" />
          <MenuSection label="Browser" icon={AppWindow} hint={browserDisabled ? "can't change right now" : null}>
            {browserMenu.content("section", { readOnly: browserDisabled })}
          </MenuSection>
        </PopoverContent>
      </Popover>
      {workerMenu.dialogs}
      {browserMenu.dialogs}
    </div>
  );
}
