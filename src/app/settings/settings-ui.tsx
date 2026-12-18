/**
 * Building blocks every Settings page uses, so the pages look and
 * behave alike on a phone and on desktop:
 *
 * - `SettingsPage`: the page's h1, one sentence, and on phones a back link to the index.
 * - `SettingsSection`: an h2 with one sentence and its actions above the content.
 * - `DocsLink`: "Learn more" in the manual, after an explanation's one sentence.
 * - `CompactList` and `ListRow`: about five one-line rows, then Show all, and a
 *   search once a list is long; each row has a status badge and a labelled ⋯ menu.
 * - `ResponsiveSheet`: add and edit forms in a sheet on phones (full screen when
 *   asked) and a dialog on desktop, with focus on the first field.
 * - `useConfirm`: a confirmation that says what happens.
 * - `CopyCommand`: a command that wraps inside its column with its copy button in view.
 *
 * Icon buttons and switches use 44 px touch targets on phones (`TOUCH_*`).
 * Feedback goes to `toast()` (`@/components/ui/toast`), never below a long list.
 */
import { useCallback, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactElement, type ReactNode } from "react";
import { useDocumentTitle } from "@/app/document-title";
import { Link } from "@richie-router/react";
import { ChevronLeft, ChevronRight, ExternalLink, Loader2, MoreHorizontal, Search, XIcon, type LucideIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useSidebarControls } from "@/app/sidebar/sidebar-context";
import { userDocsUrl, type UserDocsPage } from "@/app/user-docs";

/** A 44 px icon button on phones, the usual 36 px on desktop. */
export const TOUCH_ICON_BUTTON = "size-11 md:size-9";
/** A 44 px hit area around a switch without changing how it looks. */
export const TOUCH_SWITCH = "relative after:absolute after:-inset-x-1 after:-inset-y-3 after:content-['']";
/** Buttons in rows and headers: 44 px tall on phones. */
export const TOUCH_BUTTON = "min-h-11 md:min-h-8";

const PHONE_QUERY = "(max-width: 767px)";
function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
/** Below the `md` breakpoint, as the sidebar decides. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE_QUERY).matches, () => false);
}

/** A manual page, or one of its headings, that explains a page or section further. */
export type DocsTarget = { page: UserDocsPage; anchor?: string };

/**
 * "Learn more" in the manual: Settings explains in one sentence and
 * links to the manual for the rest. Opens in a new tab, so the page and any
 * unsaved form stay as they are. `topic` names the link for screen readers,
 * which list a page's links out of context: "Learn more about Secrets".
 */
export function DocsLink({ page, anchor, topic, children = "Learn more" }: DocsTarget & { topic?: string; children?: ReactNode }) {
  return (
    <a
      href={userDocsUrl(page, anchor)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-0.5 whitespace-nowrap font-medium text-primary underline-offset-4 hover:underline focus-visible:underline"
    >
      {children}
      {topic ? <span className="sr-only"> about {topic}</span> : null}
      <ExternalLink aria-hidden className="size-3" />
      <span className="sr-only"> (opens the manual in a new tab)</span>
    </a>
  );
}

/** An explanation's one sentence, then its "Learn more" link about `topic`. */
function Explanation({ description, docs, topic, className }: { description?: ReactNode; docs?: DocsTarget; topic: string; className?: string }) {
  if (!description && !docs) return null;
  return (
    <p className={cn("text-sm text-muted-foreground", className)}>
      {description}
      {description && docs ? " " : null}
      {docs ? <DocsLink {...docs} topic={topic} /> : null}
    </p>
  );
}

/** A page of Settings: an h1 and one sentence; on phones a back link to the index above it. */
export function SettingsPage({
  title,
  description,
  docs,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  /** The manual page that explains this page further. */
  docs?: DocsTarget;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const sidebar = useSidebarControls();
  useDocumentTitle(title);
  return (
    <div className="min-w-0 space-y-8 pb-16">
      <header className="space-y-2">
        {sidebar ? (
          <button
            type="button"
            onClick={() => sidebar.openTab("settings")}
            className={cn("-ml-2 inline-flex cursor-pointer items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground md:hidden", TOUCH_BUTTON)}
          >
            <ChevronLeft aria-hidden className="size-4" />
            Settings
          </button>
        ) : (
          <Link
            to={APP_ROUTE_PATHS.settings}
            className={cn("-ml-2 inline-flex items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground md:hidden", TOUCH_BUTTON)}
          >
            <ChevronLeft aria-hidden className="size-4" />
            Settings
          </Link>
        )}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
        <Explanation description={description} docs={docs} topic={title} className="max-w-2xl" />
      </header>
      {children}
    </div>
  );
}

/** One section of a page: an h2, one sentence and its actions, then the content. */
export function SettingsSection({
  id,
  title,
  description,
  docs,
  actions,
  children,
  className,
}: {
  id?: string;
  title: string;
  description?: ReactNode;
  /** The manual page or heading that explains this section further. */
  docs?: DocsTarget;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const generated = useId();
  const headingId = `${id ?? generated}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} className={cn("min-w-0 scroll-mt-20 space-y-3", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 space-y-1">
          <h2 id={headingId} className="text-base font-semibold">
            {title}
          </h2>
          <Explanation description={description} docs={docs} topic={title} />
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** A bordered surface for settings controls. */
export function SettingsCard({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("min-w-0 rounded-lg border bg-card p-4", className)}>{children}</div>;
}

/** Text for a list or section without entries. */
export function EmptyState({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground", className)}>{children}</p>;
}

export function LoadingState({ label }: { label: string }) {
  return (
    <p role="status" className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
      <Loader2 aria-hidden className="size-4 animate-spin" />
      {label}
    </p>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
      <p>{message}</p>
      {onRetry ? (
        <Button type="button" size="sm" variant="outline" className={TOUCH_BUTTON} onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}

export type StatusTone = "ok" | "warn" | "error" | "info" | "muted";
const TONE_CLASSES: Record<StatusTone, string> = {
  ok: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  warn: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  error: "border-destructive/40 bg-destructive/10 text-destructive",
  info: "border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-300",
  muted: "border-border bg-muted/50 text-muted-foreground",
};
export const STATUS_TEXT_CLASSES: Record<StatusTone, string> = {
  ok: "text-emerald-700 dark:text-emerald-400",
  warn: "text-amber-700 dark:text-amber-300",
  error: "text-destructive",
  info: "text-sky-700 dark:text-sky-300",
  muted: "text-muted-foreground",
};

/** A small status label, such as Ready, In use or Never used. */
export function StatusBadge({ tone = "muted", children, title, className }: { tone?: StatusTone; children: ReactNode; title?: string; className?: string }) {
  return (
    <span title={title} className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-4", TONE_CLASSES[tone], className)}>
      {children}
    </span>
  );
}

export type RowMenuItem = {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  /** A separator before this item. */
  separated?: boolean;
};

/** The labelled ⋯ menu of a row: `label` names the row, as in "Actions for KUBECONFIG". */
export function RowMenu({ label, items, className }: { label: string; items: RowMenuItem[]; className?: string }) {
  if (!items.length) return null;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={label} title={label} className={cn(TOUCH_ICON_BUTTON, "shrink-0 text-muted-foreground", className)}>
          <MoreHorizontal className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {items.map((item) => (
          <MenuEntry key={item.label} item={item} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
function MenuEntry({ item }: { item: RowMenuItem }) {
  const Icon = item.icon;
  return (
    <>
      {item.separated ? <DropdownMenuSeparator /> : null}
      <DropdownMenuItem
        variant={item.destructive ? "destructive" : "default"}
        disabled={item.disabled}
        className="min-h-11 md:min-h-8"
        onSelect={() => item.onSelect()}
      >
        {Icon ? <Icon aria-hidden className="size-4" /> : null}
        {item.label}
      </DropdownMenuItem>
    </>
  );
}

/**
 * One row of a compact list: a title, a status, a few words of detail and a ⋯
 * menu. With `onOpen`, tapping the row opens its details; with `wrapOpen`, a
 * menu or popover of its own.
 */
export function ListRow({
  title,
  subtitle,
  badges,
  leading,
  trailing,
  menu,
  onOpen,
  wrapOpen,
  openLabel,
  className,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  badges?: ReactNode;
  leading?: ReactNode;
  /** Controls before the menu, such as a switch or a button. */
  trailing?: ReactNode;
  menu?: ReactNode;
  onOpen?: () => void;
  /** Makes tapping the row open a popover or menu instead of calling `onOpen`:
   * returns `button`, the row's open button, as its trigger
   * (`<PopoverTrigger asChild>`). */
  wrapOpen?: (button: ReactElement) => ReactNode;
  /** The accessible name of the open action; the title by default. */
  openLabel?: string;
  className?: string;
  /** Content under the row, such as an operation in progress. */
  children?: ReactNode;
}) {
  const opens = !!onOpen || !!wrapOpen;
  const body = (
    <>
      {leading ? <span className="flex shrink-0 items-center">{leading}</span> : null}
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 max-w-full truncate text-sm font-medium">{title}</span>
          {badges}
        </span>
        {subtitle ? <span className="mt-0.5 block min-w-0 truncate text-xs text-muted-foreground">{subtitle}</span> : null}
      </span>
      {opens ? <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/60" /> : null}
    </>
  );
  const button = opens ? (
    <button
      type="button"
      onClick={onOpen}
      aria-label={openLabel}
      className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-md py-2 pr-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {body}
    </button>
  ) : null;
  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex min-h-14 min-w-0 items-center gap-1 pl-3 pr-1">
        {button ? (wrapOpen ? wrapOpen(button) : button) : <div className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 pr-2">{body}</div>}
        {trailing ? <div className="flex shrink-0 items-center gap-1">{trailing}</div> : null}
        {menu}
      </div>
      {children ? <div className="px-3 pb-3">{children}</div> : null}
    </div>
  );
}

/**
 * A list that shows its first `initialCount` items, then Show all (N), with a
 * search once it has more than `searchThreshold` items. Rows come from
 * `renderItem`, usually a `ListRow`.
 */
export function CompactList<T>({
  items,
  label,
  getKey,
  renderItem,
  search,
  initialCount = 5,
  searchThreshold = 10,
  empty,
  toolbar,
  className,
}: {
  items: readonly T[];
  /** The list's accessible name, such as "Secrets". */
  label: string;
  getKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  search?: { placeholder: string; text: (item: T) => string };
  initialCount?: number;
  searchThreshold?: number;
  empty?: ReactNode;
  /** Filters or other controls beside the search. */
  toolbar?: ReactNode;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const searchable = !!search && items.length > searchThreshold;
  const needle = query.trim().toLowerCase();
  const matching = useMemo(
    () => (searchable && needle ? items.filter((item) => search!.text(item).toLowerCase().includes(needle)) : items),
    [items, needle, search, searchable],
  );
  const shown = expanded || needle ? matching : matching.slice(0, initialCount);
  const hidden = matching.length - shown.length;
  return (
    <div className={cn("min-w-0 space-y-2", className)}>
      {searchable || toolbar ? (
        <div className="flex flex-wrap items-center gap-2">
          {searchable ? (
            <label className="relative min-w-0 flex-1 basis-48">
              <span className="sr-only">Search {label.toLowerCase()}</span>
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={search!.placeholder} className="h-11 pl-9 md:h-9" />
            </label>
          ) : null}
          {toolbar}
        </div>
      ) : null}
      {items.length === 0 ? (
        (empty ?? null)
      ) : matching.length === 0 ? (
        <EmptyState>No {label.toLowerCase()} match “{query.trim()}”.</EmptyState>
      ) : (
        <ul aria-label={label} className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
          {shown.map((item) => (
            <li key={getKey(item)} className="min-w-0">
              {renderItem(item)}
            </li>
          ))}
        </ul>
      )}
      {hidden > 0 ? (
        <Button type="button" variant="ghost" className={cn("w-full text-muted-foreground", TOUCH_BUTTON)} onClick={() => setExpanded(true)}>
          Show all ({matching.length})
        </Button>
      ) : expanded && !needle && matching.length > initialCount ? (
        <Button type="button" variant="ghost" className={cn("w-full text-muted-foreground", TOUCH_BUTTON)} onClick={() => setExpanded(false)}>
          Show fewer
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Radix returns focus to a dialog's trigger, and these dialogs have none: they
 * open from menus and buttons. Remember what had focus when one opened and
 * return focus there when it closes. A menu may not have unmounted yet: its
 * aria-labelledby identifies the persistent trigger, not the transient item.
 */
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: () => {
      const active = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
      const menu = active?.closest('[role="menu"]');
      const trigger = menu?.getAttribute("aria-labelledby")?.split(/\s+/)
        .map((id) => document.getElementById(id))
        .find((element) => element?.getAttribute("aria-haspopup") === "menu");
      opener.current = trigger ?? active;
    },
    onCloseAutoFocus: (event: Event) => {
      const target = opener.current;
      opener.current = null;
      if (!target?.isConnected) return;
      event.preventDefault();
      target.focus();
    },
  };
}

/**
 * Add and edit forms: a sheet from the bottom on phones (the whole screen with
 * `fullScreen`) and a dialog on desktop. Focus moves to the first field, and
 * back to what opened the sheet when it closes.
 */
export function ResponsiveSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  fullScreen = false,
  wide = false,
  dismissible = true,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** Actions that stay at the bottom, such as Save and Cancel. */
  footer?: ReactNode;
  /** The whole screen on phones; a large dialog on desktop. */
  fullScreen?: boolean;
  wide?: boolean;
  /** False while a save is in flight: Escape and the overlay keep it open. */
  dismissible?: boolean;
}) {
  const phone = useIsPhone();
  const returnFocus = useReturnFocus();
  const keep = (event: Event) => {
    if (!dismissible) event.preventDefault();
  };
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => (next || dismissible ? onOpenChange(next) : undefined)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          onEscapeKeyDown={keep}
          onPointerDownOutside={keep}
          onInteractOutside={keep}
          onOpenAutoFocus={returnFocus.onOpenAutoFocus}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
          className={cn(
            "fixed z-50 flex flex-col bg-background shadow-lg outline-none",
            phone
              ? fullScreen
                ? "inset-0 h-[100dvh] data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom"
                : "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-xl border-t data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom"
              : cn(
                  "left-1/2 top-1/2 max-h-[min(88dvh,56rem)] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-lg border data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
                  fullScreen ? "max-w-4xl" : wide ? "max-w-2xl" : "max-w-lg",
                ),
          )}
        >
          <div className="flex shrink-0 items-start gap-3 border-b py-3 pl-4 pr-14 md:py-4 md:pl-6">
            <div className="min-w-0 flex-1 space-y-1">
              <DialogPrimitive.Title className="text-base font-semibold">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="text-sm text-muted-foreground">{description}</DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
              )}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 md:px-6">{children}</div>
          {footer ? (
            <div className="flex shrink-0 flex-col-reverse gap-2 border-t px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end md:px-6">
              {footer}
            </div>
          ) : null}
          {/* After the content, so opening the sheet focuses its first field, not Close. */}
          <DialogPrimitive.Close asChild>
            <Button type="button" variant="ghost" size="icon" aria-label="Close" disabled={!dismissible} className={cn(TOUCH_ICON_BUTTON, "absolute right-2 top-1.5 md:right-3 md:top-3")}>
              <XIcon className="size-5" />
            </Button>
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export type ConfirmOptions = {
  title: string;
  /** What happens, including what cannot be undone. */
  description: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  cancelLabel?: string;
};

/**
 * Ask before an action: `if (await confirm({...})) …`. Render `dialog` once in
 * the component that calls it.
 */
export function useConfirm() {
  const [request, setRequest] = useState<(ConfirmOptions & { resolve: (value: boolean) => void }) | null>(null);
  const returnFocus = useReturnFocus();
  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => setRequest({ ...options, resolve })), []);
  const settle = (value: boolean) => {
    request?.resolve(value);
    setRequest(null);
  };
  const dialog = (
    <AlertDialog open={request !== null} onOpenChange={(open) => !open && settle(false)}>
      <AlertDialogContent onOpenAutoFocus={returnFocus.onOpenAutoFocus} onCloseAutoFocus={returnFocus.onCloseAutoFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>{request?.title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-sm text-muted-foreground">{request?.description}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className={TOUCH_BUTTON} onClick={() => settle(false)}>
            {request?.cancelLabel ?? "Cancel"}
          </AlertDialogCancel>
          <AlertDialogAction
            className={cn(TOUCH_BUTTON, request?.destructive && "bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive/60")}
            onClick={() => settle(true)}
          >
            {request?.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { confirm, dialog };
}

/** A command to copy: it wraps within its column, and the copy button stays in view. */
export function CopyCommand({ command, label, className }: { command: string; label: string; className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-start gap-1 rounded-md border bg-muted/40 py-1 pl-3 pr-1", className)}>
      <code className="min-w-0 flex-1 whitespace-pre-wrap break-all py-1.5 font-mono text-xs leading-5">{command}</code>
      <CopyButton text={command} variant="ghost" size="icon" className={cn(TOUCH_ICON_BUTTON, "shrink-0 md:size-8")} title={`Copy ${label}`} copiedTitle={`Copied ${label}`} />
    </div>
  );
}

/** "Disclosure" text for details most people don't need: a one-line toggle. */
export function MoreDetails({ summary = "More details", children, className }: { summary?: string; children: ReactNode; className?: string }) {
  return (
    <details className={cn("group text-sm text-muted-foreground", className)}>
      <summary className={cn("inline-flex cursor-pointer list-none items-center gap-1 rounded-md text-sm text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden", TOUCH_BUTTON)}>
        <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
        {summary}
      </summary>
      <div className="mt-2 space-y-2 pl-5">{children}</div>
    </details>
  );
}

const RELATIVE = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
/** "5 minutes ago", "yesterday", "3 months ago". */
export function formatRelativeTime(value: string | number | null | undefined, now = Date.now()): string | null {
  if (value === null || value === undefined) return null;
  const time = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(time)) return null;
  const seconds = Math.round((time - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return "just now";
  if (abs < 45 * 60) return RELATIVE.format(Math.round(seconds / 60), "minute");
  if (abs < 22 * 3600) return RELATIVE.format(Math.round(seconds / 3600), "hour");
  if (abs < 26 * 86400) return RELATIVE.format(Math.round(seconds / 86400), "day");
  if (abs < 320 * 86400) return RELATIVE.format(Math.round(seconds / (30 * 86400)), "month");
  return RELATIVE.format(Math.round(seconds / (365 * 86400)), "year");
}

/** A full local date and time, for titles and details. */
export function formatDateTime(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}
