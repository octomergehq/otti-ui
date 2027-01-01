/**
 * One menu for the list's rows: a `DropdownMenu` on desktop, with Radix's keyboard support, and a sheet from the bottom
 * on a phone, where the sidebar is the whole screen and a dropdown would be cramped. Items, captions, separators,
 * choices side by side and submenus are written once (`MenuItem`, `MenuCaption`, `MenuSeparator`, `MenuSegments`,
 * `MenuSub`) and render as the surface they are in. A disabled item says why, in the menu: its reason stands under its
 * label, in the menu's quiet tone, never as a tooltip.
 *
 * A list's rows mount their menu only while it shows (`useMenuMount`): until then a row has a plain button
 * (`MenuButton`), so a row is a few elements, without the sheet's listeners or the menu's hooks.
 */
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode, type RefObject } from "react";
import { useRouter } from "@richie-router/react";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import { ChevronDown, ChevronRight, MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  dropKeyWhileClosing,
} from "@/components/ui/dropdown-menu";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { scrollIntoScroller } from "@/lib/scroll";
import { cn } from "@/lib/utils";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { coarsePointer } from "@/app/takeover/device";
import { HOVER_BUTTON } from "./row-parts";

/** How long a closed menu stays mounted: its exit (the sheet's slide takes half a second). */
const MENU_EXIT_MS = 700;
/** How long Radix's typeahead takes the next letter as the same word's. */
const TYPEAHEAD_MS = 1000;

/**
 * Whether a row's menu is mounted: from when it opens until it is closed and holds nothing open (its dialogs, work
 * it started, which it reports with `setActive`), and its exit has played.
 */
export function useMenuMount(open: boolean) {
  const [active, setActive] = useState(false);
  const [held, setHeld] = useState(open);
  const busy = open || active;
  useEffect(() => {
    if (busy) {
      setHeld(true);
      return;
    }
    const timer = window.setTimeout(() => setHeld(false), MENU_EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [busy]);
  return { mounted: busy || held, setActive };
}

/** Whether something has the focus: not the page's body, where a menu leaves it as it goes. */
export const focusTaken = () => !!document.activeElement && document.activeElement !== document.body;

/**
 * Gives the focus back to the row a menu was opened on: to its menu button where that shows (`button`: a phone's sheet),
 * else to the row. In the sidebar's list that is its tab stop: the row or, once it left its place, the one now there
 * (keyboard-place.ts).
 */
function focusRow(row: HTMLElement, list: HTMLElement | null, button: boolean) {
  const target = (button ? row.querySelector<HTMLElement>("[data-row-menu-button]") : null) ?? list?.querySelector<HTMLElement>('[data-list-row][tabindex="0"]') ?? row;
  target.focus({ preventScroll: true });
  scrollIntoScroller(target, "nearest");
}

/** While a dialog that a menu's item opened elsewhere (the app's shell hosts it) has the focus: once it goes, `back` gives
 * the focus back as the menu would have, unless something else has it by then or a page opened. */
function afterDialog(trigger: HTMLElement | null, path: string, back: () => void) {
  const dialog = document.activeElement?.closest<HTMLElement>("[role=dialog],[role=alertdialog]");
  // One the menu is in stays; one that isn't the body's own child would go unseen.
  if (!dialog || dialog.contains(trigger) || dialog.parentElement !== document.body) return;
  const gone = new MutationObserver(() => {
    if (dialog.isConnected) return;
    gone.disconnect();
    // After what the dialog itself does with the focus as it goes.
    window.setTimeout(() => {
      if (window.location.pathname !== path) return;
      if (focusTaken()) afterDialog(trigger, path, back);
      else back();
    }, 50);
  });
  gone.observe(document.body, { childList: true });
}

/**
 * The rows that don't take the focus back from their closed menu: the mouse closed it, or its chosen item opened a page.
 * What is typed next isn't meant for the row, and would be its own keys, whose E archives its session. `RowMenu` decides
 * it as it closes, for `useRowMenu` too.
 */
const rowsLeft = new WeakSet<Element>();

/**
 * A list row's menu: open or closed (the row's button, its menu key), mounted while it shows or holds something
 * open (`useMenuMount`). As it closes, it gives the focus back to the row, or a sheet to its trigger (`RowMenu`). Once
 * it leaves, its plain button replaces that trigger, so the focus goes on to it where it shows (a phone), else to the
 * row (`row`), as after a dialog the menu opened; not to a row left behind (`rowsLeft`).
 */
export function useRowMenu(row: RefObject<HTMLElement | null>) {
  const [open, setOpen] = useState(false);
  const { mounted, setActive } = useMenuMount(open);
  const onOpenChange = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (next && row.current) rowsLeft.delete(row.current);
    },
    [row],
  );
  const wasMounted = useRef(mounted);
  useLayoutEffect(() => {
    const element = row.current;
    if (wasMounted.current && !mounted && element?.isConnected && !focusTaken() && !rowsLeft.has(element)) {
      // On desktop the button is hidden (`visibility`) unless the row is pointed at, and a hidden button takes no focus.
      const button = element.querySelector<HTMLElement>("[data-row-menu-button]");
      (button && getComputedStyle(button).visibility === "visible" ? button : element).focus({ preventScroll: true });
    }
    wasMounted.current = mounted;
  }, [mounted, row]);
  return { open, onOpenChange, mounted, setActive };
}

/**
 * A row's menu button while its menu isn't mounted: it looks and reads as the menu's own trigger, and a click (or
 * the row's menu key) opens the menu, which mounts with its trigger in its place.
 */
export function MenuButton({ label, title, onOpen, className }: { label: string; title?: string; onOpen: () => void; className?: string }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={false}
      title={title}
      data-row-menu-button=""
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      className={cn(HOVER_BUTTON, className)}
    >
      <MoreHorizontal />
    </button>
  );
}

/** Where a menu renders, and how its items close it: a link an item follows in place (`MenuItem`'s `href`) prevents the
 * click Radix's dropdown would close on, so it closes the menu itself. */
type Surface = { kind: "dropdown"; close?: () => void } | { kind: "sheet"; close: () => void };
const SurfaceContext = createContext<Surface>({ kind: "dropdown" });

/** The surface the menu around renders as. */
export function useMenuSurface(): Surface["kind"] {
  return useContext(SurfaceContext).kind;
}

/**
 * Whether a menu or popover gives the focus back to its trigger when it closes: after a keyboard close (Enter on an
 * item, Escape), as Radix does, so that a keyboard user goes on from the trigger, its ring showing; after a pointer
 * choice or a click outside, not, so that the trigger shows no ring the pointer didn't ask for (the head's
 * triggers: the ring is the keyboard's), and takes none of the keys typed next: a space would open the menu again. A
 * choice with neither, as assistive technology makes it, counts as the keyboard's. Spread `content` on the Radix
 * content, pass `onCloseAutoFocus` to it, and call `opened` when it opens.
 */
export function useKeyboardFocusBack() {
  const last = useRef<"pointer" | "keyboard">("keyboard");
  return useMemo(() => {
    const pointer = () => {
      last.current = "pointer";
    };
    const byPointer = () => last.current === "pointer";
    return {
      opened: () => {
        last.current = "keyboard";
      },
      content: {
        onPointerDownCapture: pointer,
        // Pressed on the trigger, released on an item.
        onPointerUpCapture: pointer,
        onKeyDownCapture: () => {
          last.current = "keyboard";
        },
        onPointerDownOutside: pointer,
      },
      /** Whether the pointer closed it. */
      byPointer,
      onCloseAutoFocus: (event: Event) => {
        if (byPointer()) event.preventDefault();
      },
    };
  }, []);
}

/**
 * A row's menu. `sheet` (default: on a phone) opens it from the bottom. `onCloseAutoFocus` is the menu's, as Radix has
 * it: a dialog opened from an item takes the focus instead of the trigger. What a chosen item opened keeps the focus it
 * took, and a dialog of the app's shell gives it back once it is closed (`afterDialog`). Else, after a keyboard close, a
 * row's menu gives the focus back to its row, as its button is out of the tab order and hides again with the menu, unless
 * the item opened a page (`rowsLeft`). `focusBack="keyboard"` (the head's menus, the chat's) gives it back to the trigger
 * only after a keyboard close too (`useKeyboardFocusBack`).
 */
export function RowMenu({
  open,
  onOpenChange,
  trigger,
  label,
  children,
  align = "end",
  side,
  contentClassName,
  onCloseAutoFocus,
  modal,
  sheet,
  focusBack = "always",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  /** The menu's name: the sheet's title, read by screen readers. */
  label: string;
  children: ReactNode;
  align?: "start" | "center" | "end";
  side?: "top" | "right" | "bottom" | "left";
  contentClassName?: string;
  onCloseAutoFocus?: ComponentProps<typeof DropdownMenuContent>["onCloseAutoFocus"];
  modal?: boolean;
  sheet?: boolean;
  focusBack?: "always" | "keyboard";
}) {
  const phone = useSidebarLayout() === "phone";
  const sheeted = sheet ?? phone;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const keyboardFocusBack = useKeyboardFocusBack();
  const keyboardOnly = focusBack === "keyboard";
  const openedOn = useRef("");
  useEffect(() => {
    if (!open) return;
    openedOn.current = window.location.pathname;
    keyboardFocusBack.opened();
  }, [open, keyboardFocusBack]);
  /** The menu goes: whether the focus goes back, and to which row (none: to the trigger). */
  const goes = (event: Event) => {
    onCloseAutoFocus?.(event);
    const trigger = triggerRef.current;
    const row = trigger?.closest<HTMLElement>("[data-list-row]") ?? null;
    const list = row?.closest<HTMLElement>("[data-list-surface]") ?? null;
    const taken = focusTaken();
    const openedPage = !taken && (event.defaultPrevented || window.location.pathname !== openedOn.current);
    // Closed with the mouse, also for when a dialog it opened closes. A touch screen counts as the keyboard: its screen
    // reader goes on from the row.
    const byMouse = keyboardFocusBack.byPointer() && !coarsePointer();
    if (row && (openedPage || byMouse)) rowsLeft.add(row);
    if (taken && !byMouse) afterDialog(trigger, openedOn.current, () => (row ? focusRow(row, list, sheeted) : trigger?.focus({ preventScroll: true })));
    if (taken || (row && (openedPage || byMouse))) event.preventDefault();
    return { back: !event.defaultPrevented, row, list };
  };
  const dropdown = useMemo<Surface>(() => ({ kind: "dropdown", close: () => onOpenChange(false) }), [onOpenChange]);
  if (sheeted)
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerTrigger asChild ref={triggerRef}>
          {trigger}
        </DrawerTrigger>
        {/* The sheet goes once it has slid down: by then a dialog opened from an item has the focus, and the keyboard that
            came with it. */}
        <DrawerContent onKeyDownCapture={dropKeyWhileClosing} onCloseAutoFocus={goes}>
          <DrawerTitle className="sr-only">{label}</DrawerTitle>
          <DrawerDescription className="sr-only">{label}</DrawerDescription>
          <SurfaceContext.Provider value={{ kind: "sheet", close: () => onOpenChange(false) }}>
            <div role="menu" aria-label={label} className="max-h-[70dvh] overflow-y-auto px-2 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {children}
            </div>
          </SurfaceContext.Provider>
        </DrawerContent>
      </Drawer>
    );
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange} modal={modal}>
      <DropdownMenuTrigger asChild ref={triggerRef}>
        {trigger}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        side={side}
        collisionPadding={8}
        aria-label={label}
        className={cn("w-72 max-w-[calc(100vw-1rem)]", contentClassName)}
        {...keyboardFocusBack.content}
        onCloseAutoFocus={(event) => {
          const { back, row, list } = goes(event);
          if (!back) return;
          if (row) {
            event.preventDefault();
            focusRow(row, list, false);
          } else if (keyboardOnly) keyboardFocusBack.onCloseAutoFocus(event);
        }}
      >
        <SurfaceContext.Provider value={dropdown}>{children}</SurfaceContext.Provider>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A sheet's item: a whole-width button, tall enough for a finger. */
const SHEET_ITEM =
  "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-left text-[15px] transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:cursor-default disabled:hover:bg-transparent [&_svg]:size-4 [&_svg]:shrink-0 [&_svg:not([class*='text-'])]:text-muted-foreground";
const DROPDOWN_REASON = "data-[disabled]:opacity-100 data-[disabled]:text-muted-foreground";

/**
 * An item. `reason` disables it and says why under its label; `hint` says more about an enabled one. `href` makes it
 * a link (in a new tab with `external`), which keeps the browser's own ways of opening it; an app's page opens in
 * place on a plain click, as `AppLink` does, and runs `onSelect` as a chosen item does. `shortcut` is a key that
 * chooses it while its menu has the focus (Archive chat's E), shown at its end; on a phone's sheet, which no keyboard
 * reaches, neither. `keys` is the page's shortcut that does the same outside the menu (Search chat's ⌘⇧F): shown at
 * its end too, and named for assistive technology (`label` as the keyboard writes it, `aria` as `aria-keyshortcuts`
 * does). `stay` keeps the menu open as it is chosen: what it does shows in the menu.
 */
export function MenuItem({
  icon,
  children,
  hint,
  reason,
  disabled,
  destructive,
  onSelect,
  href,
  external,
  shortcut,
  keys,
  stay = false,
  className,
}: {
  icon?: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  reason?: string | null;
  disabled?: boolean;
  destructive?: boolean;
  onSelect?: () => void;
  href?: string;
  external?: boolean;
  shortcut?: string;
  keys?: { label: string; aria: string };
  stay?: boolean;
  className?: string;
}) {
  const surface = useContext(SurfaceContext);
  const router = useRouter();
  const off = disabled || !!reason;
  const item = useRef<HTMLDivElement>(null);
  const select = useRef(onSelect);
  select.current = onSelect;
  // The key chooses the item from anywhere in its open menu, before Radix's typeahead sees it; in a word being typed ("move",
  // for Move to folder) it is a letter of that word.
  const lastLetter = useRef(-Infinity);
  useEffect(() => {
    if (!shortcut || off || surface.kind !== "dropdown") return;
    const menu = item.current?.closest<HTMLElement>("[role=menu]");
    if (!menu) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const letter = event.key.length === 1 && event.key !== " ";
      const inWord = letter && event.timeStamp - lastLetter.current < TYPEAHEAD_MS;
      if (letter) lastLetter.current = event.timeStamp;
      if (inWord || event.key.toLowerCase() !== shortcut.toLowerCase()) return;
      event.preventDefault();
      event.stopPropagation();
      surface.close?.();
      select.current?.();
    };
    menu.addEventListener("keydown", onKey, true);
    return () => menu.removeEventListener("keydown", onKey, true);
  }, [shortcut, off, surface]);
  // An app's page opens in place; a modified click is the browser's (a new tab or window). Followed in place, the item
  // is chosen: neither Radix (the click's default is prevented) nor the sheet runs `onSelect` then.
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    if (external || !href || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    select.current?.();
    router.history.push(href);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };
  const body = (
    <>
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block">{children}</span>
        {reason || hint ? <span className={cn("block text-xs leading-4", off ? "" : "text-muted-foreground")}>{reason ?? hint}</span> : null}
      </span>
    </>
  );
  const twoLines = !!(reason || hint);
  if (surface.kind === "sheet") {
    const classes = cn(SHEET_ITEM, off && "text-muted-foreground", destructive && !off && "text-destructive [&_svg]:!text-destructive", className);
    if (href && !off)
      return (
        <a
          role="menuitem"
          href={href}
          target={external ? "_blank" : undefined}
          rel={external ? "noreferrer noopener" : undefined}
          className={classes}
          onClick={(event) => {
            surface.close();
            follow(event);
          }}
        >
          {body}
        </a>
      );
    return (
      <button
        type="button"
        role="menuitem"
        disabled={off}
        aria-disabled={off || undefined}
        className={classes}
        onClick={() => {
          if (!stay) surface.close();
          onSelect?.();
        }}
      >
        {body}
      </button>
    );
  }
  const classes = cn(twoLines && "items-start [&>svg]:mt-0.5", DROPDOWN_REASON, className);
  if (href && !off)
    return (
      <DropdownMenuItem asChild variant={destructive ? "destructive" : undefined} className={classes} onSelect={onSelect}>
        <a
          href={href}
          target={external ? "_blank" : undefined}
          rel={external ? "noreferrer noopener" : undefined}
          onClick={(event) => {
            // Followed in place, the click no longer selects the item (Radix closes on a click whose default is
            // left alone), so the menu closes here; a menu that can't be closed so lets the browser follow it.
            if (!surface.close) return;
            follow(event);
            if (event.defaultPrevented) surface.close();
          }}
        >
          {body}
        </a>
      </DropdownMenuItem>
    );
  // A disabled item is grey, and so is its reason, also a destructive one: a red reason reads as an error.
  return (
    <DropdownMenuItem
      ref={item}
      disabled={off}
      variant={destructive && !off ? "destructive" : undefined}
      className={classes}
      onSelect={(event) => {
        if (stay) event.preventDefault();
        onSelect?.();
      }}
      aria-keyshortcuts={off ? undefined : shortcut ? shortcut.toUpperCase() : keys?.aria}
    >
      {body}
      {shortcut || keys ? (
        <kbd aria-hidden="true" className={cn("ml-auto shrink-0 rounded border border-border px-1 font-mono text-[10.5px] leading-4 text-muted-foreground", twoLines && "mt-0.5")}>
          {shortcut ? shortcut.toUpperCase() : keys?.label}
        </kbd>
      ) : null}
    </DropdownMenuItem>
  );
}

/** A caption over a group of items: "Branch …/806-teammates-sh", "For everyone in Acme". */
export function MenuCaption({ children, className }: { children: ReactNode; className?: string }) {
  const surface = useContext(SurfaceContext);
  const classes = cn("flex min-w-0 items-baseline gap-1.5 px-2 pt-1.5 pb-1 text-[11px] font-medium text-muted-foreground", className);
  if (surface.kind === "sheet") return <div className={cn(classes, "px-3 pt-2")}>{children}</div>;
  return <DropdownMenuLabel className={classes}>{children}</DropdownMenuLabel>;
}

export function MenuSeparator() {
  const surface = useContext(SurfaceContext);
  if (surface.kind === "sheet") return <div role="separator" className="my-1 h-px bg-border" />;
  return <DropdownMenuSeparator />;
}

/**
 * A submenu: a dropdown's sub-menu, or a section of the menu that opens in place, in a sheet and in a dropdown on a phone, which has
 * no room for a second menu beside it. `count` follows the label.
 * `contentClassName` sizes the dropdown's sub-menu (the sub-agents' is wider, `subagent-list.tsx`). `describedBy`: the IDs
 * of the text in it, which assistive technology then reads with its name: a menu's keyboard reaches its items alone.
 */
export function MenuSub({
  icon,
  label,
  children,
  disabled,
  contentClassName,
  describedBy,
}: {
  icon?: ReactNode;
  label: ReactNode;
  children: ReactNode;
  disabled?: boolean;
  contentClassName?: string;
  describedBy?: string;
}) {
  const surface = useContext(SurfaceContext);
  const phone = useSidebarLayout() === "phone";
  const [open, setOpen] = useState(false);
  const id = useId();
  if (surface.kind === "sheet" || phone) {
    const toggle = () => setOpen((value) => !value);
    const words = (
      <>
        {icon}
        <span className="min-w-0 flex-1">{label}</span>
        {open ? <ChevronDown /> : <ChevronRight />}
      </>
    );
    return (
      <div>
        {surface.kind === "sheet" ? (
          <button type="button" role="menuitem" aria-expanded={open} aria-controls={id} disabled={disabled} className={SHEET_ITEM} onClick={toggle}>
            {words}
          </button>
        ) : (
          <DropdownMenuItem
            aria-expanded={open}
            aria-controls={id}
            disabled={disabled}
            onSelect={(event) => {
              event.preventDefault();
              toggle();
            }}
          >
            {words}
          </DropdownMenuItem>
        )}
        {open ? (
          <div id={id} role="group" className="ml-4 border-l border-border pl-2">
            {children}
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger disabled={disabled}>
        {icon}
        <span className="min-w-0 flex-1">{label}</span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent collisionPadding={8} aria-describedby={describedBy} className={cn("max-h-80 w-64 overflow-y-auto", contentClassName)}>
        {children}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/**
 * Choices side by side, one of them on (the range of Details' timeline). Choosing one keeps the menu open, as what it
 * changes is in the menu. Up and Down move along them as along items: Left closes a submenu.
 */
export function MenuSegments<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (value: T) => void; options: ReadonlyArray<{ id: T; label: string; title?: string }> }) {
  const surface = useContext(SurfaceContext);
  const frame = "inline-flex h-6 shrink-0 overflow-hidden rounded-md border border-border text-[11px] touch:h-9 touch:text-[13px]";
  const segment = (on: boolean) =>
    cn(
      "inline-flex cursor-pointer select-none items-center px-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 touch:px-3 [&+*]:border-l [&+*]:border-border",
      on ? "bg-muted font-medium text-foreground" : "text-slate-600 hover:text-foreground dark:text-slate-300",
    );
  if (surface.kind === "sheet")
    return (
      <div role="group" aria-label={label} className={frame}>
        {options.map((option) => (
          <button key={option.id} type="button" role="menuitemradio" aria-checked={value === option.id} title={option.title} onClick={() => onChange(option.id)} className={segment(value === option.id)}>
            {option.label}
          </button>
        ))}
      </div>
    );
  return (
    <DropdownMenuPrimitive.RadioGroup aria-label={label} value={value} onValueChange={(next) => onChange(next as T)} className={frame}>
      {options.map((option) => (
        <DropdownMenuPrimitive.RadioItem key={option.id} value={option.id} title={option.title} onSelect={(event) => event.preventDefault()} className={segment(value === option.id)}>
          {option.label}
        </DropdownMenuPrimitive.RadioItem>
      ))}
    </DropdownMenuPrimitive.RadioGroup>
  );
}

/** Items laid out side by side: the branch's Code, Git and Shell. */
export function MenuRow({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-3 gap-1 px-1 pt-0.5 pb-1">{children}</div>;
}

/** One of a `MenuRow`'s items: its icon over, or beside, its label in an outlined box. */
export function MenuTile({ icon, children, href, onSelect, reason }: { icon: ReactNode; children: ReactNode; href?: string; onSelect?: () => void; reason?: string | null }) {
  const surface = useContext(SurfaceContext);
  const classes =
    "flex h-8 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border px-1 text-xs text-foreground transition-colors hover:bg-muted focus:bg-muted focus-visible:outline-none data-[disabled]:cursor-default data-[disabled]:text-muted-foreground [&_svg]:size-3.5 [&_svg]:shrink-0";
  if (surface.kind === "sheet") {
    if (href && !reason)
      return (
        <a role="menuitem" href={href} className={cn(classes, "h-11")} onClick={() => surface.close()} title={reason ?? undefined}>
          {icon}
          <span className="truncate">{children}</span>
        </a>
      );
    return (
      <button type="button" role="menuitem" disabled={!!reason} data-disabled={reason ? "" : undefined} title={reason ?? undefined} className={cn(classes, "h-11")} onClick={() => {
        surface.close();
        onSelect?.();
      }}>
        {icon}
        <span className="truncate">{children}</span>
      </button>
    );
  }
  if (href && !reason)
    return (
      <DropdownMenuItem asChild onSelect={onSelect} className={cn(classes, "px-1 py-0")}>
        <a href={href}>
          {icon}
          <span className="truncate">{children}</span>
        </a>
      </DropdownMenuItem>
    );
  return (
    <DropdownMenuItem disabled={!!reason} onSelect={onSelect} className={cn(classes, "px-1 py-0 data-[disabled]:opacity-100")}>
      {icon}
      <span className="truncate">{children}</span>
    </DropdownMenuItem>
  );
}
