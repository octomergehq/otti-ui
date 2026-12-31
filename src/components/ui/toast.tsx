/**
 * Feedback that stays in view wherever the change was made: a short
 * message at the bottom of the screen, announced to assistive technology, that
 * dismisses itself. Call `toast()` from anywhere; `<Toaster />` renders them once.
 *
 * A toast about one chat opens it when clicked: anywhere on it but on its buttons.
 *
 * A toast can offer actions (the session archive's Undo, Show in Archived, Archive branch…): buttons under its
 * words, each of which dismisses it once it has run. While the pointer is on it or the focus is in it, it doesn't
 * leave, so that its actions stay within reach; it leaves a few seconds after.
 *
 * A click on a toast isn't a click outside an open dialog or menu: closing the message leaves the dialog open. An error
 * raised in a dialog that has a place for it (`DialogErrors`) shows there, above its buttons, and not at the edge of the
 * window, where it would lie on the very button to press again. A sheet from the bottom, a dialog and a menu lie over what was
 * said before they opened (`OverToasts`), which is back once they close.
 */
import { useEffect, useId, useLayoutEffect, useRef, useSyncExternalStore, type ComponentType } from "react";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { DismissableLayer } from "radix-ui/internal";
import { AppLink } from "@/app/teams/team-ui";
import { InlineMarkdown } from "@/components/ui/inline-markdown";
import { cn } from "@/lib/utils";

export type ToastTone = "success" | "error" | "info";
/** An action a toast offers: its words, an icon, and `primary` for the one it suggests (an outlined button). */
export type ToastAction = { label: string; onClick: () => void; icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>; primary?: boolean };
/** The chat a toast is about: its page, and what else a click that opens it does. */
export type ToastChat = { href: string; onOpen?: () => void };
/** `preview`: the words it is about, such as a to-do's: Markdown, shown on one line. `dialog`: the open dialog that shows it,
 * null for the edge of the window. `topic`: what it is about. `covered`: something that opened after it lies over it. */
type ToastEntry = { id: number; title: string; preview?: string; description?: string; tone: ToastTone; actions: ToastAction[]; at: number; dialog: string | null; topic?: string; chat?: ToastChat; covered?: boolean };

/** How long a toast that isn't an error stays. */
const TOAST_MS = 5000;
/** How long an error shows in a dialog before it counts as seen: one that came as the dialog closed moves to the edge of the window. */
const SEEN_MS = 500;

let entries: ToastEntry[] = [];
/** The open dialogs with a place for errors (`DialogErrors`), and that place. The one opened last is on top. */
let dialogs: { id: string; place: HTMLElement }[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const timers = new Map<number, number>();
const emit = () => listeners.forEach((listener) => listener());

const clearTimer = (id: number) => {
  const timer = timers.get(id);
  if (timer !== undefined) window.clearTimeout(timer);
  timers.delete(id);
};

export function dismissToast(id: number) {
  clearTimer(id);
  entries = entries.filter((entry) => entry.id !== id);
  emit();
}

/** Dismisses a toast once the click on it is over. On a touch screen an open dialog looks only then where the click was, and
 * a button that is gone by then counts as outside: the dialog would close. */
const dismissAfterClick = (id: number) => window.setTimeout(() => dismissToast(id));

/** (Re)starts a toast's time to leave; an error's never runs out. */
function schedule(entry: ToastEntry) {
  clearTimer(entry.id);
  if (entry.tone !== "error") timers.set(entry.id, window.setTimeout(() => dismissToast(entry.id), TOAST_MS));
}

/** The dialog that shows what is raised now: the one on top, when it has a place for errors. While one without a place is
 * over it, such as a confirmation, errors show at the edge of the window, above everything. */
function dialogOnTop(): string | null {
  const top = dialogs.at(-1);
  if (!top) return null;
  const open = document.querySelectorAll('[role="dialog"][data-state="open"]:not([data-slot="popover-content"]), [role="alertdialog"][data-state="open"]');
  return open[open.length - 1]?.contains(top.place) ? top.id : null;
}

/** Takes the error of the dialog on top away: its next try starts. */
export function clearDialogErrors() {
  const dialog = dialogOnTop();
  if (dialog === null) return;
  entries = entries.filter((entry) => entry.dialog !== dialog);
  emit();
}

/** Show a message. Errors stay until dismissed or replaced; others leave after a few seconds. The next message on the same
 * `topic` replaces it, so that an error doesn't outlast what it was about. */
export function toast(title: string, options: { preview?: string; description?: string; tone?: ToastTone; actions?: ToastAction[]; topic?: string; chat?: ToastChat } = {}) {
  const { topic } = options, tone = options.tone ?? "success", dialog = dialogOnTop();
  const entry: ToastEntry = { id: nextId++, title, preview: options.preview, description: options.description, tone, actions: options.actions ?? [], at: Date.now(), dialog: tone === "error" ? dialog : null, topic, chat: options.chat };
  // A dialog shows one error at a time: the next one, or a success, takes its place.
  if (dialog !== null && tone !== "info") entries = entries.filter((old) => old.dialog !== dialog);
  // Three at most: the newest replaces the oldest.
  const kept = entries.filter((old) => topic === undefined || old.topic !== topic).slice(-2);
  for (const old of entries) if (!kept.includes(old)) clearTimer(old.id);
  entries = [...kept, entry];
  schedule(entry);
  // Where the bars are now: one may have moved without changing its size, as one in a sheet that slid up.
  placeAboveBars();
  emit();
  return entry.id;
}
toast.error = (title: string, description?: string, topic?: string) => toast(title, { tone: "error", description, topic });
toast.info = (title: string, description?: string) => toast(title, { tone: "info", description });

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Holds a toast while the pointer or the focus is on it; lets it go a few seconds after both left. */
function hold(entry: ToastEntry, held: boolean) {
  const current = entries.find(({ id }) => id === entry.id);
  if (!current || current.covered) return;
  if (held) clearTimer(entry.id);
  else schedule(entry);
}

const overlap = (one: DOMRect, other: DOMRect) => one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom;
/** What is open and lies over the toasts from before it (those before the ID `next`): a sheet over all of them, a dialog or a
 * menu over what its `frame` touches. */
type Cover = { next: number; frame?: Element };
let covers: Cover[] = [];
/** Puts the toasts under what is open, and brings back those that nothing lies over any more, for their whole time. One that is
 * covered keeps its place unseen, to tell whether the next that opens touches it: a menu's sheet closes as its dialog opens. */
function coverToasts() {
  const under = (entry: ToastEntry) => {
    const card = document.querySelector(`[data-toast="${entry.id}"]`)?.getBoundingClientRect();
    return covers.some(({ next, frame }) => entry.id < next && (!frame || (!!card && overlap(frame.getBoundingClientRect(), card))));
  };
  const before = entries;
  entries = entries.map((entry) => {
    const covered = entry.dialog === null && under(entry);
    return covered === !!entry.covered ? entry : { ...entry, covered };
  });
  if (entries.every((entry, index) => entry === before[index])) return;
  entries.forEach((entry, index) => {
    if (entry === before[index]) return;
    if (entry.covered) clearTimer(entry.id);
    else schedule(entry);
  });
  emit();
}

/** In a sheet at the bottom of the window, a dialog or a menu: while it is open, what was said before doesn't lie on it. What is
 * said meanwhile shows over it. `frame`: a selector of a dialog's or a menu's frame, under which only what it touches goes. */
export function OverToasts({ frame }: { frame?: string }) {
  useEffect(() => {
    const next = nextId;
    let cover: Cover | undefined;
    const lie = (over: Cover) => {
      cover = over;
      covers = [...covers, over];
      coverToasts();
    };
    // A dialog or a menu has its place a moment after it opened.
    const timer = frame
      ? window.setTimeout(() => {
          const open = [...document.querySelectorAll(`${frame}[data-state="open"]`)].at(-1);
          if (open) lie({ next, frame: open });
        }, 50)
      : undefined;
    if (!frame) lie({ next });
    return () => {
      window.clearTimeout(timer);
      if (!cover) return;
      covers = covers.filter((other) => other !== cover);
      coverToasts();
    };
  }, [frame]);
  return null;
}

/** A toast's words, its actions and Dismiss. `className`: its frame, at the edge of the window or in a dialog. */
function ToastCard({ entry, className }: { entry: ToastEntry; className: string }) {
  return (
    <div
      data-toast={entry.id}
      role={entry.tone === "error" ? "alert" : "status"}
      onPointerEnter={() => hold(entry, true)}
      onPointerLeave={(event) => !event.currentTarget.contains(document.activeElement) && hold(entry, false)}
      onFocus={() => hold(entry, true)}
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && !event.currentTarget.matches(":hover") && hold(entry, false)}
      className={cn("relative flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-sm animate-in fade-in-0 has-[[data-toast-chat]:hover]:bg-muted", entry.tone === "error" && "border-destructive/40", className)}
    >
      {entry.tone === "error" ? (
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
      ) : entry.tone === "info" ? (
        <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      ) : (
        <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
      )}
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <p className={cn("font-medium", entry.tone === "error" && "text-destructive")}>
          {entry.chat ? (
            // Its area is the whole card's, under the buttons.
            <AppLink
              href={entry.chat.href}
              title="Open the chat"
              data-toast-chat=""
              onClick={() => {
                entry.chat?.onOpen?.();
                dismissAfterClick(entry.id);
              }}
              className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring/60"
            >
              {entry.title}
            </AppLink>
          ) : (
            entry.title
          )}
        </p>
        {entry.preview ? (
          <p className="mt-0.5 truncate text-muted-foreground">
            <InlineMarkdown text={entry.preview} />
          </p>
        ) : null}
        {entry.description ? <p className="mt-0.5 text-muted-foreground">{entry.description}</p> : null}
        {entry.actions.length ? (
          <div className="-ml-2 mt-2 flex flex-wrap items-center gap-1">
            {entry.actions.map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.label}
                  type="button"
                  onClick={() => {
                    dismissAfterClick(entry.id);
                    action.onClick();
                  }}
                  className={cn(
                    "relative z-10 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [&_svg]:size-3.5 [&_svg]:shrink-0",
                    action.primary ? "border border-border bg-background shadow-xs hover:bg-muted" : "text-foreground hover:bg-muted",
                  )}
                >
                  {Icon ? <Icon aria-hidden /> : null}
                  {action.label}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => dismissAfterClick(entry.id)}
        aria-label="Dismiss"
        className="relative z-10 -m-2 flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

/** The bars at the window's bottom edge that toasts stand above. A tall one still leaves them room in the window. */
const bars = new Set<HTMLElement>();
const TALLEST_BAR = 0.6;
function placeAboveBars() {
  const tops = [...bars].filter((bar) => bar.getClientRects().length).map((bar) => bar.getBoundingClientRect().top);
  const above = window.innerHeight - Math.min(window.innerHeight, ...tops);
  document.documentElement.style.setProperty("--toasts-bottom", `${Math.round(Math.max(0, Math.min(above, window.innerHeight * TALLEST_BAR)))}px`);
}
/** A ref for a bar at the window's bottom edge, of buttons or a chat's composer: while it is there toasts stand above it, so
 * that what a button did doesn't cover the next one, or what is typed. */
export function toastsAbove(bar: HTMLElement | null) {
  if (!bar) return;
  bars.add(bar);
  const observer = new ResizeObserver(placeAboveBars);
  observer.observe(bar);
  window.addEventListener("resize", placeAboveBars);
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", placeAboveBars);
    bars.delete(bar);
    placeAboveBars();
  };
}

export function Toaster() {
  const current = useSyncExternalStore(subscribe, () => entries, () => entries);
  return (
    // Beside the page's scrollbar place, so toasts stay put when it comes and goes. A branch of every dialog and menu that
    // is open: a click on a toast doesn't close them.
    <DismissableLayer.Branch
      aria-live="polite"
      className="pointer-events-none fixed bottom-[var(--toasts-bottom,0px)] left-0 right-[var(--scrollbar-compensation)] z-[100] flex flex-col items-center gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:left-auto md:items-end md:p-5"
    >
      {current.map((entry) => (entry.dialog === null ? <ToastCard key={entry.id} entry={entry} className={cn("pointer-events-auto max-w-md bg-background shadow-lg slide-in-from-bottom-2", entry.covered && "invisible")} /> : null))}
    </DismissableLayer.Branch>
  );
}

/**
 * The place for a dialog's errors, above its buttons: while the dialog is open and on top, `toast.error` shows here. A
 * dialog's frame renders it (`ResponsiveSheet`). What it showed leaves with the dialog.
 */
export function DialogErrors({ className }: { className?: string }) {
  const id = useId();
  const place = useRef<HTMLDivElement>(null);
  const current = useSyncExternalStore(subscribe, () => entries, () => entries);
  useLayoutEffect(() => {
    dialogs = [...dialogs, { id, place: place.current! }];
    return () => {
      dialogs = dialogs.filter((dialog) => dialog.id !== id);
      const now = Date.now();
      entries = entries.flatMap((entry) => (entry.dialog !== id ? [entry] : now - entry.at < SEEN_MS ? [{ ...entry, dialog: null }] : []));
      emit();
    };
  }, [id]);
  const own = current.filter((entry) => entry.dialog === id);
  return (
    <div ref={place} className={own.length ? className : undefined}>
      {own.map((entry) => (
        <ToastCard key={entry.id} entry={entry} className="max-h-[30dvh] overflow-y-auto bg-destructive/5" />
      ))}
    </div>
  );
}
